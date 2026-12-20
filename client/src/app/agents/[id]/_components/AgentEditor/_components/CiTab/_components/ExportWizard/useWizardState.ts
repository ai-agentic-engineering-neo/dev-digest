"use client";

import React from "react";
import type { CiPostAs, CiTrigger } from "@devdigest/shared";
import { DEFAULT_POST_AS, DEFAULT_TRIGGERS, STEP_PREVIEW, STEP_TARGET } from "./constants";
import { applyEdit, optionsKey, toggleTrigger, type EditMap } from "./helpers";

/** The wizard's own state: step, repository choice, options, edits, selected file and prompts. */
export function useWizardState(initialRepo: string) {
  const [step, setStep] = React.useState<number>(STEP_TARGET);
  const [pickedRepo, setPickedRepo] = React.useState<string | null>(null);
  const [postAs, setPostAs] = React.useState<CiPostAs>(DEFAULT_POST_AS);
  const [triggers, setTriggers] = React.useState<CiTrigger[]>([...DEFAULT_TRIGGERS]);
  const [edits, setEdits] = React.useState<EditMap>({});
  const [editedAtKey, setEditedAtKey] = React.useState<string | null>(null);
  const [selectedPath, setSelectedPath] = React.useState<string | null>(null);
  const [secretPath, setSecretPath] = React.useState<string | null>(null);
  const [confirmingClose, setConfirmingClose] = React.useState(false);

  const repo = pickedRepo ?? initialRepo;
  const currentKey = optionsKey(repo, postAs, triggers);

  return {
    step,
    repo,
    postAs,
    triggers,
    edits,
    editedAtKey,
    selectedPath,
    secretPath,
    confirmingClose,
    currentKey,
    goTo: setStep,
    pickRepo: setPickedRepo,
    setPostAs,
    flipTrigger: (t: CiTrigger) => setTriggers((cur) => toggleTrigger(cur, t)),
    select: (path: string) => {
      setSelectedPath(path);
      setSecretPath(null);
    },
    /** Edit `path` (generated text `original`); remembers the options the edit was made under. */
    edit: (path: string, value: string, original: string) => {
      setEdits((cur) => applyEdit(cur, path, value, original));
      setEditedAtKey(currentKey);
    },
    /** Keep the edits under the new options. */
    keepEdits: () => setEditedAtKey(currentKey),
    dropEdits: () => {
      setEdits({});
      setEditedAtKey(null);
    },
    showSecret: (path: string) => {
      setSecretPath(path);
      setSelectedPath(path);
      setStep(STEP_PREVIEW);
    },
    setConfirmingClose,
  };
}
