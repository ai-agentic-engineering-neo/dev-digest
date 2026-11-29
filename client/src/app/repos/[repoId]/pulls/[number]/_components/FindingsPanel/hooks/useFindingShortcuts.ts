"use client";

import React from "react";
import type { FindingActionKind } from "@devdigest/shared";
import { G_NAV_TIMEOUT_MS, hasModifier, isTextInput } from "@/lib/keyboard";
import { KEY_TO_ACTION, PANEL_ATTR } from "../constants";

/** Mounted panels in mount order; the last one owns keys typed outside any panel. */
const mountedPanels: symbol[] = [];

interface FindingShortcuts {
  /** Number of findings currently shown (j/k bounds). */
  count: number;
  /** Move keyboard focus to another card. */
  setFocusIdx: React.Dispatch<React.SetStateAction<number>>;
  /** Run an action on the focused card. */
  onAction: (action: FindingActionKind) => void;
}

/**
 * j/k to move between cards, a/d to accept/dismiss the focused one.
 *
 * Several panels can be open at once (one per run accordion), so exactly one of
 * them reacts: the panel that contains the event target, or, for keys typed
 * outside every panel, the most recently opened one. Modifier combos (Cmd+A,
 * Ctrl+D) and the second key of a global `g` chord (`g a` opens Agents) are left
 * alone.
 *
 * Returns a ref to put on the panel's root element.
 */
export function useFindingShortcuts({ count, setFocusIdx, onAction }: FindingShortcuts) {
  const rootRef = React.useRef<HTMLDivElement>(null);
  // Latest values for the listener, so it is registered once per mount and the
  // panel keeps its place in `mountedPanels` while its findings change.
  const latest = React.useRef({ count, setFocusIdx, onAction });
  React.useLayoutEffect(() => {
    latest.current = { count, setFocusIdx, onAction };
  });

  React.useEffect(() => {
    const id = Symbol("findings-panel");
    mountedPanels.push(id);
    let gPressedAt = 0;

    const handler = (e: KeyboardEvent) => {
      if (hasModifier(e) || isTextInput(e.target)) return;

      if (e.key === "g") {
        gPressedAt = Date.now();
        return;
      }
      if (gPressedAt && Date.now() - gPressedAt < G_NAV_TIMEOUT_MS) {
        gPressedAt = 0; // second key of a navigation chord, not ours
        return;
      }

      const panel = (e.target as Element | null)?.closest?.(`[${PANEL_ATTR}]`) ?? null;
      const owns = panel ? panel === rootRef.current : mountedPanels.at(-1) === id;
      if (!owns) return;

      const { count, setFocusIdx, onAction } = latest.current;
      if (e.key === "j") setFocusIdx((i) => Math.min(i + 1, count - 1));
      else if (e.key === "k") setFocusIdx((i) => Math.max(i - 1, 0));
      else if (KEY_TO_ACTION[e.key]) onAction(KEY_TO_ACTION[e.key]!);
    };

    window.addEventListener("keydown", handler);
    return () => {
      window.removeEventListener("keydown", handler);
      mountedPanels.splice(mountedPanels.indexOf(id), 1);
    };
  }, []);

  return rootRef;
}
