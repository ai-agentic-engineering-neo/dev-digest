#!/usr/bin/env node
// pr-self-review engine (MVP): the deterministic half of the skill. Judgment lives in SKILL.md.
//
//   node .claude/skills/pr-self-review/scripts/self-review.mjs <command> [options]
//
//   collect [--base <ref>] [--only a,b] [--with a,b]   snapshot local changes, route files → skills,
//                                                      write one batch file per (skill, chunk) → run/plan.json
//   checks [--with-tests] [--no-toolchain]             deterministic checks → run/checks.json (failure = critical)
//   verdict                                            read run/findings/*.json + checks → verdict + run/report.md
//   override "<reason>"                                accept a BLOCK for the current diff (user's decision only)
//   gate                                               exit 0 if the current diff has PASS (or override), else 1
//   hook                                               Claude Code PreToolUse hook (stdin JSON)
//   status                                             print the gate state
//
// State: <repo>/.devdigest/self-review/{run,verdicts}/ (git-ignored).
// The verdict is keyed by a hash of (base + `git diff <base>` + untracked files): any change after the
// review makes it stale. Committing does not change the hash; rebasing onto a newer main does.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const SEVERITIES = ["critical", "major", "minor"];
const PACKAGES = ["server", "client", "reviewer-core", "e2e"];
const CODE_GLOB = "**/*.{ts,tsx,js,jsx,mjs,cjs}";
// A gated command must start a shell command (line start, after ; && || | ( $( ), optionally after
// env assignments. Mentions inside strings or arguments ("echo 'git push'") are not gated.
export const GATED = /(?:^|[;&|(\n]|\$\()\s*(?:[A-Za-z_]\w*=\S*\s+)*(?:gh\s+pr\s+(?:create|merge|ready)|git\s+(?:-C\s+\S+\s+)?push)(?=\s|$|[;&|)])/;
const STATE_RE = /^\.devdigest\/self-review\//;
const MIGRATIONS = "server/src/db/migrations/";

// ---------- utils
const readJson = (f, fallback) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : fallback);
const writeJson = (f, v) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(v, null, 2) + "\n"); };
const tail = (s, n) => s.trimEnd().split("\n").slice(-n).join("\n");
class UsageError extends Error { constructor(msg, code = 2) { super(msg); this.code = code; } }

const globCache = new Map();
export function globToRegExp(glob) {
  if (globCache.has(glob)) return globCache.get(glob);
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      i++;
      if (glob[i + 1] === "/") { i++; re += "(?:.*/)?"; } else re += ".*";
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else if (c === "{") {
      const end = glob.indexOf("}", i);
      re += "(?:" + glob.slice(i + 1, end).split(",").map((a) => a.replace(/[.+^$()|[\]\\]/g, "\\$&")).join("|") + ")";
      i = end;
    } else re += c.replace(/[.+^$(){}|[\]\\]/g, "\\$&");
  }
  const rx = new RegExp("^" + re + "$");
  globCache.set(glob, rx);
  return rx;
}
export const matchAny = (path, globs = []) => globs.some((g) => globToRegExp(g).test(path));

function git(root, args, { buffer = false, allowFail = false } = {}) {
  const r = spawnSync("git", args, { cwd: root, encoding: buffer ? null : "utf8", maxBuffer: 1 << 30 });
  if (r.status !== 0) {
    if (allowFail) return null;
    throw new Error(`git ${args.join(" ")} failed: ${String(r.stderr || "").trim()}`);
  }
  return r.stdout;
}
export const repoRoot = (cwd = process.cwd()) => git(cwd, ["rev-parse", "--show-toplevel"]).trim();
const stateDir = (root) => join(root, ".devdigest", "self-review");
const runDir = (root) => join(stateDir(root), "run");

export const loadMap = () => JSON.parse(readFileSync(process.env.SELF_REVIEW_MAP || join(SKILL_DIR, "references", "skill-map.json"), "utf8"));

export function resolveBase(root, explicit) {
  const ref = explicit || process.env.SELF_REVIEW_BASE;
  if (ref) return git(root, ["rev-parse", "--verify", `${ref}^{commit}`]).trim();
  for (const cand of ["origin/main", "main", "origin/master", "master"]) {
    const mb = git(root, ["merge-base", "HEAD", cand], { allowFail: true });
    if (mb) return mb.trim();
  }
  throw new UsageError("no base found (origin/main, main): pass --base <ref>");
}

const untrackedFiles = (root) =>
  git(root, ["ls-files", "--others", "--exclude-standard", "-z"]).split("\0").filter((f) => f && !STATE_RE.test(f)).sort();

export function diffHash(root, base) {
  const h = createHash("sha256").update(base).update(git(root, ["diff", "--binary", "--no-color", "--no-ext-diff", "-M", base], { buffer: true }));
  for (const f of untrackedFiles(root)) {
    h.update("\0" + f + "\0");
    try { h.update(readFileSync(join(root, f))); } catch { /* unreadable (socket, dir symlink): path is enough */ }
  }
  return h.digest("hex");
}

export function parseHunks(diffText) {
  const hunks = [];
  let cur = null, n = 0;
  for (const line of diffText.split("\n")) {
    const m = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/);
    if (m) { cur = { newStart: +m[1], newLines: m[2] === undefined ? 1 : +m[2], added: [], removed: [] }; hunks.push(cur); n = +m[1]; continue; }
    if (!cur || line.startsWith("\\")) continue;
    if (line.startsWith("+")) cur.added.push({ line: n++, text: line.slice(1) });
    else if (line.startsWith("-")) cur.removed.push(line.slice(1));
    else n++;
  }
  return hunks;
}

const ranges = (nums) => {
  const out = [];
  for (const x of nums) { const last = out.at(-1); if (last && x === last[1] + 1) last[1] = x; else out.push([x, x]); }
  return out.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(", ");
};

// ---------- skills + routing
export function installedSkills(root) {
  const dir = join(root, ".claude", "skills");
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(dir, d.name, "SKILL.md")))
    .map((d) => {
      const text = readFileSync(join(dir, d.name, "SKILL.md"), "utf8");
      const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      const name = fm?.[1].match(/^name:\s*["']?([^"'\n]+?)["']?\s*$/m)?.[1] ?? d.name;
      return { name, path: `.claude/skills/${d.name}/SKILL.md` };
    });
}

export function route(files, map, skills, { withSkills = [], only = [] } = {}) {
  const byName = new Map(skills.map((s) => [s.name, s]));
  const routedNames = new Set(map.routes.map((r) => r.skill));
  const excluded = new Set(Object.keys(map.excludedSkills || {}));
  const unmapped = skills.map((s) => s.name).filter((n) => !routedNames.has(n) && !excluded.has(n));
  const unknown = [...withSkills, ...only].filter((n) => !routedNames.has(n));
  const missing = [...routedNames].filter((n) => !byName.has(n));
  const pairs = [], unrouted = [], seen = new Set();
  for (const f of files) {
    if (f.status === "D" || f.excluded || f.binary) continue;
    let hit = false;
    for (const r of map.routes) {
      if (!byName.has(r.skill) || (only.length && !only.includes(r.skill))) continue;
      if (r.optIn && !withSkills.includes(r.skill) && !only.includes(r.skill)) continue;
      if (matchAny(f.path, r.excludePaths)) continue;
      const byPath = matchAny(f.path, r.paths);
      const byContent = !byPath && (r.contentTriggers?.length ?? 0) > 0 && matchAny(f.path, r.triggerPaths || [CODE_GLOB]) &&
        r.contentTriggers.some((t) => new RegExp(t).test(f.addedText));
      if (!byPath && !byContent) continue;
      hit = true;
      const k = r.skill + "\0" + f.path;
      if (!seen.has(k)) { seen.add(k); pairs.push({ skill: r.skill, file: f.path, reason: byPath ? "path" : "content", model: r.model || map.defaults?.model }); }
    }
    if (!hit) unrouted.push(f.path);
  }
  return { pairs, unrouted, unmapped, unknown, missing, skillPath: (n) => byName.get(n)?.path };
}

// ---------- collect
function describe(root, base, e, map) {
  const f = { path: e.path, status: e.status, ...(e.oldPath && { oldPath: e.oldPath }) };
  f.package = PACKAGES.find((p) => f.path.startsWith(p + "/")) || "root";
  f.excluded = matchAny(f.path, map.excludeFiles);
  let content = null;
  if (f.status !== "D") { try { content = readFileSync(join(root, f.path)); } catch { /* gone or not a file */ } }
  f.binary = content ? content.subarray(0, 8000).includes(0) : false;
  let diff = "";
  if (f.status === "U") {
    if (content && !f.binary) {
      const lines = content.toString("utf8").split("\n");
      if (lines.at(-1) === "") lines.pop();
      diff = `@@ -0,0 +1,${lines.length} @@\n` + lines.map((l) => "+" + l).join("\n");
    }
  } else if (!f.binary) {
    const raw = git(root, ["diff", "--no-color", "--no-ext-diff", "-M", "-U3", base, "--", ...(f.oldPath ? [f.oldPath, f.path] : [f.path])]);
    const at = raw.indexOf("\n@@");
    diff = at >= 0 ? raw.slice(at + 1) : "";
  }
  const hunks = parseHunks(diff);
  f.hunks = hunks.map((h) => ({ newStart: h.newStart, newLines: h.newLines }));
  f.addedLines = hunks.flatMap((h) => h.added.map((a) => a.line));
  f.addedText = hunks.flatMap((h) => h.added.map((a) => a.text)).join("\n");
  f.removedText = hunks.flatMap((h) => h.removed).join("\n");
  f.diff = diff.length > 200_000 ? diff.slice(0, 200_000) + "\n… (diff truncated: read the file)" : diff;
  return f;
}

export function collect(root, opts = {}) {
  const map = loadMap();
  const base = resolveBase(root, opts.base);
  const entries = [];
  const z = git(root, ["diff", "--name-status", "-z", "-M", "--no-color", base]).split("\0");
  for (let i = 0; i < z.length;) {
    const st = z[i++];
    if (!st) continue;
    if (st[0] === "R" || st[0] === "C") entries.push({ status: st[0], oldPath: z[i++], path: z[i++] });
    else entries.push({ status: st[0], path: z[i++] });
  }
  for (const p of untrackedFiles(root)) entries.push({ status: "U", path: p });
  const files = entries.map((e) => describe(root, base, e, map));

  const r = route(files, map, installedSkills(root), { withSkills: opts.with || [], only: opts.only || [] });
  if (r.unknown.length) throw new UsageError(`unknown skill in --with/--only: ${r.unknown.join(", ")}`);
  if (r.unmapped.length) {
    throw new UsageError(`skills not in skill-map.json: ${r.unmapped.join(", ")}.\n` +
      `Add a route for each (references/skill-map.json → routes) or list it under excludedSkills with a reason.`);
  }

  rmSync(runDir(root), { recursive: true, force: true });
  const byPath = new Map(files.map((f) => [f.path, f]));
  const batches = [];
  const { maxFiles = 15, maxDiffChars = 60000 } = map.batch || {};
  for (const skill of [...new Set(r.pairs.map((p) => p.skill))]) {
    const ps = r.pairs.filter((p) => p.skill === skill).sort((a, b) => a.file.localeCompare(b.file));
    let chunk = [], size = 0;
    const flush = () => {
      if (!chunk.length) return;
      const id = `b${String(batches.length + 1).padStart(2, "0")}-${skill}`;
      const b = { id, skill, model: chunk[0].model, skillPath: r.skillPath(skill), files: chunk.map((p) => p.file),
        payload: `.devdigest/self-review/run/batches/${id}.md`, output: `.devdigest/self-review/run/findings/${id}.json` };
      writeFileSync(mkdirp(join(root, b.payload)), renderBatch(b, chunk, byPath, base));
      batches.push(b);
      chunk = []; size = 0;
    };
    for (const p of ps) {
      const len = byPath.get(p.file).diff.length;
      if (chunk.length && (chunk.length >= maxFiles || size + len > maxDiffChars)) flush();
      chunk.push(p); size += len;
    }
    flush();
  }
  mkdirSync(join(runDir(root), "findings"), { recursive: true });

  const plan = {
    base, baseRef: opts.base || process.env.SELF_REVIEW_BASE || null,
    head: git(root, ["rev-parse", "HEAD"]).trim(),
    branch: git(root, ["rev-parse", "--abbrev-ref", "HEAD"]).trim(),
    diffHash: diffHash(root, base), createdAt: new Date().toISOString(),
    files: files.map(({ diff, addedText, removedText, ...rest }) => rest),
    pairs: r.pairs, unrouted: r.unrouted, missingSkills: r.missing, batches,
  };
  writeJson(join(runDir(root), "plan.json"), plan);
  // keep full file records (with added/removed text) for checks
  writeJson(join(runDir(root), "changes.json"), files.map(({ diff, ...rest }) => rest));
  return plan;
}

function mkdirp(file) { mkdirSync(dirname(file), { recursive: true }); return file; }

function renderBatch(b, chunk, byPath, base) {
  const list = chunk.map((p) => {
    const f = byPath.get(p.file);
    const where = f.status === "U" || f.status === "A" ? "new file" : `changed lines ${ranges(f.addedLines) || "(deletions only)"}`;
    return `- \`${f.path}\` (${f.status}${f.oldPath ? ` from ${f.oldPath}` : ""}; ${where}; matched by ${p.reason})`;
  }).join("\n");
  const diffs = chunk.map((p) => `### ${p.file}\n\n\`\`\`diff\n${byPath.get(p.file).diff}\n\`\`\``).join("\n\n");
  return `# Review batch ${b.id}

- Skill (your rulebook): \`${b.skillPath}\`
- Severity rubric: \`.claude/skills/pr-self-review/references/severity-rubric.md\`
- Output format: \`.claude/skills/pr-self-review/references/finding-schema.md\`
- Write your JSON to: \`${b.output}\`
- Base commit: \`${base}\` (diff = base → working tree, uncommitted changes included)

## Files to review (only these)

${list}

## Diff

${diffs}
`;
}

// ---------- checks
const TOOLCHAIN = {
  server: { pm: "pnpm", steps: [["typecheck", ["typecheck"]], ["lint:arch", ["lint:arch"]]], lint: ["exec", "eslint"], test: ["exec", "vitest", "run", "--exclude", "**/*.it.test.ts"] },
  client: { pm: "pnpm", steps: [["typecheck", ["typecheck"]]], lint: ["exec", "eslint"], test: ["exec", "vitest", "run"] },
  "reviewer-core": { pm: "npm", steps: [["typecheck", ["run", "typecheck"]]], lint: ["exec", "--", "eslint"], test: ["test"] },
};

function runCmd(cmd, args, cwd) {
  return new Promise((resolve) => {
    const started = Date.now();
    let out = "";
    const p = spawn(cmd, args, { cwd, env: { ...process.env, CI: "1", FORCE_COLOR: "0" } });
    p.stdout.on("data", (d) => { out += d; });
    p.stderr.on("data", (d) => { out += d; });
    p.on("error", (e) => resolve({ code: 127, out: String(e), ms: Date.now() - started }));
    p.on("close", (code) => resolve({ code, out, ms: Date.now() - started }));
  });
}

const checkFinding = (rule, severity, file, title, evidence, fix, line = null) =>
  ({ source: "check", skill: "checks", rule, severity, file, line, title, evidence, why: "", fix, confidence: "high" });

export function journalAppendOnly(f) {
  const norm = (l) => l.trim().replace(/,$/, "");
  const added = new Set(f.addedText.split("\n").map(norm));
  return f.removedText.split("\n").every((l) => /^[\s[\]{},]*$/.test(l) || added.has(norm(l)));
}

export function staticChecks(files) {
  const findings = [];
  const migs = files.filter((f) => f.path.startsWith(MIGRATIONS) || f.oldPath?.startsWith(MIGRATIONS));
  const newSql = migs.some((f) => (f.status === "A" || f.status === "U") && f.path.endsWith(".sql"));
  for (const f of migs) {
    if (f.status === "A" || f.status === "U") continue;
    if (f.path === MIGRATIONS + "meta/_journal.json" && f.status === "M" && newSql && journalAppendOnly(f)) continue;
    findings.push(checkFinding("do-not-touch/migrations", "critical", f.path,
      `Existing migration file ${f.status === "D" ? "deleted" : f.status === "R" ? "renamed" : "edited"}`,
      `${f.status} ${f.oldPath ? f.oldPath + " → " : ""}${f.path}`,
      `Restore it (git checkout ${"<base>"} -- ${f.oldPath || f.path}). Schema changes go through server/src/db/schema/ → pnpm db:generate (root CLAUDE.md, "Do not touch").`));
  }
  const schema = files.filter((f) => f.path.startsWith("server/src/db/schema/") && !/\.test\.ts$/.test(f.path));
  if (schema.length && !newSql) {
    findings.push(checkFinding("schema-without-migration", "major", schema[0].path,
      "DB schema changed but no new migration in the diff", schema.map((f) => f.path).join(", "),
      "Run `cd server && pnpm db:generate` and commit the new migration (or ignore if the change does not affect SQL)."));
  }
  return findings;
}

export async function runChecks(root, { withTests = false, toolchain = true } = {}) {
  const plan = readJson(join(runDir(root), "plan.json"));
  if (!plan) throw new UsageError("run `collect` first");
  const files = readJson(join(runDir(root), "changes.json"), []);
  const findings = staticChecks(files);
  const results = [];
  const live = files.filter((f) => !f.excluded);

  if (live.some((f) => /^(server|client)\/src\/vendor\/shared\//.test(f.path)) && existsSync(join(root, "scripts/sync-shared.sh"))) {
    const r = await runCmd("bash", ["scripts/sync-shared.sh", "--check"], root);
    results.push({ name: "shared contracts in sync", status: r.code === 0 ? "pass" : "fail", ms: r.ms });
    if (r.code !== 0) findings.push(checkFinding("shared-contracts-sync", "critical", "server/src/vendor/shared/",
      "server and client copies of @devdigest/shared differ (CI shared-contracts.yml fails)", tail(r.out, 20),
      "Edit the server copy, then run ./scripts/sync-shared.sh"));
  }

  if (toolchain) {
    const pkgs = Object.keys(TOOLCHAIN).filter((p) => live.some((f) => f.package === p) && existsSync(join(root, p, "package.json")));
    await Promise.all(pkgs.map(async (pkg) => {
      const tc = TOOLCHAIN[pkg];
      const cwd = join(root, pkg);
      const lintFiles = live.filter((f) => f.package === pkg && f.status !== "D" && matchAny(f.path, [CODE_GLOB])).map((f) => f.path.slice(pkg.length + 1));
      const steps = [...tc.steps.map(([n, a]) => [n, a])];
      if (lintFiles.length) steps.push(["eslint (changed files)", [...tc.lint, ...lintFiles]]);
      if (withTests) steps.push(["unit tests", tc.test]);
      for (const [name, args] of steps) {
        const label = `${pkg}: ${name}`;
        if (!existsSync(join(cwd, "node_modules"))) {
          results.push({ name: label, status: "skipped" });
          findings.push(checkFinding(`toolchain/${pkg}`, "major", `${pkg}/`, `${label} not run: dependencies not installed`, "", `cd ${pkg} && ${tc.pm} install, then re-run`));
          continue;
        }
        const r = await runCmd(tc.pm, args, cwd);
        results.push({ name: label, status: r.code === 0 ? "pass" : "fail", ms: r.ms, command: `cd ${pkg} && ${tc.pm} ${args.join(" ")}` });
        if (r.code !== 0) findings.push(checkFinding(`toolchain/${pkg}/${name}`, "critical", `${pkg}/`, `${label} failed (CI would fail)`,
          tail(r.out, 30), `Run \`cd ${pkg} && ${tc.pm} ${args.slice(0, 3).join(" ")}${args.length > 3 ? " …" : ""}\` and fix the errors.`));
      }
    }));
  }
  const out = { diffHash: plan.diffHash, findings, results };
  writeJson(join(runDir(root), "checks.json"), out);
  return out;
}

// ---------- verdict
export function normalizeFinding(raw, skill) {
  if (!raw || typeof raw !== "object") return { error: "finding is not an object" };
  const severity = String(raw.severity || "").toLowerCase();
  if (!SEVERITIES.includes(severity)) return { error: `bad severity "${raw.severity}" (${raw.file})` };
  if (!raw.file || !raw.title) return { error: "finding without file or title" };
  const line = raw.line == null ? null : Number(raw.line);
  if (line !== null && !Number.isInteger(line)) return { error: `bad line "${raw.line}" (${raw.file})` };
  const confidence = ["high", "medium", "low"].includes(raw.confidence) ? raw.confidence : "medium";
  const f = { source: "llm", skill: raw.skill || skill, rule: String(raw.rule || "general"), severity,
    file: String(raw.file).replace(/^\.\//, ""), line, title: String(raw.title), evidence: String(raw.evidence || ""),
    why: String(raw.why || ""), fix: String(raw.fix || ""), confidence };
  if (f.severity === "critical" && confidence === "low") { f.severity = "major"; f.note = "low-confidence critical downgraded to major"; }
  return { finding: f };
}

function inDiff(f, file) {
  if (f.source === "check") return true;
  if (!file || file.status === "D" || file.excluded) return false;
  if (f.line == null || file.status === "U" || file.status === "A") return true;
  return file.hunks.some((h) => f.line >= h.newStart - 3 && f.line <= h.newStart + Math.max(h.newLines, 1) + 3);
}

export function verdict(root) {
  const plan = readJson(join(runDir(root), "plan.json"));
  const checks = readJson(join(runDir(root), "checks.json"));
  if (!plan) throw new UsageError("run `collect` first");
  if (!checks || checks.diffHash !== plan.diffHash) throw new UsageError("run `checks` for this collect first");
  if (diffHash(root, plan.base) !== plan.diffHash) throw new UsageError("files changed since `collect`: run the review again", 3);

  const errors = [], findings = [], dropped = [];
  const byPath = new Map(plan.files.map((f) => [f.path, f]));
  for (const b of plan.batches) {
    const out = join(root, b.output);
    if (!existsSync(out)) { errors.push(`${b.id}: missing ${b.output}`); continue; }
    let data;
    try { data = JSON.parse(readFileSync(out, "utf8")); } catch (e) { errors.push(`${b.id}: invalid JSON (${e.message})`); continue; }
    const list = Array.isArray(data) ? data : data?.findings;
    if (!Array.isArray(list)) { errors.push(`${b.id}: no "findings" array`); continue; }
    for (const raw of list) {
      const v = normalizeFinding(raw, b.skill);
      if (v.error) { errors.push(`${b.id}: ${v.error}`); continue; }
      (inDiff(v.finding, byPath.get(v.finding.file)) ? findings : dropped).push(v.finding);
    }
  }
  if (errors.length) throw new UsageError(`cannot build a verdict:\n  ${errors.join("\n  ")}\nRe-run the listed batches (do not invent findings).`, 1);

  findings.push(...checks.findings);
  const rank = (s) => SEVERITIES.indexOf(s);
  findings.sort((a, b) => rank(a.severity) - rank(b.severity) || a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0));
  findings.forEach((f, i) => { f.id = `F${i + 1}`; });
  const counts = Object.fromEntries(SEVERITIES.map((s) => [s, findings.filter((f) => f.severity === s).length]));
  const coverage = {};
  for (const p of plan.pairs) (coverage[p.skill] ||= []).push(p.file);

  const record = {
    version: 1, verdict: counts.critical > 0 ? "BLOCK" : "PASS", diffHash: plan.diffHash, base: plan.base, head: plan.head,
    branch: plan.branch, createdAt: new Date().toISOString(), counts, findings, droppedOutsideDiff: dropped.length,
    checks: checks.results, coverage, unrouted: plan.unrouted, missingSkills: plan.missingSkills,
    filesTotal: plan.files.length, override: null,
  };
  writeJson(join(stateDir(root), "verdicts", `${plan.diffHash}.json`), record);
  writeFileSync(join(runDir(root), "report.md"), renderReport(record));
  return record;
}

export function renderReport(r) {
  const loc = (f) => (f.line ? `${f.file}:${f.line}` : f.file);
  const block = (f) => [
    `- **${f.id}** \`${loc(f)}\` — ${f.title} _(${f.skill} / ${f.rule})_`,
    f.evidence && `  - Evidence: ${f.evidence.includes("\n") ? "\n\n```\n" + f.evidence + "\n```\n" : "`" + f.evidence + "`"}`,
    f.why && `  - Why: ${f.why}`,
    f.fix && `  - Fix: ${f.fix}`,
  ].filter(Boolean).join("\n");
  const sec = (s) => r.findings.filter((f) => f.severity === s);
  const lines = [
    `## PR self-review: ${r.verdict}${r.override ? " (overridden)" : ""}`,
    "",
    `Branch \`${r.branch}\` · base \`${r.base.slice(0, 7)}\` · diff \`${r.diffHash.slice(0, 12)}\` · ${r.filesTotal} files · ` +
      `${r.counts.critical} critical · ${r.counts.major} major · ${r.counts.minor} minor`,
  ];
  if (r.override) lines.push("", `> Override by ${r.override.by} at ${r.override.at}: ${r.override.reason}`);
  if (sec("critical").length) lines.push("", "### Critical (blocks the PR)", "", ...sec("critical").map(block));
  if (sec("major").length) lines.push("", "### Major", "", ...sec("major").map(block));
  if (sec("minor").length) lines.push("", "### Minor", "", ...sec("minor").map((f) => `- **${f.id}** \`${loc(f)}\` — ${f.title} _(${f.skill})_`));
  lines.push("", "### Checks", "");
  lines.push(...(r.checks.length ? r.checks.map((c) => `- ${c.status.toUpperCase()} ${c.name}${c.ms ? ` (${Math.round(c.ms / 1000)}s)` : ""}`) : ["- none applied"]));
  lines.push("", "### Coverage (skill → files)", "");
  lines.push(...Object.entries(r.coverage).map(([s, fs]) => `- ${s}: ${fs.length} file(s)`));
  if (r.unrouted.length) lines.push("", `Not reviewed by any skill (${r.unrouted.length}): ${r.unrouted.slice(0, 30).map((p) => "`" + p + "`").join(", ")}${r.unrouted.length > 30 ? " …" : ""}`);
  if (r.missingSkills?.length) lines.push("", `Skills in skill-map.json but not installed: ${r.missingSkills.join(", ")}`);
  if (r.droppedOutsideDiff) lines.push("", `${r.droppedOutsideDiff} finding(s) dropped: outside the changed lines.`);
  return lines.join("\n") + "\n";
}

// ---------- gate
export function findCurrentVerdict(root) {
  const dir = join(stateDir(root), "verdicts");
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => join(dir, f))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs).slice(0, 30);
  const hashByBase = new Map();
  for (const file of files) {
    let rec;
    try { rec = JSON.parse(readFileSync(file, "utf8")); } catch { continue; }
    if (!rec?.base) continue;
    if (!hashByBase.has(rec.base)) { let h = null; try { h = diffHash(root, rec.base); } catch { /* base gone */ } hashByBase.set(rec.base, h); }
    if (hashByBase.get(rec.base) === rec.diffHash) return { file, record: rec };
  }
  return null;
}

export function gateState(root) {
  const v = findCurrentVerdict(root);
  if (v) {
    const r = v.record;
    if (r.verdict === "PASS") return { ok: true, msg: `PASS (${r.counts.major} major, ${r.counts.minor} minor)` };
    if (r.override) return { ok: true, msg: `BLOCK overridden by ${r.override.by}: ${r.override.reason}` };
    const crit = r.findings.filter((f) => f.severity === "critical");
    return { ok: false, msg: `self-review verdict is BLOCK (${crit.length} critical):\n` +
      crit.slice(0, 10).map((f) => `  ${f.id} ${f.line ? `${f.file}:${f.line}` : f.file} — ${f.title}`).join("\n") +
      `\nFix them and run /pr-self-review again. Overriding is the user's decision only (see .devdigest/self-review/run/report.md).` };
  }
  let base;
  try { base = resolveBase(root); } catch (e) { return { ok: false, msg: e.message }; }
  const clean = spawnSync("git", ["diff", "--quiet", base], { cwd: root }).status === 0 && untrackedFiles(root).length === 0;
  if (clean) return { ok: true, msg: "no local changes vs base" };
  return { ok: false, msg: "no self-review for the current changes (or they changed after the last review). Run /pr-self-review first." };
}

export function override(root, reason) {
  if (!reason || reason.trim().length < 10) throw new UsageError('give a real reason: override "<why this BLOCK is acceptable>" (≥10 chars)');
  const v = findCurrentVerdict(root);
  if (!v) throw new UsageError("no verdict for the current diff: run the review first");
  if (v.record.verdict === "PASS") return v.record;
  const by = git(root, ["config", "user.name"], { allowFail: true })?.trim() || "unknown";
  v.record.override = { reason: reason.trim(), at: new Date().toISOString(), by };
  writeJson(v.file, v.record);
  if (existsSync(runDir(root))) writeFileSync(join(runDir(root), "report.md"), renderReport(v.record));
  return v.record;
}

async function readStdin() { let s = ""; for await (const c of process.stdin) s += c; return s; }

async function hook() {
  let input = {};
  try { input = JSON.parse((await readStdin()) || "{}"); } catch { return; }
  const cmd = input?.tool_input?.command ?? "";
  if (typeof cmd !== "string" || !GATED.test(cmd)) return;
  let st;
  try { st = gateState(repoRoot(input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd())); }
  catch (e) { st = { ok: false, msg: `gate error: ${e.message}` }; }
  if (st.ok) return;
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny",
    permissionDecisionReason: `pr-self-review gate: ${st.msg}` } }));
}

// ---------- cli
function parseArgs(argv) {
  const o = { with: [], only: [], _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--base") o.base = argv[++i];
    else if (a === "--with") o.with.push(...argv[++i].split(","));
    else if (a === "--only") o.only.push(...argv[++i].split(","));
    else if (a === "--with-tests") o.withTests = true;
    else if (a === "--no-toolchain") o.toolchain = false;
    else o._.push(a);
  }
  return o;
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const o = parseArgs(rest);
  if (cmd === "hook") return hook();
  const root = repoRoot();
  switch (cmd) {
    case "collect": {
      const p = collect(root, o);
      const live = p.files.filter((f) => !f.excluded && f.status !== "D");
      console.log(`pr-self-review · base ${p.base.slice(0, 7)} · ${p.files.length} changed files (${p.files.length - live.length} excluded/deleted, ${p.unrouted.length} not routed)`);
      const bySkill = {};
      for (const b of p.batches) { bySkill[b.skill] ||= { files: 0, batches: 0, model: b.model }; bySkill[b.skill].files += b.files.length; bySkill[b.skill].batches++; }
      console.log("skill".padEnd(28) + "files  batches  model");
      for (const [s, v] of Object.entries(bySkill)) console.log(s.padEnd(28) + String(v.files).padStart(5) + String(v.batches).padStart(9) + "  " + (v.model || "-"));
      console.log(`${p.batches.length} batch(es) → .devdigest/self-review/run/plan.json`);
      if (p.missingSkills.length) console.log(`warning: in skill-map.json but not installed: ${p.missingSkills.join(", ")}`);
      return;
    }
    case "checks": {
      const c = await runChecks(root, o);
      for (const r of c.results) console.log(`${r.status.toUpperCase().padEnd(7)} ${r.name}`);
      const crit = c.findings.filter((f) => f.severity === "critical").length;
      console.log(`checks: ${c.findings.length} finding(s), ${crit} critical → .devdigest/self-review/run/checks.json`);
      return;
    }
    case "verdict": {
      const r = verdict(root);
      process.stdout.write(renderReport(r));
      console.log(`\nverdict ${r.verdict} → .devdigest/self-review/verdicts/${r.diffHash.slice(0, 12)}….json, report → .devdigest/self-review/run/report.md`);
      return;
    }
    case "override": {
      const r = override(root, o._.join(" "));
      console.log(r.override ? `override recorded: ${r.override.reason}` : "verdict is PASS: nothing to override");
      return;
    }
    case "gate":
    case "status": {
      const st = gateState(root);
      console[st.ok ? "log" : "error"](`pr-self-review gate: ${st.ok ? "OPEN" : "CLOSED"} — ${st.msg}`);
      if (cmd === "gate" && !st.ok) process.exitCode = 1;
      return;
    }
    default:
      throw new UsageError("usage: self-review.mjs collect|checks|verdict|override|gate|status|hook (see header)");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(`pr-self-review: ${e.message}`);
    process.exitCode = e instanceof UsageError ? e.code : 1;
  });
}
