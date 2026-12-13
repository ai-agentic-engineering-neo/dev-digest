#!/usr/bin/env node
// workflow-retro: measures one Claude Code session from its logs on disk —
// tokens, cache read, tool calls, duration and concurrency, per agent.
//
//   node retro.mjs [<session id | path to .jsonl>] [--deep] [--since ISO] [--until ISO]
//                  [--json] [--pricing file.json]
//   node retro.mjs ledger --feature <name> --actions "a; b; c" [<session>] [--since …] [--until …]
//
// Without --deep it reads only the parent session log: the main session's own
// usage plus whatever totals the Agent tool results carry. A background
// subagent leaves no totals there, so its spend is missing. --deep reads every
// `<session>/subagents/agent-*.jsonl` (nested ones included) and is the mode
// to trust.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Relative weight of each token kind against one fresh input token. Used only
// to split a known session cost between agents; never to invent a price.
export const COST_WEIGHTS = { input: 1, cacheWrite5m: 1.25, cacheWrite1h: 2, cacheRead: 0.1, output: 5 };
/** A file read, or a skill loaded, by at least this many agents is reported as duplicated context. */
export const DUPLICATE_AGENTS = 3;
/** A tool result at least this large (characters) is reported as heavy output. */
export const HEAVY_RESULT_CHARS = 8000;
const CHARS_PER_TOKEN = 4;

export function projectLogDir(cwd, home = os.homedir()) {
  return path.join(home, '.claude', 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
}

/** The session log to read: a path, a session id, or the most recently written session of this project. */
export function resolveSession(arg, cwd, home) {
  if (arg && arg.endsWith('.jsonl')) return path.resolve(arg);
  const dir = projectLogDir(cwd, home);
  if (arg) return path.join(dir, `${arg}.jsonl`);
  const logs = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(dir, f))
    : [];
  if (logs.length === 0) throw new Error(`no session logs in ${dir}`);
  return logs.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
}

function readLines(file) {
  const out = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    try {
      out.push(JSON.parse(line));
    } catch {
      // a half-written last line of a live session
    }
  }
  return out;
}

const emptyUsage = () => ({ input: 0, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0, output: 0 });
const addUsage = (a, b) => {
  for (const k of Object.keys(a)) a[k] += b[k] ?? 0;
  return a;
};
export const totalTokens = (u) => u.input + u.cacheWrite5m + u.cacheWrite1h + u.cacheRead + u.output;
const weight = (u) => Object.entries(COST_WEIGHTS).reduce((sum, [k, w]) => sum + u[k] * w, 0);

function usageOf(raw) {
  const write = raw.cache_creation_input_tokens ?? 0;
  const h1 = raw.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  return {
    input: raw.input_tokens ?? 0,
    cacheWrite5m: raw.cache_creation?.ephemeral_5m_input_tokens ?? write - h1,
    cacheWrite1h: h1,
    cacheRead: raw.cache_read_input_tokens ?? 0,
    output: raw.output_tokens ?? 0,
  };
}

const inWindow = (ts, since, until) => (!since || ts >= since) && (!until || ts <= until);

/**
 * One log file → one agent record. An assistant message is written once per
 * content block with the same usage, so usage is counted once per message id.
 */
export function parseLog(lines, { since, until } = {}) {
  const agent = {
    usage: emptyUsage(),
    byModel: {},
    apiCalls: 0,
    toolCalls: 0,
    tools: {},
    start: null,
    end: null,
    startupContext: 0,
    peakContext: 0,
    reads: [],
    skills: [],
    commands: [],
    results: [],
    spawned: [],
    costState: null,
  };
  const seenMessages = new Set();
  const toolUses = new Map();
  for (const d of lines) {
    if (d.type === 'cost-state') agent.costState = d;
    const ts = d.timestamp ? Date.parse(d.timestamp) : null;
    if (ts === null || !inWindow(ts, since, until)) continue;
    if (d.type === 'assistant' && d.message) {
      agent.start = agent.start === null ? ts : Math.min(agent.start, ts);
      agent.end = agent.end === null ? ts : Math.max(agent.end, ts);
      const m = d.message;
      if (m.usage && m.id && !seenMessages.has(m.id)) {
        seenMessages.add(m.id);
        const u = usageOf(m.usage);
        addUsage(agent.usage, u);
        const model = m.model ?? 'unknown';
        addUsage((agent.byModel[model] ??= emptyUsage()), u);
        const context = u.input + u.cacheWrite5m + u.cacheWrite1h + u.cacheRead;
        if (agent.apiCalls === 0) agent.startupContext = context;
        agent.peakContext = Math.max(agent.peakContext, context);
        agent.apiCalls += 1;
      }
      for (const block of Array.isArray(m.content) ? m.content : []) {
        if (block.type !== 'tool_use' || toolUses.has(block.id)) continue;
        toolUses.set(block.id, block);
        agent.toolCalls += 1;
        agent.tools[block.name] = (agent.tools[block.name] ?? 0) + 1;
        const input = block.input ?? {};
        if (block.name === 'Read' && input.file_path) agent.reads.push(input.file_path);
        if (block.name === 'Skill' && input.skill) agent.skills.push(input.skill);
        if (block.name === 'Bash' && input.command) agent.commands.push(input.command);
      }
    }
    if (d.type === 'user' && Array.isArray(d.message?.content)) {
      for (const block of d.message.content) {
        if (block.type !== 'tool_result') continue;
        const use = toolUses.get(block.tool_use_id);
        // Only text counts: an image block is base64 here, not tokens.
        const text =
          typeof block.content === 'string'
            ? block.content
            : (Array.isArray(block.content) ? block.content : []).map((c) => (c.type === 'text' ? c.text ?? '' : '')).join('');
        if (use) {
          const input = use.input ?? {};
          agent.results.push({
            tool: use.name,
            target: input.file_path ?? input.skill ?? input.command ?? input.pattern ?? input.description ?? '',
            chars: text.length,
          });
        }
        const r = d.toolUseResult;
        if (use?.name === 'Agent' || use?.name === 'Task') {
          agent.spawned.push({
            description: use.input?.description ?? '',
            agentType: use.input?.subagent_type ?? 'general-purpose',
            agentId: r?.agentId ?? null,
            background: r?.isAsync === true,
            totalTokens: typeof r?.totalTokens === 'number' ? r.totalTokens : null,
            toolCalls: typeof r?.totalToolUseCount === 'number' ? r.totalToolUseCount : null,
            durationMs: typeof r?.totalDurationMs === 'number' ? r.totalDurationMs : null,
          });
        }
      }
    }
  }
  return agent;
}

/** Peak number of agents whose [start, end] intervals overlap. */
export function peakConcurrency(agents) {
  const events = [];
  for (const a of agents) {
    if (a.start === null) continue;
    events.push([a.start, 1], [a.end, -1]);
  }
  events.sort((x, y) => x[0] - y[0] || y[1] - x[1]);
  let now = 0;
  let peak = 0;
  for (const [, delta] of events) {
    now += delta;
    peak = Math.max(peak, now);
  }
  return peak;
}

function readSubagents(sessionFile, window) {
  const dir = path.join(sessionFile.replace(/\.jsonl$/, ''), 'subagents');
  if (!fs.existsSync(dir)) return [];
  const agents = [];
  for (const f of fs.readdirSync(dir).filter((n) => /^agent-.*\.jsonl$/.test(n)).sort()) {
    const metaFile = path.join(dir, f.replace(/\.jsonl$/, '.meta.json'));
    let meta = {};
    try {
      meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
    } catch {
      // older logs have no meta file
    }
    const a = parseLog(readLines(path.join(dir, f)), window);
    if (a.apiCalls === 0) continue;
    agents.push({
      ...a,
      id: f.replace(/^agent-|\.jsonl$/g, ''),
      role: meta.agentType ?? 'unknown',
      description: meta.description ?? '',
      depth: meta.spawnDepth ?? 1,
      model: meta.model ?? Object.keys(a.byModel)[0] ?? 'unknown',
    });
  }
  return agents;
}

const normalizeCommand = (c) => c.replace(/\s+/g, ' ').trim().slice(0, 160);
const relative = (p, cwd) => (p.startsWith(cwd + path.sep) ? p.slice(cwd.length + 1) : p);

/** Deterministic candidates for the retro's actions: each names what, where and how much. */
export function findings(agents, cwd) {
  const out = { duplicateReads: [], duplicateSkills: [], repeatedCommands: [], heavyResults: [], startup: [], roles: [] };

  const collect = (pick, tool) => {
    const byTarget = new Map();
    for (const a of agents) {
      for (const target of new Set(pick(a))) {
        const entry = byTarget.get(target) ?? { target, agents: 0, chars: 0 };
        entry.agents += 1;
        entry.chars += a.results.filter((r) => r.tool === tool && r.target === target).reduce((s, r) => s + r.chars, 0);
        byTarget.set(target, entry);
      }
    }
    return [...byTarget.values()]
      .filter((e) => e.agents >= DUPLICATE_AGENTS)
      .map((e) => ({ ...e, approxTokens: Math.round(e.chars / CHARS_PER_TOKEN) }))
      .sort((x, y) => y.chars - x.chars)
      .slice(0, 10);
  };
  out.duplicateReads = collect((a) => a.reads, 'Read').map((e) => ({ ...e, target: relative(e.target, cwd) }));
  out.duplicateSkills = collect((a) => a.skills, 'Skill');

  const commands = new Map();
  for (const a of agents) {
    for (const c of a.commands) {
      const key = normalizeCommand(c);
      const entry = commands.get(key) ?? { command: key, runs: 0, agents: new Set() };
      entry.runs += 1;
      entry.agents.add(a.id);
      commands.set(key, entry);
    }
  }
  out.repeatedCommands = [...commands.values()]
    .filter((e) => e.agents.size >= 2 || e.runs >= 3)
    .map((e) => ({ command: e.command, runs: e.runs, agents: e.agents.size }))
    .sort((x, y) => y.runs - x.runs)
    .slice(0, 10);

  out.heavyResults = agents
    .flatMap((a) => a.results.map((r) => ({ agent: a.label, ...r })))
    .filter((r) => r.chars >= HEAVY_RESULT_CHARS)
    .map((r) => ({
      agent: r.agent,
      tool: r.tool,
      target: normalizeCommand(relative(String(r.target), cwd)),
      approxTokens: Math.round(r.chars / CHARS_PER_TOKEN),
    }))
    .sort((x, y) => y.approxTokens - x.approxTokens)
    .slice(0, 10);

  out.startup = agents
    .filter((a) => a.id !== 'main')
    .map((a) => ({ agent: a.label, startupContext: a.startupContext, peakContext: a.peakContext }))
    .sort((x, y) => y.startupContext - x.startupContext)
    .slice(0, 5);

  const grand = agents.reduce((s, a) => s + totalTokens(a.usage), 0) || 1;
  const roles = new Map();
  for (const a of agents) {
    const r = roles.get(a.role) ?? { role: a.role, agents: 0, tokens: 0, toolCalls: 0 };
    r.agents += 1;
    r.tokens += totalTokens(a.usage);
    r.toolCalls += a.toolCalls;
    roles.set(a.role, r);
  }
  out.roles = [...roles.values()]
    .map((r) => ({ ...r, share: Math.round((r.tokens / grand) * 100) }))
    .sort((x, y) => y.tokens - x.tokens);
  return out;
}

function loadPricing(file) {
  if (!file) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/**
 * Cost per agent. With the session's own cost record and no time window, each
 * model's recorded cost is split between agents by weighted tokens. With a
 * pricing file (USD per million tokens, per model), cost is computed directly.
 * Otherwise there is no cost: none is guessed.
 */
function costs(agents, costState, pricing, windowed) {
  if (pricing) {
    for (const a of agents) {
      a.costUSD = 0;
      for (const [model, u] of Object.entries(a.byModel)) {
        const p = pricing[model];
        if (!p) {
          a.costUSD = null;
          break;
        }
        a.costUSD += (u.input * p.input + u.cacheWrite5m * p.cacheWrite5m + u.cacheWrite1h * p.cacheWrite1h + u.cacheRead * p.cacheRead + u.output * p.output) / 1e6;
      }
    }
    const known = agents.every((a) => a.costUSD !== null);
    return { source: 'pricing file', totalUSD: known ? agents.reduce((s, a) => s + a.costUSD, 0) : null };
  }
  if (costState?.modelUsage && !windowed) {
    const weights = {};
    for (const a of agents) for (const [model, u] of Object.entries(a.byModel)) weights[model] = (weights[model] ?? 0) + weight(u);
    for (const a of agents) {
      a.costUSD = 0;
      for (const [model, u] of Object.entries(a.byModel)) {
        const recorded = costState.modelUsage[model]?.costUSD;
        if (recorded !== undefined && weights[model] > 0) a.costUSD += (recorded * weight(u)) / weights[model];
      }
    }
    return { source: 'session cost record, split by weighted tokens', totalUSD: costState.totalCostUSD };
  }
  for (const a of agents) a.costUSD = null;
  return {
    source: windowed
      ? 'none: the session cost record covers the whole session, not the window; pass --pricing'
      : 'none: the session has no cost record yet (it is written when the session ends); pass --pricing',
    totalUSD: null,
  };
}

export function analyze({ sessionFile, deep, since, until, cwd, pricingFile }) {
  const window = { since: since ? Date.parse(since) : null, until: until ? Date.parse(until) : null };
  const windowed = Boolean(window.since || window.until);
  const main = { ...parseLog(readLines(sessionFile), window), id: 'main', role: 'main session', description: '', depth: 0 };
  main.model = Object.keys(main.byModel)[0] ?? 'unknown';
  const subagents = deep ? readSubagents(sessionFile, window) : [];
  const agents = [main, ...subagents];
  for (const a of agents) a.label = a.id === 'main' ? 'main session' : `${a.role}${a.description ? ` (${a.description})` : ''}`;

  const total = agents.reduce((u, a) => addUsage(u, a.usage), emptyUsage());
  const starts = agents.map((a) => a.start).filter((t) => t !== null);
  const ends = agents.map((a) => a.end).filter((t) => t !== null);
  const cost = costs(agents, main.costState, loadPricing(pricingFile), windowed);

  const spawned = main.spawned;
  const missing = deep ? [] : spawned.filter((s) => s.totalTokens === null);
  const reportedByParent = spawned.reduce((s, x) => s + (x.totalTokens ?? 0), 0);

  // How much of the session's own record the logs explain (deep, whole session only).
  let coverage = null;
  if (deep && !windowed && main.costState?.modelUsage) {
    const recorded = Object.values(main.costState.modelUsage).reduce((s, m) => s + (m.outputTokens ?? 0), 0);
    coverage = recorded > 0 ? Math.round((total.output / recorded) * 100) : null;
  }

  return {
    session: path.basename(sessionFile, '.jsonl'),
    mode: deep ? 'deep' : 'shallow',
    window: { since: since ?? null, until: until ?? null },
    start: starts.length ? new Date(Math.min(...starts)).toISOString() : null,
    end: ends.length ? new Date(Math.max(...ends)).toISOString() : null,
    durationMs: starts.length ? Math.max(...ends) - Math.min(...starts) : 0,
    totals: {
      ...total,
      tokens: totalTokens(total),
      cacheReadShare: Math.round((total.cacheRead / (total.input + total.cacheWrite5m + total.cacheWrite1h + total.cacheRead || 1)) * 100),
      apiCalls: agents.reduce((s, a) => s + a.apiCalls, 0),
      toolCalls: agents.reduce((s, a) => s + a.toolCalls, 0),
    },
    cost,
    concurrency: { peak: peakConcurrency(subagents), subagents: subagents.length, maxDepth: Math.max(0, ...subagents.map((a) => a.depth)) },
    shallow: deep ? null : { subagentsLaunched: spawned.length, reportedByParent, withoutTotals: missing.length },
    coverage,
    agents: agents.map((a) => ({
      id: a.id,
      role: a.role,
      description: a.description,
      depth: a.depth,
      model: a.model,
      usage: a.usage,
      tokens: totalTokens(a.usage),
      apiCalls: a.apiCalls,
      toolCalls: a.toolCalls,
      tools: a.tools,
      durationMs: a.start === null ? 0 : a.end - a.start,
      start: a.start === null ? null : new Date(a.start).toISOString(),
      startupContext: a.startupContext,
      peakContext: a.peakContext,
      costUSD: a.costUSD,
    })),
    findings: findings(agents, cwd),
  };
}

// ---- Output ----------------------------------------------------------------

export const fmtTokens = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));
export const fmtDuration = (ms) => {
  const s = Math.round(ms / 1000);
  return s >= 3600 ? `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m` : s >= 60 ? `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s` : `${s}s`;
};
const fmtCost = (c) => (c === null || c === undefined ? 'n/a' : `$${c.toFixed(2)}`);
const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function render(r) {
  const L = [];
  const t = r.totals;
  L.push(`# Workflow retro — session ${r.session} (${r.mode})`);
  L.push('');
  L.push(`${r.start ?? '?'} → ${r.end ?? '?'} · duration ${fmtDuration(r.durationMs)}${r.window.since || r.window.until ? ` · window ${r.window.since ?? '…'} → ${r.window.until ?? '…'}` : ''}`);
  L.push('');
  L.push('| Tokens | Fresh input | Cache write | Cache read | Output | Cache-read share of input | API calls | Tool calls | Cost |');
  L.push('|---|---|---|---|---|---|---|---|---|');
  L.push(`| ${fmtTokens(t.tokens)} | ${fmtTokens(t.input)} | ${fmtTokens(t.cacheWrite5m + t.cacheWrite1h)} | ${fmtTokens(t.cacheRead)} | ${fmtTokens(t.output)} | ${t.cacheReadShare}% | ${t.apiCalls} | ${t.toolCalls} | ${fmtCost(r.cost.totalUSD)} |`);
  L.push('');
  L.push(`Cost source: ${r.cost.source}.`);
  if (r.mode === 'deep') {
    L.push(`Subagents: ${r.concurrency.subagents} · peak concurrency ${r.concurrency.peak} · deepest nesting ${r.concurrency.maxDepth}.`);
    if (r.coverage !== null) L.push(`Check: the logs account for ${r.coverage}% of the output tokens in the session's own cost record.`);
  } else {
    const s = r.shallow;
    L.push(`Shallow: totals above are the main session only. It launched ${s.subagentsLaunched} subagent(s); the parent log carries totals for ${s.subagentsLaunched - s.withoutTotals} of them (${fmtTokens(s.reportedByParent)} tokens) and none for ${s.withoutTotals}. Run with --deep to read their logs.`);
  }
  L.push('');
  L.push('## Agents');
  L.push('');
  L.push('| Agent | Model | Depth | Tokens | Cache read | Output | API calls | Tool calls | Startup ctx | Peak ctx | Duration | Cost |');
  L.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const a of [...r.agents].sort((x, y) => y.tokens - x.tokens)) {
    const label = a.id === 'main' ? 'main session' : `${a.role}${a.description ? ` — ${a.description}` : ''}`;
    L.push(`| ${cell(label)} | ${a.model} | ${a.depth} | ${fmtTokens(a.tokens)} | ${fmtTokens(a.usage.cacheRead)} | ${fmtTokens(a.usage.output)} | ${a.apiCalls} | ${a.toolCalls} | ${fmtTokens(a.startupContext)} | ${fmtTokens(a.peakContext)} | ${fmtDuration(a.durationMs)} | ${fmtCost(a.costUSD)} |`);
  }
  const f = r.findings;
  L.push('');
  L.push('## By role');
  L.push('');
  L.push('| Role | Agents | Tokens | Share | Tool calls |');
  L.push('|---|---|---|---|---|');
  for (const x of f.roles) L.push(`| ${cell(x.role)} | ${x.agents} | ${fmtTokens(x.tokens)} | ${x.share}% | ${x.toolCalls} |`);
  const section = (title, rows, line) => {
    L.push('');
    L.push(`## ${title}`);
    L.push('');
    if (rows.length === 0) L.push('- none');
    for (const x of rows) L.push(`- ${line(x)}`);
  };
  section(`Files read by ${DUPLICATE_AGENTS}+ agents (duplicated context)`, f.duplicateReads, (x) => `\`${x.target}\` — ${x.agents} agents, ≈${fmtTokens(x.approxTokens)} tokens in total`);
  section(`Skills loaded by ${DUPLICATE_AGENTS}+ agents`, f.duplicateSkills, (x) => `\`${x.target}\` — ${x.agents} agents, ≈${fmtTokens(x.approxTokens)} tokens in total`);
  section('Commands run more than once', f.repeatedCommands, (x) => `\`${cell(x.command)}\` — ${x.runs} runs by ${x.agents} agent(s)`);
  section(`Heaviest tool results (≥ ${HEAVY_RESULT_CHARS} chars)`, f.heavyResults, (x) => `${cell(x.agent)}: ${x.tool} \`${cell(x.target)}\` — ≈${fmtTokens(x.approxTokens)} tokens`);
  section('Largest startup context (tokens before the first action)', f.startup, (x) => `${cell(x.agent)} — starts at ${fmtTokens(x.startupContext)}, peaks at ${fmtTokens(x.peakContext)}`);
  return L.join('\n') + '\n';
}

export const LEDGER_HEADER = `# Workflow retro ledger

One row per pipeline run, appended by the \`workflow-retro\` skill
(\`.claude/skills/workflow-retro/\`). Tokens are fresh input + cache write +
cache read + output, for the main session and every subagent (deep mode).

| Date | Feature | Session | Tokens | Cache read | Cost | Duration | Agents (peak concurrency) | Top-3 actions |
|---|---|---|---|---|---|---|---|---|
`;

export function ledgerRow(r, feature, actions) {
  const date = (r.end ?? new Date().toISOString()).slice(0, 10);
  return `| ${date} | ${cell(feature)} | \`${r.session.slice(0, 8)}\` | ${fmtTokens(r.totals.tokens)} | ${fmtTokens(r.totals.cacheRead)} (${r.totals.cacheReadShare}%) | ${fmtCost(r.cost.totalUSD)} | ${fmtDuration(r.durationMs)} | ${r.concurrency.subagents} (${r.concurrency.peak}) | ${cell(actions)} |\n`;
}

export function appendLedger(file, row) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, LEDGER_HEADER);
  const current = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, current + (current.endsWith('\n') ? '' : '\n') + row);
}

function parseArgs(argv) {
  const opts = { positional: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--deep') opts.deep = true;
    else if (a === '--json') opts.json = true;
    else if (['--since', '--until', '--pricing', '--feature', '--actions', '--ledger-file'].includes(a)) opts[a.slice(2)] = argv[(i += 1)];
    else opts.positional.push(a);
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const ledger = opts.positional[0] === 'ledger';
  if (ledger) opts.positional.shift();
  const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const sessionFile = resolveSession(opts.positional[0], cwd);
  if (!fs.existsSync(sessionFile)) throw new Error(`no session log at ${sessionFile}`);
  const report = analyze({ sessionFile, deep: ledger || opts.deep, since: opts.since, until: opts.until, cwd, pricingFile: opts.pricing });
  if (ledger) {
    if (!opts.feature || !opts.actions) throw new Error('ledger needs --feature <name> and --actions "a; b; c"');
    const file = opts['ledger-file'] ?? path.join(cwd, 'docs', 'retros', 'ledger.md');
    const row = ledgerRow(report, opts.feature, opts.actions);
    appendLedger(file, row);
    process.stdout.write(`appended to ${path.relative(cwd, file)}:\n${row}`);
    return;
  }
  process.stdout.write(opts.json ? JSON.stringify(report, null, 2) + '\n' : render(report));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (err) {
    process.stderr.write(`workflow-retro: ${err.message}\n`);
    process.exit(1);
  }
}
