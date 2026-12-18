/* Wordless slot types for the DiffViewer (AD6). The viewer emits no new words:
   every label / card / badge is a ReactNode built by the caller. */
import type React from "react";
import type { Line } from "./helpers";

/** Severity-ish key; mapped to a left stripe colour on the row. */
export type LineTone = "CRITICAL" | "WARNING" | "SUGGESTION" | "INFO";

/** Per-file extras injected into the diff; all optional. */
export interface FileAnnotations {
  /** Stripe key for a rendered line, or undefined for none. */
  lineTone?: (ln: Line) => LineTone | undefined;
  /** Small node right-aligned on the row (e.g. a severity badge). */
  lineBadge?: (ln: Line) => React.ReactNode;
  /** Rendered under the row, after comment threads (e.g. finding cards). */
  afterLine?: (ln: Line) => React.ReactNode;
  /** Wordless: true for the line that is the current deep-link target. */
  lineCurrent?: (ln: Line) => boolean;
  /** Rendered at the end of the file body. */
  bottom?: React.ReactNode;
}
