export const CI_BRANCH = 'devdigest/ci';
export const WORKFLOW_FILE = 'devdigest-review.yml';
export const WORKFLOW_PATH = '.github/workflows/devdigest-review.yml';
export const RUNNER_PATH = '.devdigest/runner/index.js';
export const MEMORY_PATH = '.devdigest/memory.jsonl';
export const PR_TITLE = 'Add DevDigest CI review';
export const ARTIFACT_NAME = 'devdigest-result';
export const ARTIFACT_FILE = 'devdigest-result.json';
export const ARTIFACT_MAX_BYTES = 65536;
export const MAX_NEW_RUNS_PER_REPO = 100;
export const RUNS_PAGE_SIZE = 50;

/** Full commit SHAs (never tags); the version rides in a trailing comment. Verified in the wrap-up step. */
export const PINNED_ACTIONS = {
  checkout: { sha: '11bd71901bbe5b1630ceea73d27597364c9af683', version: 'v4.2.2' },
  setupNode: { sha: '49933ea5288caeca8642d1e84afbd3f7d6820020', version: 'v4.4.0' },
  uploadArtifact: { sha: 'ea165f8d65b6e75b540449e92b4886f43607fa02', version: 'v4.6.2' },
} as const;

export const SKILLS_DIR = '.devdigest/skills';
export const AGENTS_DIR = '.devdigest/agents';
