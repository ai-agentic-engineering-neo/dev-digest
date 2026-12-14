import { randomUUID } from 'node:crypto';
import PQueue from 'p-queue';
import type { Container } from '../../platform/container.js';
import type { Provider, ProjectContextTrace, Review, RunTrace, UnifiedDiff } from '@devdigest/shared';
import { reviewPullRequest, countBlockers } from '@devdigest/reviewer-core';
import { RunLogger } from '../../platform/run-logger.js';
import * as schema from '../../db/schema.js';
import type { AgentRow } from '../../db/rows.js';
import type { ReviewRepository, FindingRow, PullRow, ReviewRow } from './repository.js';
import { REVIEW_STRATEGY, MAX_PARALLEL_AGENTS } from './constants.js';
import { taskLine, formatSkillBlocks, buildGateDecisions } from './helpers.js';
import { withPromptTokens } from '../../platform/trace-builder.js';
import { PromptLog, loadKnownSecrets } from '../../platform/prompt-log.js';
import { loadDiff } from './diff-loader.js';
import type { IntentOutcome } from '../intent/types.js';

/** Thrown by a run when the user cancels it mid-flight (between map files). */
export class RunCancelledError extends Error {
  constructor() {
    super('Run cancelled');
    this.name = 'RunCancelledError';
  }
}

/** Intent-layer specs plus the attached documents that were sent, each path once. */
function specsRead(intentSpecs: string[], pc: ProjectContextTrace | undefined): string[] {
  const attached = (pc?.docs ?? [])
    .filter((d) => d.status === 'injected' || d.status === 'truncated')
    .map((d) => d.path);
  return [...new Set([...intentSpecs, ...attached])];
}

/** Minimal structured logger (pino-compatible: (obj, msg)) for runtime logs. */
export type Logger = {
  info: (obj: unknown, msg?: string) => void;
  warn: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
  debug: (obj: unknown, msg?: string) => void;
};

// A reduced "Review per file" — same schema as Review (the model returns a small
// Review per file; we merge findings + take the worst verdict / mean score).
export type RunOutcome = {
  review: ReviewRow;
  findings: FindingRow[];
  grounding: string;
  raw: Review;
};

/**
 * Owns the background execution of queued agent runs (extracted from
 * ReviewService; behaviour unchanged). Loads the diff + intent once, then
 * map-reduces each agent, streaming events over the runBus and persisting each
 * review. Per-agent failures are isolated.
 */
export class ReviewRunExecutor {
  constructor(
    private container: Container,
    private repo: ReviewRepository,
    private agents: Container['agentsRepo'],
  ) {}

  /**
   * Background execution of the queued agent runs (NOT awaited by the route).
   * Loads the diff + intent once, then map-reduces each agent, streaming events
   * over the runBus and persisting each review. Per-agent failures are isolated.
   */
  async executeRuns(
    workspaceId: string,
    pull: PullRow,
    repo: typeof schema.repos.$inferSelect,
    jobs: { agent: AgentRow; runId: string }[],
    logger?: Logger,
  ): Promise<void> {
    // ONE logger fanned out over every queued run: shared pre-work (diff +
    // intent) is streamed into each target agent's Live Log and persisted into
    // each run's trace. Per-agent work below narrows it to a single run.
    const runLog = new RunLogger(
      this.container.runBus,
      jobs.map((j) => j.runId),
      logger,
      { prId: pull.id },
    );

    // Pre-work failure (e.g. diff load) fails EVERY queued run. The error was
    // already emitted via runLog (fanned out → in each run's buffer); here we
    // mark the rows failed and persist the buffered log so it survives a reload.
    const failAll = async (msg: string) => {
      for (const { runId, agent } of jobs) {
        // Trace first, then the end state (REQ-100): a reader that sees an
        // ended run always finds its trace.
        await this.repo
          .saveRunTrace(runId, this.traceFromBuffer(runId, pull, agent, '0/0 passed'))
          .catch(() => undefined);
        await this.repo
          .completeAgentRun(runId, {
            status: 'failed',
            durationMs: 0,
            tokensIn: 0,
            tokensOut: 0,
            findingsCount: 0,
            grounding: '0/0 passed',
            error: msg,
          })
          .catch(() => undefined);
        this.container.runBus.complete(runId);
      }
    };

    let diff: UnifiedDiff;
    try {
      diff = await runLog.step('Loading PR diff', () => loadDiff(this.container, this.repo, workspaceId, pull, repo), {
        kind: 'tool',
      });
    } catch (err) {
      runLog.error(`Failed to load PR diff: ${(err as Error).message}`);
      await failAll(`Failed to load PR diff: ${(err as Error).message}`);
      return;
    }
    runLog.info(`Diff ready — ${diff.files.length} changed file(s); starting ${jobs.length} agent run(s)`);

    // Ties the Live Log to the server's `prompt.assembled` records.
    const correlationId = randomUUID();
    runLog.info(`correlation id: ${correlationId}`);

    // Derived once per PR and shared by every agent; undefined = review without it.
    const intent = await this.deriveIntent(workspaceId, pull.id, runLog, correlationId, logger);

    // At most MAX_PARALLEL_AGENTS agents run at once; the others stay `queued`.
    const queue = new PQueue({ concurrency: MAX_PARALLEL_AGENTS });
    for (const { agent, runId } of jobs) {
      void queue.add(async () => {
        // Cancelled while still queued: never start, just persist why.
        if (!(await this.repo.markRunStarted(runId))) {
          runLog.forRun(runId, { agent: agent.name }).info('Cancelled before start');
          await this.repo
            .saveRunTrace(runId, this.traceFromBuffer(runId, pull, agent, '0/0 passed'))
            .catch(() => undefined);
          this.container.runBus.complete(runId);
          return;
        }
        const agentStart = Date.now();
        logger?.info(
          { runId, agent: agent.name, provider: agent.provider, model: agent.model, prId: pull.id },
          `review: agent "${agent.name}" started (${agent.provider}/${agent.model})`,
        );
        try {
          const outcome = await this.runOneAgent(workspaceId, pull, repo, diff, intent, agent, runId, runLog, {
            correlationId,
            logger,
          });
          logger?.info(
            {
              runId,
              agent: agent.name,
              findings: outcome.findings.length,
              grounding: outcome.grounding,
              durationMs: Date.now() - agentStart,
            },
            `review: agent "${agent.name}" done — ${outcome.findings.length} finding(s)`,
          );
        } catch (err) {
          // runOneAgent already persisted the failure/cancel (status + error +
          // trace) and completed the bus; here we only log at the run level.
          const cancelled = err instanceof RunCancelledError;
          logger?.[cancelled ? 'info' : 'error'](
            { runId, agent: agent.name, err: (err as Error).message, durationMs: Date.now() - agentStart },
            `review: agent "${agent.name}" ${cancelled ? 'cancelled' : 'failed'}`,
          );
        }
      });
    }
    await queue.onIdle();
  }

  /** Execute a single agent's review against a PR, streaming progress. */
  private async runOneAgent(
    workspaceId: string,
    pull: PullRow,
    repo: typeof schema.repos.$inferSelect,
    diff: UnifiedDiff,
    intent: IntentOutcome | undefined,
    agent: AgentRow,
    runId: string,
    parentLog: RunLogger,
    tracing: { correlationId: string; logger: Logger | undefined },
  ): Promise<RunOutcome> {
    const start = Date.now();
    // Narrow the fanned-out pre-work logger to THIS run; the shared diff/intent
    // events are already in this run's buffer, so the persisted trace below
    // (built from the buffer) includes them too.
    const runLog = parentLog.forRun(runId, { agent: agent.name });

    runLog.info(`Starting review with agent "${agent.name}" (${agent.provider}/${agent.model})`);
    let promptLog: PromptLog | undefined;
    // Set once resolution ran, so a failure trace can still record what was sent.
    let projectContext: ProjectContextTrace | undefined;

    try {
      // Resolve the agent's LLM provider. (container.llm throws if the provider
      // key is missing — caught below and persisted as a failed run.)
      const llm = await runLog.step(
        `Resolving ${agent.provider} provider`,
        () => this.container.llm(agent.provider as Provider),
        { kind: 'tool' },
      );

      // Per-agent repo-intel toggle (Agent editor). When an agent opts out we
      // skip all enrichment entirely so its prompt is identical to the
      // repo-intel-off baseline — independent of the global REPO_INTEL_ENABLED
      // flag, which still gates the facade internally.
      const repoIntelOn = agent.repoIntel !== false;
      if (!repoIntelOn) runLog.info('Repo intel disabled for this agent — skipping context enrichment');

      // T1.3 — callers-in-prompt. Best-effort: when repo-intel is off the facade
      // returns []; we omit the section and behavior is identical to the
      // pre-T1.3 prompt (acceptance #10).
      const callersDigest = repoIntelOn
        ? await this.buildCallersDigest(pull.repoId, diff, runLog)
        : undefined;

      // T3 — repo skeleton + "changed files are top-5%" framing. Both best-
      // effort: when repo-intel is off / unindexed the facade degrades and the
      // prompt is identical to the pre-T3 shape.
      const repoMap = repoIntelOn ? await this.buildRepoMapDigest(pull.repoId, runLog) : undefined;
      const rankNote = repoIntelOn ? await this.buildRankNote(pull.repoId, diff, runLog) : '';

      // Skills linked to this agent (ordered by link order); only enabled ones.
      const linkedSkills = await this.agents.linkedSkills(agent.id);
      const skillBlocks = formatSkillBlocks(linkedSkills);
      if (skillBlocks.length > 0) runLog.info(`skills: ${skillBlocks.length} enabled skill(s) attached`);

      // Project Context: documents attached to this agent (and its enabled
      // skills) for this PR's repository, resolved ONCE for the whole run. Best-
      // effort: a failure sends no project context (info line, not an error).
      let projectBodies: string[] = [];
      try {
        const pc = await this.container.contextDocs.resolveForRun({
          workspaceId,
          repo: { id: repo.id, owner: repo.owner, name: repo.name, clonePath: repo.clonePath },
          agentId: agent.id,
          agentName: agent.name,
          changedPaths: diff.files.map((f) => f.path),
        });
        for (const line of pc.logLines) runLog.info(line);
        projectBodies = pc.bodies;
        if (pc.trace) projectContext = pc.trace;
      } catch (err) {
        runLog.info(`project context: skipped — ${(err as Error).message}; reviewing without it`);
      }

      const task = taskLine(pull) + rankNote;

      const mode = this.container.config.promptLog;
      const log = new PromptLog(
        tracing.logger,
        mode,
        {
          correlationId: tracing.correlationId,
          feature: 'review',
          runId,
          prId: pull.id,
          agentId: agent.id,
          provider: agent.provider,
          model: agent.model,
        },
        await loadKnownSecrets(mode, this.container.secrets),
      );
      promptLog = log;
      const skillNames = linkedSkills
        .filter((l) => l.skill.enabled)
        .sort((a, b) => a.order - b.order) // the order formatSkillBlocks sends them in
        .map((l) => l.skill.name);

      // ---- Engine: assemble → single-pass → grounding -----------------------
      // The pure review pipeline lives in @devdigest/reviewer-core (shared with
      // the CI runner). The service owns only I/O: repo-intel context resolution
      // above, and persistence + observability below.
      const outcome = await reviewPullRequest({
        systemPrompt: agent.systemPrompt,
        model: agent.model,
        diff,
        llm,
        // Per-agent review strategy (configured in the Agent editor); falls back
        // to the studio default. single-pass = whole diff in one call.
        strategy: agent.strategy ?? REVIEW_STRATEGY,
        // T1.3 — pass the callers digest only when we built one. assemblePrompt
        // omits the section when this is empty/undefined.
        ...(callersDigest ? { callers: callersDigest } : {}),
        // T3 — repo skeleton, same omit-when-empty contract.
        ...(repoMap ? { repoMap } : {}),
        // Enabled linked skills, in link order; omitted when none.
        ...(skillBlocks.length > 0 ? { skills: skillBlocks } : {}),
        // Attached project documents (bodies; the engine wraps each as an
        // untrusted block). Omitted when none → prompt identical to before.
        ...(projectBodies.length > 0 ? { specs: projectBodies } : {}),
        // PR author's description/body — untrusted; assemblePrompt wraps +
        // truncates it. Omitted when the PR has no body.
        ...(pull.body ? { prDescription: pull.body } : {}),
        // Derived PR intent; omitted when it could not be computed.
        ...(intent ? { intent: intent.promptIntent } : {}),
        task,
        sessionId: `${repo.owner}/${repo.name}#${pull.number}:${agent.name}`,
        onEvent: (e) => runLog.event(e.kind, e.msg, e.data),
        ...(log.verbose
          ? { countTokens: (text: string) => this.container.tokenizer.count(text) }
          : {}),
        onPrompt: (call) =>
          log.call(call.sections, {
            chunk: call.chunk,
            chunks: call.chunks,
            details: {
              files: call.chunks > 1 ? [call.label] : diff.files.map((f) => f.path),
              skills: skillNames,
            },
            previews: [
              { label: 'system_prompt', text: agent.systemPrompt },
              ...skillBlocks.map((text) => ({ label: 'skill' as const, text })),
            ],
          }),
        checkCancelled: () => {
          if (this.isCancelled(runId)) throw new RunCancelledError();
        },
      });
      // Cancelled while the last call was in flight: do not persist a review.
      if (this.isCancelled(runId)) throw new RunCancelledError();
      const { tokensIn, tokensOut, costUsd, grounding } = outcome;

      const keptFindings = outcome.review.findings;

      // ---- Persist review + findings ----------------------------------------
      const review = await this.repo.insertReview({
        workspaceId,
        prId: pull.id,
        agentId: agent.id,
        runId,
        kind: 'review',
        verdict: outcome.review.verdict,
        summary: outcome.review.summary,
        score: outcome.review.score,
        model: agent.model,
      });
      const findingRows = await this.repo.insertFindings(review.id, keptFindings);
      runLog.result(`Persisted review ${review.id} with ${findingRows.length} finding(s)`);

      // Mark the commit this review ran against so the PR list can tell
      // reviewed / needs-review (head moved) / stale apart.
      await this.repo.markReviewed(pull.id, pull.headSha);

      const durationMs = Date.now() - start;

      // Deterministic blocker count (severity ≥ the agent's gate) — the signal
      // the timeline colors on, NOT the model's self-reported verdict.
      const blockers = countBlockers(keptFindings, agent.ciFailOn);

      // ---- Observability: ONE run_traces document, then the end state ---------
      const trace: RunTrace = {
        config: {
          agent: agent.name,
          version: String(agent.version),
          provider: agent.provider,
          model: agent.model,
          pr: pull.number,
          source: 'local',
        },
        stats: {
          duration_ms: durationMs,
          tokens_in: tokensIn,
          tokens_out: tokensOut,
          cost_usd: costUsd,
          findings: findingRows.length,
          grounding,
        },
        prompt_assembly: withPromptTokens(outcome.assembly, this.container.tokenizer),
        tool_calls: [
          ...(intent
            ? [
                {
                  tool: 'derive_intent',
                  args: `confidence=${intent.record.confidence}`,
                  meta: intent.cached ? 'cached' : 'fresh',
                  ms: intent.durationMs,
                },
              ]
            : []),
          ...outcome.chunks.map((c) => ({
            tool: 'review_file',
            args: c.label,
            meta: outcome.mode,
            ms: Math.round(durationMs / Math.max(outcome.chunks.length, 1)),
          })),
        ],
        raw_output: outcome.raw,
        memory_pulled: [],
        specs_read: specsRead(intent?.specsRead ?? [], projectContext),
        ...(projectContext ? { project_context: projectContext } : {}),
        grounding_gate: { reached: true, decisions: buildGateDecisions(keptFindings, outcome.dropped) },
        // Persisted log = the run's FULL event buffer (incl. shared pre-work:
        // diff load + intent), not just events recorded inside this method.
        log: runLog.logFor(runId),
      };
      runLog.info('Run complete; trace persisted');
      // Trace BEFORE the end state (REQ-100); the guarded update never
      // overwrites a run that was cancelled meanwhile.
      await this.repo.saveRunTrace(runId, trace);
      await this.repo.completeAgentRun(runId, {
        status: 'done',
        durationMs,
        tokensIn,
        tokensOut,
        costUsd,
        findingsCount: findingRows.length,
        grounding,
        score: outcome.review.score,
        blockers,
        error: null,
      });
      this.container.runBus.complete(runId);

      return { review, findings: findingRows, grounding, raw: outcome.review };
    } catch (err) {
      // Failure/cancel: persist status + the error text + the log-so-far so the
      // run (and WHY it failed) is visible on the UI after a reload.
      const cancelled = err instanceof RunCancelledError;
      const status = cancelled ? 'cancelled' : 'failed';
      const msg = cancelled ? 'Cancelled by user' : (err as Error).message;
      runLog.error(cancelled ? 'Run cancelled by user' : `Run failed: ${msg}`);
      await this.repo
        .saveRunTrace(
          runId,
          this.traceFromBuffer(runId, pull, agent, '0/0 passed', Date.now() - start, projectContext),
        )
        .catch(() => undefined);
      await this.repo
        .completeAgentRun(runId, {
          status,
          durationMs: Date.now() - start,
          tokensIn: 0,
          tokensOut: 0,
          findingsCount: 0,
          grounding: '0/0 passed',
          error: msg,
        })
        .catch(() => undefined);
      this.container.runBus.complete(runId);
      throw err;
    } finally {
      // Also after a failed or cancelled run: the prompt was already sent.
      promptLog?.flush();
    }
  }

  /**
   * True once the run was cancelled. `RunBus.complete()` (called by cancelRun
   * right after `cancel()`) clears the cancel flag, so a completed bus entry
   * also counts as cancelled while the run is still executing.
   */
  private isCancelled(runId: string): boolean {
    return this.container.runBus.isCancelled(runId) || this.container.runBus.isComplete(runId);
  }

  /**
   * PR intent for this review. Best-effort: any failure is logged as `info` (an
   * `error` event would toast in the UI) and the review continues without it.
   */
  private async deriveIntent(
    workspaceId: string,
    prId: string,
    runLog: RunLogger,
    correlationId: string,
    logger: Logger | undefined,
  ): Promise<IntentOutcome | undefined> {
    try {
      return await this.container.prIntent.ensure(workspaceId, prId, {
        onLog: (kind, msg) => runLog.event(kind, msg),
        correlationId,
        ...(logger ? { logger } : {}),
      });
    } catch (err) {
      runLog.info(`intent: skipped — ${(err as Error).message}; reviewing without intent`);
      return undefined;
    }
  }

  /**
   * Build a compact "Callers of changed symbols" digest for the prompt.
   *
   * Returns `undefined` when nothing should be added (flag off, no callers
   * found, or repo-intel errors) — `reviewPullRequest` omits the section in
   * that case (acceptance #10: flag off → identical prompt).
   *
   * Compact format: one bullet per caller, grouped by file. Trimmed (limit 10
   * rows per `getCallerSignatures` call) so the section stays under ~600
   * tokens even on heavy PRs.
   */
  private async buildCallersDigest(
    repoId: string,
    diff: UnifiedDiff,
    runLog: RunLogger,
  ): Promise<string | undefined> {
    const changedFiles = diff.files.map((f) => f.path);
    if (changedFiles.length === 0) return undefined;
    let rows;
    try {
      rows = await this.container.repoIntel.getCallerSignatures(repoId, changedFiles, 10);
    } catch (err) {
      // Never let an enrichment break the run — surface only as a Live Log info.
      runLog.info(`callers digest: repoIntel failed — ${(err as Error).message}`);
      return undefined;
    }
    if (rows.length === 0) return undefined;

    const byFile = new Map<string, string[]>();
    for (const r of rows) {
      const lines = byFile.get(r.file) ?? [];
      lines.push(`- \`${r.symbol}\` — ${r.signature}`);
      byFile.set(r.file, lines);
    }
    const out: string[] = [];
    for (const [file, lines] of byFile) {
      out.push(`### ${file}`);
      out.push(...lines);
    }
    runLog.info(`callers digest: ${rows.length} caller signature(s) attached`);
    return out.join('\n');
  }

  /**
   * T3 — fetch the cached repo skeleton for the prompt's `## Repo skeleton`
   * slot. Returns `undefined` when repo-intel is off / the repo isn't indexed
   * (the facade degrades), so the prompt stays identical to the pre-T3 shape.
   */
  private async buildRepoMapDigest(
    repoId: string,
    runLog: RunLogger,
  ): Promise<string | undefined> {
    try {
      const map = await this.container.repoIntel.getRepoMap(repoId);
      if (map.degraded || map.text.trim().length === 0) return undefined;
      runLog.info(`repo map: ${map.tokens} token(s) attached (cached=${map.cached})`);
      return map.text;
    } catch (err) {
      runLog.info(`repo map: repoIntel failed — ${(err as Error).message}`);
      return undefined;
    }
  }

  /**
   * T3 — a one-line "N of M changed files are in the top 5% most-depended-on"
   * note appended to the task framing, so the model prioritises hot core files.
   * Empty string when repo-intel is off / no changed file is hot.
   */
  private async buildRankNote(
    repoId: string,
    diff: UnifiedDiff,
    runLog: RunLogger,
  ): Promise<string> {
    const changedFiles = diff.files.map((f) => f.path);
    if (changedFiles.length === 0) return '';
    try {
      const ranks = await this.container.repoIntel.getFileRank(repoId, changedFiles);
      if (ranks.length === 0) return '';
      const hot = ranks.filter((r) => r.percentile >= 95);
      if (hot.length === 0) return '';
      runLog.info(`file rank: ${hot.length}/${changedFiles.length} changed file(s) in top 5%`);
      return `\n\n${hot.length} of ${changedFiles.length} changed file(s) are in the top 5% most-depended-on (high blast risk) — prioritise their correctness.`;
    } catch {
      return '';
    }
  }

  /**
   * A minimal RunTrace whose `log` is the run's full SSE buffer — persisted on
   * failure/cancel (and pre-work failures) so the events (and WHY it failed)
   * survive a reload, not just the in-memory stream.
   */
  private traceFromBuffer(
    runId: string,
    pull: PullRow,
    agent: AgentRow,
    grounding: string,
    durationMs = 0,
    projectContext?: ProjectContextTrace,
  ): RunTrace {
    return {
      config: {
        agent: agent.name,
        version: String(agent.version),
        provider: agent.provider,
        model: agent.model,
        pr: pull.number,
        source: 'local',
      },
      stats: { duration_ms: durationMs, tokens_in: 0, tokens_out: 0, cost_usd: null, findings: 0, grounding },
      prompt_assembly: { system: agent.systemPrompt, skills: null, memory: null, specs: null, user: '' },
      tool_calls: [],
      raw_output: '',
      memory_pulled: [],
      specs_read: [],
      ...(projectContext ? { project_context: projectContext } : {}),
      grounding_gate: { reached: false, decisions: [] },
      log: this.container.runBus.buffer(runId).map((e) => ({ t: e.t, kind: e.kind, msg: e.msg })),
    };
  }
}
