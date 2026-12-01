/* Unsaved skill edits, kept outside the component tree. A draft survives switching tabs, switching
   skills and any in-app navigation, and is keyed by skill so it never shows up in another one.
   Only edited fields are stored; the form is `saved skill + draft`. Closing or reloading the page
   with drafts asks the browser to confirm. */
"use client";

import React from "react";
import type { Skill } from "@devdigest/shared";

export type SkillFields = Pick<Skill, "name" | "description" | "type" | "body" | "enabled">;
export type SkillDraft = Partial<SkillFields> & { note?: string };

/** Draft key of the not-yet-created skill. */
export const NEW_SKILL_DRAFT = "new";

const NO_DRAFT: SkillDraft = Object.freeze({});
const drafts = new Map<string, SkillDraft>();
const listeners = new Set<() => void>();

function warnBeforeUnload(e: BeforeUnloadEvent) {
  e.preventDefault();
  e.returnValue = "";
}

function publish() {
  if (typeof window !== "undefined") {
    // Adding the same listener twice is a no-op.
    if (drafts.size > 0) window.addEventListener("beforeunload", warnBeforeUnload);
    else window.removeEventListener("beforeunload", warnBeforeUnload);
  }
  listeners.forEach((l) => l());
}

/** Store a draft, or drop it when it holds no field change (a note alone is not a change). */
function put(key: string, draft: SkillDraft) {
  if (Object.keys(draft).some((k) => k !== "note")) drafts.set(key, draft);
  else drafts.delete(key);
  publish();
}

/** Merge an edit into a draft; a field set back to its saved value is no longer part of it. */
export function editDraft(key: string, saved: SkillFields, edit: SkillDraft) {
  const next: SkillDraft = { ...drafts.get(key), ...edit };
  for (const field of Object.keys(saved) as (keyof SkillFields)[]) {
    if (next[field] === saved[field]) delete next[field];
  }
  put(key, next);
}

export function discardDraft(key: string) {
  if (drafts.delete(key)) publish();
}

/** After a save: drop what was submitted, keep anything typed while the request was running. */
export function commitDraft(key: string, submitted: SkillDraft) {
  const next: SkillDraft = { ...drafts.get(key) };
  for (const field of Object.keys(submitted) as (keyof SkillDraft)[]) {
    if (next[field] === submitted[field]) delete next[field];
  }
  put(key, next);
}

/** Test isolation. */
export function clearDrafts() {
  drafts.clear();
  publish();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSkillDraft(key: string): SkillDraft {
  return React.useSyncExternalStore(
    subscribe,
    () => drafts.get(key) ?? NO_DRAFT,
    () => NO_DRAFT,
  );
}
