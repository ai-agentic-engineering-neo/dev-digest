import React from "react";

/** What a finding card in the diff needs from DiffTab besides the finding. */
export interface DiffFindingContextValue {
  prId: string | null;
  repoFullName?: string | null;
  headSha?: string | null;
}

export const DiffFindingContext = React.createContext<DiffFindingContextValue>({ prId: null });
