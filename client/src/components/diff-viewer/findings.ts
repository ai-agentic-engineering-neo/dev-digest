/* Findings support for the DiffViewer (Files changed tab): the shape the viewer
   needs to show review findings next to the code they cite. Types only; the
   owner passes every string already translated, so the viewer knows no
   message namespace and no severity ranking. */
import type { ReactNode } from "react";
import type { FindingRecord, Severity } from "@devdigest/shared";

/**
 * What the viewer needs to show findings.
 *
 * `findings` arrive most severe first and only for the files of this diff; the
 * first finding on a line (or in a file) sets the colour. `show` hides the
 * cards and the end-of-file block, never the bars, labels or dots.
 */
export interface DiffFindingsApi {
  findings: FindingRecord[];
  show: boolean;
  renderCard: (finding: FindingRecord) => ReactNode;
  labels: {
    severity: Record<Severity, string>;
    fileDot: string;
    unplacedTitle: (count: number) => string;
  };
}
