/** A finding's location for Smart Diff (any review of the PR). */
export interface FindingAnchor {
  file: string;
  start_line: number;
  dismissed: boolean;
}
