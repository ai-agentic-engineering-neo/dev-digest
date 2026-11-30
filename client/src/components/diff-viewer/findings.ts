import type { ReactNode } from "react";
import type { FindingRecord } from "@devdigest/shared";

/** What the viewer needs to show review findings inline (Smart Diff). */
export interface DiffFindingApi {
  /** Every finding of the PR (all reviews, dismissed included). */
  findings: FindingRecord[];
  /** Shared Show/Hide comments toggle: false hides finding cards; dots, stripes, labels stay. */
  show: boolean;
  /** Render slot for one finding card (DiffTab passes the route's FindingCard). */
  renderFinding: (finding: FindingRecord) => ReactNode;
}
