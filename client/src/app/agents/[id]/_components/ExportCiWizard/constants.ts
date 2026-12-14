import type { CiPostAs, CiTrigger } from "@devdigest/shared";

export const WORKFLOW_PATH = ".github/workflows/devdigest-review.yml";
export const RUNNER_PATH = ".devdigest/runner/index.js";

/** Characters of the runner bundle rendered in Preview (the full file is still installed). */
export const RUNNER_PREVIEW_CHARS = 2000;

export const DOCS_URL =
  "https://docs.github.com/en/actions/security-for-github-actions/security-guides/using-secrets-in-github-actions";
export const STATUS_CHECKS_URL =
  "https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches#require-status-checks-before-merging";

export const SECRET_NAME = "OPENROUTER_API_KEY";
export const STATUS_CHECK_NAME = "DevDigest Review / review";

/** Wizard steps; labels resolve under `ci.exportWizard.steps`. */
export const STEP_KEYS = ["target", "preview", "configure", "install"] as const;

/** Export targets. Only GitHub Actions is implemented. */
export const TARGETS = [
  { key: "gha", enabled: true, recommended: true },
  { key: "circle", enabled: false, recommended: false },
  { key: "jenkins", enabled: false, recommended: false },
  { key: "cli", enabled: false, recommended: false },
] as const;

export const TRIGGERS: readonly CiTrigger[] = ["opened", "synchronize", "reopened"];
export const DEFAULT_TRIGGERS: readonly CiTrigger[] = ["opened", "synchronize"];

export const POST_AS: readonly { value: CiPostAs; recommended: boolean }[] = [
  { value: "github_review", recommended: true },
  { value: "pr_comment", recommended: false },
  { value: "none", recommended: false },
];
