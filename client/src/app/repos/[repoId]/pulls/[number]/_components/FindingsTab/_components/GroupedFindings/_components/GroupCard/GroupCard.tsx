"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SeverityBadge, type Severity } from "@devdigest/ui";
import type { FindingGroup, FindingRecord } from "@devdigest/shared";
import { FindingCard } from "@/components/finding-card";
import { disclosureProps } from "@/lib/a11y";
import { groupAuthors } from "../../helpers";
import { s } from "../../styles";

/** One group of similar findings: the representative on top, every original inside. */
export function GroupCard({
  group,
  byId,
  prId,
  repoFullName,
  headSha,
  pendingId,
  onAction,
}: {
  group: FindingGroup;
  byId: Map<string, FindingRecord>;
  prId: string;
  repoFullName?: string | null;
  headSha?: string | null;
  pendingId: string | null;
  onAction: (findingId: string, action: "accept" | "dismiss") => void;
}) {
  const t = useTranslations("prReview");
  const [open, setOpen] = React.useState(false);
  const range = group.end_line !== group.start_line ? `${group.start_line}-${group.end_line}` : `${group.start_line}`;

  return (
    <div style={s.card}>
      <div {...disclosureProps(open, () => setOpen((o) => !o))} style={s.header} aria-label={group.title}>
        <SeverityBadge severity={group.severity as Severity} compact />
        <div style={s.headerMain}>
          <span style={s.title}>{group.title}</span>
          <span className="mono" style={s.loc}>
            {group.file}:{range}
          </span>
          <div style={s.chips}>
            {groupAuthors(group.members).map((name) => (
              <span key={name} style={s.chip}>
                {name}
              </span>
            ))}
          </div>
        </div>
        <span style={s.loc}>{t("findingsGroup.groupOf", { count: group.members.length })}</span>
        <Icon.ChevronDown size={16} style={{ transform: open ? "rotate(180deg)" : undefined }} />
      </div>

      {open && (
        <div style={s.members}>
          {group.members.map((m) => {
            const f = byId.get(m.finding_id);
            if (!f) return null;
            return (
              <div key={m.finding_id}>
                <div style={s.author}>{m.agent_name}</div>
                <FindingCard
                  f={f}
                  prId={prId}
                  repoFullName={repoFullName}
                  headSha={headSha}
                  pending={pendingId === f.id}
                  onAction={(a) => (a === "accept" || a === "dismiss") && onAction(f.id, a)}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
