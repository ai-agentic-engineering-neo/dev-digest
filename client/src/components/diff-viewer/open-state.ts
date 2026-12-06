/* Which file cards are open: the default rule and the API shape a caller uses
   to hold that state itself. */
import type { FindingRecord } from "@devdigest/shared";
import type { PrFile } from "@/lib/types";
import { AUTO_EXPAND_MAX_LINES } from "./constants";
import { hasOpenFinding } from "./findings";

export interface DiffOpenApi {
  isOpen: (file: PrFile) => boolean;
  /** A click on the file's header row. */
  onToggle: (file: PrFile) => void;
}

/** Whether a file card is open before anyone has toggled it: an open finding or a small change. */
export function opensByDefault(file: PrFile, findings: readonly FindingRecord[] = []): boolean {
  return (
    hasOpenFinding(file.path, findings) ||
    (file.additions ?? 0) + (file.deletions ?? 0) <= AUTO_EXPAND_MAX_LINES
  );
}
