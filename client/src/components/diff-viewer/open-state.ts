/* Which file cards are open: the default rule and the API shape a caller uses
   to hold that state itself. */
import type { PrFile } from "@/lib/types";
import { AUTO_EXPAND_MAX_LINES } from "./constants";

export interface DiffOpenApi {
  isOpen: (file: PrFile) => boolean;
  /** A click on the file's header row. */
  onToggle: (file: PrFile) => void;
}

/** Whether a file card is open before anyone has toggled it. */
export function opensByDefault(file: PrFile): boolean {
  return (file.additions ?? 0) + (file.deletions ?? 0) <= AUTO_EXPAND_MAX_LINES;
}
