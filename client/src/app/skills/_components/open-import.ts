/* The import dialog has one owner, the skills layout. Its panes open it through this context,
   because a layout cannot pass props to the route pages it renders. */
"use client";

import React from "react";

export const OpenImportContext = React.createContext<(() => void) | null>(null);

export function useOpenImport(): () => void {
  const open = React.useContext(OpenImportContext);
  if (!open) throw new Error("useOpenImport needs the skills layout (OpenImportContext)");
  return open;
}
