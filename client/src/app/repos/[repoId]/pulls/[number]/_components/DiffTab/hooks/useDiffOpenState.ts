/* Which groups and file cards of the tab are open. Only the user's choices are stored;
   everything else is derived on each render, so findings that arrive later count too. */
import React from "react";
import type { FindingRecord, PrFile, SmartDiff, SmartDiffRole } from "@devdigest/shared";
import { opensByDefault } from "@/components/diff-viewer";
import { groupOpensByDefault, roleOfPath } from "../helpers";

export function useDiffOpenState(findings: FindingRecord[], smartDiff: SmartDiff | undefined) {
  // Held by the tab, so that opened and collapsed groups survive an order switch.
  const [openRoles, setOpenRoles] = React.useState<Partial<Record<SmartDiffRole, boolean>>>({});
  // Likewise for file cards, by path. A file that is not listed is in its default state.
  const [openFiles, setOpenFiles] = React.useState<ReadonlyMap<string, boolean>>(() => new Map());

  const isFileOpen = (file: PrFile) => openFiles.get(file.path) ?? opensByDefault(file, findings);
  const isGroupOpen = (role: SmartDiffRole, files: PrFile[]) =>
    openRoles[role] ?? groupOpensByDefault(role, files, findings);

  const setFilesOpen = (changed: PrFile[], open: boolean) =>
    setOpenFiles((current) => {
      const next = new Map(current);
      for (const file of changed) next.set(file.path, open);
      return next;
    });
  const setGroupOpen = (role: SmartDiffRole, open: boolean) =>
    setOpenRoles((current) => ({ ...current, [role]: open }));

  /** Keeps a file and its group open from now on, unless the user has already toggled them. */
  const pin = (path: string) => {
    setOpenFiles((current) => (current.has(path) ? current : new Map(current).set(path, true)));
    const role = roleOfPath(smartDiff, path);
    if (role) setOpenRoles((current) => ({ ...current, [role]: current[role] ?? true }));
  };

  return { isFileOpen, isGroupOpen, setFilesOpen, setGroupOpen, pin };
}
