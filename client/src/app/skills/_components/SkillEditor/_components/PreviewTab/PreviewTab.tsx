/* PreviewTab — renders the skill body the way the reviewing agent will see
   it. Uses the Markdown primitive (which already sanitises URLs + inlines
   images) because the body may have been authored OR imported — untrusted
   content gets the same safe render path either way. */
"use client";

import React from "react";
import { Markdown } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { s } from "../../styles";

export function PreviewTab({ skill }: { skill: Skill }) {
  return (
    <div>
      <div style={s.sectionTitle}>Preview</div>
      <div style={s.sectionDesc}>Rendered as the reviewing agent receives it.</div>
      <div
        style={{
          padding: 24,
          borderRadius: 10,
          border: "1px solid var(--border)",
          background: "var(--bg-elevated)",
          fontSize: 14,
          lineHeight: 1.6,
        }}
      >
        <Markdown>{skill.body}</Markdown>
      </div>
    </div>
  );
}
