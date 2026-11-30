import type { IconName } from "@devdigest/ui";
import type { Verdict } from "@devdigest/shared";

/** Constants shared by the PR detail route (/repos/:repoId/pulls/:number). */

/** CSS variable with the PR header's height, set on its scroll container. */
export const PR_HEADER_HEIGHT_VAR = "--pr-header-height";

/** Per-verdict visual meta. `labelKey` resolves under the `verdict` namespace. */
export const VERDICT_META: Record<
  Verdict,
  { c: string; bg: string; icon: IconName; labelKey: string }
> = {
  request_changes: {
    c: "var(--crit)",
    bg: "var(--crit-bg)",
    icon: "XCircle",
    labelKey: "requestChanges",
  },
  approve: { c: "var(--ok)", bg: "var(--ok-bg)", icon: "CheckCircle", labelKey: "approve" },
  comment: { c: "var(--info)", bg: "var(--info-bg)", icon: "MessageSquare", labelKey: "comment" },
};
