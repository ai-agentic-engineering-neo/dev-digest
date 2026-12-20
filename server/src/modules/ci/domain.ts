import { AgentManifest, CiResultArtifact } from '@devdigest/shared';
import type {
  Agent,
  AgentManifestInput,
  CiFile,
  CiInstallationState,
  CiRunReason,
  Verdict,
} from '@devdigest/shared';
import {
  ARTIFACT_MAX_BYTES,
  GENERATOR_VERSION,
  REFRESH_DEBOUNCE_MS,
  RUNNER_PATH,
  SECRET_SCAN_MAX_CHARS,
  SLUG_MAX_LENGTH,
} from './constants.js';

// ---------------------------------------------------------------- slugs

/** Lowercase, runs of non-alphanumerics become one dash, trimmed and capped. */
export function toSlug(name: string, fallback: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/g, '');
  return slug || fallback;
}

/** Unique slug per item in order: `x`, `x-2`, `x-3`; the id prefix stands in for an empty name. */
export function assignSlugs(items: { id: string; name: string }[], prefix: string): Map<string, string> {
  const used = new Set<string>();
  const out = new Map<string, string>();
  for (const it of items) {
    const base = toSlug(it.name, `${prefix}-${it.id.slice(0, 8)}`);
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    out.set(it.id, slug);
  }
  return out;
}

// ---------------------------------------------------------------- manifest

export function buildManifest(agent: Agent, skillSlugs: string[]): AgentManifestInput {
  return AgentManifest.parse({
    name: agent.name,
    provider: agent.provider,
    model: agent.model,
    system_prompt: agent.system_prompt,
    skills: skillSlugs,
    strategy: agent.strategy,
    ci_fail_on: agent.ci_fail_on,
  });
}

export function versionComment(): string {
  return `# devdigest-workflow: v${GENERATOR_VERSION}`;
}

// ---------------------------------------------------------------- secrets

// Bounded quantifiers only: no unbounded `+` after a prefix.
const SECRET_PATTERNS: RegExp[] = [
  /sk-[A-Za-z0-9_-]{20,200}/,
  /gh[pousr]_[A-Za-z0-9]{36,255}/,
  /github_pat_[A-Za-z0-9_]{22,255}/,
  /AKIA[0-9A-Z]{16}/,
  /AIza[0-9A-Za-z_-]{35}/,
  /-----BEGIN [A-Z ]{0,40}PRIVATE KEY-----/,
];

export function containsSecret(text: string): boolean {
  const capped = text.length > SECRET_SCAN_MAX_CHARS ? text.slice(0, SECRET_SCAN_MAX_CHARS) : text;
  return SECRET_PATTERNS.some((re) => re.test(capped));
}

/** The first file whose text looks like a credential, by path only; the runner is skipped. */
export function findSecret(files: CiFile[]): { path: string } | null {
  for (const f of files) {
    if (f.path === RUNNER_PATH) continue;
    if (containsSecret(f.contents)) return { path: f.path };
  }
  return null;
}

// ---------------------------------------------------------------- edits

/** Replace the contents of editable known paths; the runner and unknown paths are ignored. */
export function applyEdits(files: CiFile[], edits: { path: string; contents: string }[]): CiFile[] {
  const byPath = new Map(edits.map((e) => [e.path, e.contents]));
  return files.map((f) => {
    if (f.path === RUNNER_PATH || f.editable === false) return f;
    const edited = byPath.get(f.path);
    return edited === undefined ? f : { ...f, contents: edited };
  });
}

// ---------------------------------------------------------------- state

export function installationState(v: { workflowOnDefault: boolean; prOpen: boolean }): CiInstallationState {
  if (v.workflowOnDefault) return 'active';
  return v.prOpen ? 'pr_open' : 'pr_closed';
}

export function isOutdated(
  stored: { generator_version: number | null; config_hash: string | null },
  current: { hash: string; version: number },
): boolean {
  return (
    stored.config_hash === null ||
    stored.config_hash !== current.hash ||
    stored.generator_version !== current.version
  );
}

export function shouldSkipRefresh(lastCheckedAt: Date | null, now: Date, manual: boolean): boolean {
  if (manual || lastCheckedAt === null) return false;
  return now.getTime() - lastCheckedAt.getTime() < REFRESH_DEBOUNCE_MS;
}

// ---------------------------------------------------------------- ingest

/** One completed GitHub Actions run, as the ingest needs it. */
export interface WorkflowRunMeta {
  id: number;
  conclusion: string | null;
  html_url: string;
  head_sha: string;
  /** null for a fork run (GitHub leaves `pull_requests` empty). */
  pr_number: number | null;
  /** `head_repository.full_name`; differs from the installation repo for a fork run. */
  head_repo: string | null;
  /** The triggering event (`pull_request` for the generated workflow). */
  event: string | null;
  run_started_at: string | null;
  created_at: string;
}

export type IngestDecision =
  | { kind: 'ignore' }
  | { kind: 'failed'; reason: CiRunReason }
  | { kind: 'ok'; artifact: CiResultArtifact; status: 'succeeded' | 'no_findings' };

export function ingestDecision(v: {
  conclusion: string | null;
  artifactText: string | null;
  artifactTooLarge: boolean;
}): IngestDecision {
  if (v.conclusion === 'skipped') return { kind: 'ignore' };
  if (v.artifactTooLarge) return { kind: 'failed', reason: 'invalid_artifact' };
  if (v.artifactText === null) {
    return v.conclusion === 'success' ? { kind: 'ignore' } : { kind: 'failed', reason: 'no_artifact' };
  }
  const invalid: IngestDecision = { kind: 'failed', reason: 'invalid_artifact' };
  if (Buffer.byteLength(v.artifactText, 'utf8') > ARTIFACT_MAX_BYTES) return invalid;
  if (containsSecret(v.artifactText)) return invalid;
  let json: unknown;
  try {
    json = JSON.parse(v.artifactText);
  } catch {
    return invalid;
  }
  const parsed = CiResultArtifact.safeParse(json);
  if (!parsed.success) return invalid;
  return {
    kind: 'ok',
    artifact: parsed.data,
    status: parsed.data.findings_count === 0 ? 'no_findings' : 'succeeded',
  };
}

/** Values stored in `ci_runs`; identity fields come from the run, never the artifact. */
export interface CiRunFields {
  github_run_id: number;
  pr_number: number | null;
  head_sha: string;
  github_url: string;
  ran_at: Date;
  status: 'succeeded' | 'no_findings' | 'failed';
  reason: CiRunReason | null;
  verdict: Verdict | null;
  findings_count: number | null;
  critical: number | null;
  warning: number | null;
  suggestion: number | null;
  cost_usd: number | null;
  duration_ms: number | null;
}

export function ciRunFields(
  run: WorkflowRunMeta,
  decision: Exclude<IngestDecision, { kind: 'ignore' }>,
): CiRunFields {
  const base = {
    github_run_id: run.id,
    pr_number: run.pr_number,
    head_sha: run.head_sha,
    github_url: run.html_url,
    ran_at: new Date(run.run_started_at ?? run.created_at),
  };
  if (decision.kind === 'failed') {
    return {
      ...base,
      status: 'failed',
      reason: decision.reason,
      verdict: null,
      findings_count: null,
      critical: null,
      warning: null,
      suggestion: null,
      cost_usd: null,
      duration_ms: null,
    };
  }
  const a = decision.artifact;
  return {
    ...base,
    status: decision.status,
    reason: null,
    verdict: a.verdict,
    findings_count: a.findings_count,
    critical: a.critical ?? null,
    warning: a.warning ?? null,
    suggestion: a.suggestion ?? null,
    cost_usd: a.cost_usd,
    duration_ms: a.duration_ms ?? null,
  };
}
