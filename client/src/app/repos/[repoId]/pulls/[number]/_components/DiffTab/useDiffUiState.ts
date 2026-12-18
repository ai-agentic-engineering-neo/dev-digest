"use client";

import React from "react";
import type { SmartDiffRole } from "@devdigest/shared";
import type { DiffOrder } from "./_components/OrderToggle";
import { DEFAULT_OPEN_ROLES } from "./constants";

interface UiState {
  order: DiffOrder;
  findingsVisible: boolean;
  openGroups: ReadonlySet<SmartDiffRole>;
  fileOpen: Readonly<Record<string, boolean>>;
  closedIds: ReadonlySet<string>;
}

type Action =
  | { type: "order"; order: DiffOrder }
  | { type: "findingsVisible"; visible: boolean }
  | { type: "toggleGroup"; role: SmartDiffRole }
  | { type: "openGroup"; role: SmartDiffRole }
  | { type: "fileOpen"; paths: string[]; open: boolean }
  | { type: "closeFinding"; id: string };

const INITIAL: UiState = {
  order: "original",
  findingsVisible: false, // inline findings are opt-in: the user presses "Show findings"
  openGroups: new Set(DEFAULT_OPEN_ROLES),
  fileOpen: {},
  closedIds: new Set(),
};

function reducer(state: UiState, a: Action): UiState {
  switch (a.type) {
    case "order":
      return { ...state, order: a.order };
    case "findingsVisible":
      return { ...state, findingsVisible: a.visible };
    case "toggleGroup": {
      const next = new Set(state.openGroups);
      if (!next.delete(a.role)) next.add(a.role);
      return { ...state, openGroups: next };
    }
    case "openGroup":
      return state.openGroups.has(a.role) ? state : { ...state, openGroups: new Set(state.openGroups).add(a.role) };
    case "fileOpen":
      return { ...state, fileOpen: { ...state.fileOpen, ...Object.fromEntries(a.paths.map((p) => [p, a.open])) } };
    case "closeFinding":
      return { ...state, closedIds: new Set(state.closedIds).add(a.id) };
  }
}

/** Local UI state of the Files tab (AD9) — nothing is persisted. */
export function useDiffUiState() {
  const [state, dispatch] = React.useReducer(reducer, INITIAL);
  return {
    ...state,
    setOrder: (order: DiffOrder) => dispatch({ type: "order", order }),
    setFindingsVisible: (visible: boolean) => dispatch({ type: "findingsVisible", visible }),
    toggleGroup: (role: SmartDiffRole) => dispatch({ type: "toggleGroup", role }),
    openGroup: (role: SmartDiffRole) => dispatch({ type: "openGroup", role }),
    setFilesOpen: (paths: string[], open: boolean) => dispatch({ type: "fileOpen", paths, open }),
    closeFinding: (id: string) => dispatch({ type: "closeFinding", id }),
  };
}

export type DiffUiState = ReturnType<typeof useDiffUiState>;
