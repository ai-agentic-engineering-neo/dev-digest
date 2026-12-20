/** Version of the generated workflow/bundle; bump it when the generator output changes. */
export const GENERATOR_VERSION = 1;

export const CI_BRANCH = 'devdigest/ci';
export const CI_PR_TITLE = 'Add DevDigest CI review';

export const AGENTS_DIR = '.devdigest/agents';
export const SKILLS_DIR = '.devdigest/skills';
export const MEMORY_PATH = '.devdigest/memory.jsonl';
export const RUNNER_PATH = '.devdigest/runner/index.js';
export const WORKFLOW_FILE = 'devdigest-review.yml';
export const WORKFLOW_PATH = `.github/workflows/${WORKFLOW_FILE}`;

export const ARTIFACT_NAME = 'devdigest-result';
export const ARTIFACT_FILE = 'devdigest-result.json';
/** Largest result artifact accepted by ingest. */
export const ARTIFACT_MAX_BYTES = 64 * 1024;
/** Largest artifact zip downloaded at all (the JSON inside is capped by ARTIFACT_MAX_BYTES). */
export const ARTIFACT_ZIP_MAX_BYTES = 1024 * 1024;
/** Largest workflow file read when checking the installation state. */
export const WORKFLOW_READ_MAX_BYTES = 64 * 1024;

/** Text is scanned for credentials only up to this many characters per file. */
export const SECRET_SCAN_MAX_CHARS = 1024 * 1024;

export const SLUG_MAX_LENGTH = 48;

/** An automatic refresh skips an installation checked more recently than this. */
export const REFRESH_DEBOUNCE_MS = 30_000;
/** Runs ingested per installation per refresh. */
export const RUNS_PER_INSTALLATION = 50;
/** Rows returned by the runs list. */
export const RUNS_LIST_LIMIT = 200;

export const CI_COMMIT_MESSAGE = 'Add DevDigest CI review';
export const CI_PR_BODY =
  'Adds the DevDigest review workflow, the agent definition and the review runner under `.devdigest/`.\n\n' +
  'Merge to start reviewing pull requests in CI. Needs the `OPENROUTER_API_KEY` repository secret.';
