/* hooks/keys.ts — the single source of TanStack Query keys.
   Every useQuery / invalidateQueries / removeQueries / setQueryData goes through these
   factories, so a key is spelled once and invalidation can't silently miss
   (frontend-architecture §11). The arrays are the exact keys used before the
   factories existed — changing one changes cache identity. */

/** Hooks pass ids straight through (possibly not loaded yet), so keys accept them as-is. */
type Id = string | number | null | undefined;

export const queryKeys = {
  settings: () => ["settings"] as const,
  secretsStatus: () => ["secrets-status"] as const,
  /** Prefix: invalidates every provider's model list. */
  providerModelsAll: () => ["provider-models"] as const,
  providerModels: (provider: Id) => ["provider-models", provider] as const,

  repos: () => ["repos"] as const,
  pulls: (repoId: Id) => ["pulls", repoId] as const,
  pull: (prId: Id) => ["pull", prId] as const,
  onboarding: (repoId: Id) => ["onboarding", repoId] as const,
  context: (repoId: Id) => ["context", repoId] as const,
  contextDoc: (repoId: Id, path: Id) => ["context-doc", repoId, path] as const,
  /** Prefix: every "Used by" count (any repo, any path). */
  contextUsageAll: () => ["context-usage"] as const,
  contextUsage: (repoId: Id, path: Id) => ["context-usage", repoId, path] as const,
  repoIntelState: (repoId: Id) => ["repo-intel-state", repoId] as const,
  /** Prefix of every blast-radius query of a repo (for invalidation). */
  blastByRepo: (repoId: Id) => ["blast-radius", repoId] as const,
  blast: (repoId: Id, number: Id) => [...(["blast-radius", repoId] as const), String(number)] as const,

  agents: () => ["agents"] as const,
  agent: (agentId: Id) => ["agent", agentId] as const,
  agentSkills: (agentId: Id) => ["agent-skills", agentId] as const,
  /** Prefix: every agent's attached project context (a skill change affects all). */
  agentContextAll: () => ["agent-context"] as const,
  agentContext: (agentId: Id, repoId: Id) => ["agent-context", agentId, repoId] as const,

  skills: () => ["skills"] as const,
  skill: (skillId: Id) => ["skill", skillId] as const,
  /** Prefix: every skill's attached project context. */
  skillContextAll: () => ["skill-context"] as const,
  skillContext: (skillId: Id, repoId: Id) => ["skill-context", skillId, repoId] as const,
  skillUsage: (skillId: Id) => ["skill-usage", skillId] as const,
  skillStats: (skillId: Id) => ["skill-stats", skillId] as const,
  skillVersions: (skillId: Id) => ["skill-versions", skillId] as const,
  agentSuggestions: (skillId: Id) => ["agent-suggestions", skillId] as const,
  /** Injection scan of a draft body (POST /skills/scan, keyed by the text itself). */
  skillScan: (body: string) => ["skill-scan", body] as const,

  /** Prefix: every repo's conventions page (its "in skill" badges name skills). */
  conventionsAll: () => ["conventions"] as const,
  conventions: (repoId: Id) => ["conventions", repoId] as const,
  /** Draft preview of a skill from the given convention ids (order-insensitive). */
  conventionSkillDraft: (repoId: Id, ids: readonly string[]) =>
    ["convention-skill-draft", repoId, [...ids].sort().join(",")] as const,
  /** Conflicts left by the last merge into a skill — client cache only, never fetched. */
  mergeConflicts: (skillId: Id) => ["merge-conflicts", skillId] as const,

  prActiveRuns: (prId: Id) => ["pr-active-runs", prId] as const,
  prRuns: (prId: Id) => ["pr-runs", prId] as const,
  reviews: (prId: Id) => ["reviews", prId] as const,
  prIntent: (prId: Id) => ["pr-intent", prId] as const,
  prBrief: (prId: Id) => ["pr-brief", prId] as const,
  /** Smart Diff of a PR; `headSha` only drives refetch when the revision changes. */
  smartDiff: (prId: Id, headSha?: Id) => ["smart-diff", prId, headSha ?? null] as const,
  prComments: (prId: Id) => ["pr-comments", prId] as const,
  runTrace: (runId: Id) => ["run-trace", runId] as const,
};
