/* SkillsLayout — master–detail frame shared by /skills, /skills/new and
   /skills/:id: the skills list on the left, the routed content on the right,
   and the Import drawer (opened from the list's "Add Skill" menu). */
"use client";

import React from "react";
import { AppShell } from "../../../../components/app-shell";
import { SkillsList } from "../SkillsList";
import { ImportSkillDrawer } from "../ImportSkillDrawer";
import { s } from "./styles";

type Crumb = { label: string; href?: string };

export function SkillsLayout({
  crumb,
  activeId,
  tab,
  children,
}: {
  crumb: Crumb[];
  activeId?: string | null;
  tab?: string;
  children?: React.ReactNode;
}) {
  const [importing, setImporting] = React.useState(false);
  return (
    <AppShell crumb={crumb}>
      {importing && <ImportSkillDrawer onClose={() => setImporting(false)} />}
      <div style={s.frame}>
        <SkillsList activeId={activeId} tab={tab} onImport={() => setImporting(true)} />
        <div style={s.content}>{children}</div>
      </div>
    </AppShell>
  );
}
