/* hooks/query-keys.ts — the one place a React Query key is spelled.
   Every hook and every invalidation builds its key here, so a query and the
   mutation that refreshes it cannot drift apart. */
import type { CiExportInputBody, CiRunsQuery, Provider } from "@devdigest/shared";

type Id = string | null | undefined;

export const queryKeys = {
  settings: () => ["settings"] as const,
  secretsStatus: () => ["secrets-status"] as const,
  repos: () => ["repos"] as const,
  pulls: (repoId: Id) => ["pulls", repoId] as const,
  pull: (prId: string | number | null | undefined) => ["pull", prId] as const,
  contextDocs: (repoId: Id) => ["context-docs", repoId] as const,
  contextFile: (repoId: Id, path: Id) => ["context-file", repoId, path] as const,
  /** Prefix of every agent's attached documents (invalidates them all). */
  agentContextAll: () => ["agent-context"] as const,
  agentContext: (agentId: Id, repoId: Id) => ["agent-context", agentId, repoId] as const,
  skillContext: (skillId: Id, repoId: Id) => ["skill-context", skillId, repoId] as const,
  repoIntelState: (repoId: Id) => ["repo-intel-state", repoId] as const,

  agents: () => ["agents"] as const,
  agent: (id: Id) => ["agent", id] as const,
  /** Prefix of every agent's skill links (invalidates them all). */
  agentSkillsAll: () => ["agent-skills"] as const,
  agentSkills: (agentId: Id) => ["agent-skills", agentId] as const,

  skills: () => ["skills"] as const,
  skill: (id: Id) => ["skill", id] as const,
  skillVersions: (id: Id) => ["skill-versions", id] as const,
  skillVersion: (id: Id, version: number | null | undefined) => ["skill-version", id, version] as const,
  conventions: (repoId: Id) => ["conventions", repoId] as const,
  /** Prefix of every provider's model list (invalidates them all). */
  providerModelsAll: () => ["provider-models"] as const,
  providerModels: (provider: Provider | null | undefined) => ["provider-models", provider] as const,

  prActiveRuns: (prId: Id) => ["pr-active-runs", prId] as const,
  prRuns: (prId: Id) => ["pr-runs", prId] as const,
  prIntent: (prId: Id) => ["pr-intent", prId] as const,
  prBrief: (prId: Id) => ["pr-brief", prId] as const,
  /** Prefix of every PR's blast map (invalidates them all, e.g. after a resync). */
  blastRadiusAll: () => ["blast-radius"] as const,
  blastRadius: (prId: Id) => ["blast-radius", prId] as const,
  priorPrs: (prId: Id) => ["prior-prs", prId] as const,
  smartDiff: (prId: Id, headSha: Id) => ["smart-diff", prId, headSha] as const,
  reviews: (prId: Id) => ["reviews", prId] as const,
  prComments: (prId: Id) => ["pr-comments", prId] as const,
  runTrace: (runId: Id) => ["run-trace", runId] as const,

  /** Prefix of every multi-agent run read (invalidates them all, e.g. after a finding action). */
  multiAgentRunAll: () => ["multi-agent-run"] as const,
  multiAgentRun: (id: Id) => ["multi-agent-run", id] as const,
  multiAgentLatest: (prId: Id) => ["multi-agent-run", "latest", prId] as const,
  /** `ids`: the agent ids, sorted and joined by ",". */
  agentEstimates: (prId: Id, ids: string) => ["agent-estimates", prId, ids] as const,

  /** Prefix of every agent's eval cases (invalidates them all). */
  evalCasesAll: () => ["eval-cases"] as const,
  evalCases: (agentId: Id) => ["eval-cases", agentId] as const,
  evalRuns: (agentId: Id) => ["eval-runs", agentId] as const,
  evalRun: (runId: Id) => ["eval-run", runId] as const,
  /** Prefix of every agent's eval summary, whatever the range. */
  evalSummaryAll: () => ["eval-summary"] as const,
  evalSummary: (agentId: Id, days: number) => ["eval-summary", agentId, days] as const,
  evalDashboard: () => ["eval-dashboard"] as const,

  /** Prefix of every agent's CI installations. */
  ciInstallationsAll: () => ["ci-installations"] as const,
  ciInstallations: (agentId: Id) => ["ci-installations", agentId] as const,
  ciPreview: (agentId: Id, options: CiExportInputBody | null) => ["ci-preview", agentId, options] as const,
  /** Prefix of every CI runs query, whatever the filters. */
  ciRunsAll: () => ["ci-runs"] as const,
  ciRuns: (query: Partial<CiRunsQuery>) => ["ci-runs", query] as const,
};
