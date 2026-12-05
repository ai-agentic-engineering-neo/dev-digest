/* EvalsTab — per-skill eval cases live in `eval_cases` (owner_kind = 'skill').
   The eval runner / UI is a later milestone; for now we render a placeholder
   that keeps the tab in the design but doesn't pretend to have data. */
"use client";

import React from "react";
import { EmptyState } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";

export function EvalsTab({ skill }: { skill: Skill }) {
  return (
    <EmptyState
      icon="FlaskConical"
      title="No eval cases yet"
      body={`Add trace fixtures to score "${skill.name}" when it is enabled vs. disabled. Eval runs are coming in a later milestone.`}
    />
  );
}
