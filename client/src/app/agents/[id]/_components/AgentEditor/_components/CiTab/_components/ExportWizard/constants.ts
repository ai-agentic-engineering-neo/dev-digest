import type { CiPostAs, CiTarget, CiTrigger } from "@devdigest/shared";

/** Wizard steps, in order; labels are `ci.exportWizard.steps.<key>`. */
export const STEP_KEYS = ["target", "preview", "configure", "install"] as const;
export const STEP_TARGET = 0;
export const STEP_PREVIEW = 1;
export const STEP_CONFIGURE = 2;
export const STEP_INSTALL = 3;

/** Targets of the Target step; only GitHub Actions is available. */
export const TARGETS: readonly { value: CiTarget; available: boolean }[] = [
  { value: "gha", available: true },
  { value: "circle", available: false },
  { value: "jenkins", available: false },
  { value: "cli", available: false },
];
export const DEFAULT_TARGET: CiTarget = "gha";

/** Triggers in display order, and the ones on by default. */
export const TRIGGERS: readonly CiTrigger[] = ["opened", "synchronize", "reopened"];
export const DEFAULT_TRIGGERS: readonly CiTrigger[] = ["opened", "synchronize"];

/** "Post results as" options; `recommended` marks the default. */
export const POST_AS_OPTIONS: readonly { value: CiPostAs; recommended: boolean }[] = [
  { value: "github_review", recommended: true },
  { value: "pr_comment", recommended: false },
  { value: "none", recommended: false },
];
export const DEFAULT_POST_AS: CiPostAs = "github_review";

/** The branch the PR is opened from. */
export const CI_BRANCH = "devdigest/ci";

/** Setup docs (one constant, AC-25) and the downloaded file name. */
export const SETUP_DOCS_URL = "https://github.com/DanZhul/dev-digest/blob/main/docs/ci-export.md";
export const ZIP_FILENAME = "devdigest-ci.zip";

/** Server error codes the wizard handles itself. */
export const ERROR_OTHER_AGENT = "repo_has_other_agent";
export const ERROR_SECRET = "secret_in_bundle";
