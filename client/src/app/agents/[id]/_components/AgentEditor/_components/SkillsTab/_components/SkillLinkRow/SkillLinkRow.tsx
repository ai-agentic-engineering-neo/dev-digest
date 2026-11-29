/* SkillLinkRow — one workspace skill in the agent's Skills tab: attach checkbox, and for
   linked skills a prompt position plus a drag handle (HTML5 DnD; Alt+↑/↓ on the row). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Checkbox, Icon } from "@devdigest/ui";
import { skillTypeColor } from "@/lib/skill-type";
import type { SkillRow } from "../../helpers";
import { s } from "./styles";

export interface SkillLinkRowDnd {
  dragging: boolean;
  over: boolean;
  onDragStart: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  onDragEnd: () => void;
}

export function SkillLinkRow({
  row,
  onToggle,
  onMove,
  dnd,
}: {
  row: SkillRow;
  onToggle: () => void;
  onMove: (delta: -1 | 1) => void;
  dnd: SkillLinkRowDnd;
}) {
  const t = useTranslations("agents");
  const tSkills = useTranslations("skills");
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!row.linked || !e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      onMove(e.key === "ArrowUp" ? -1 : 1);
    }
  };

  return (
    <li
      data-testid="agent-skill-row"
      data-skill-name={row.name}
      data-linked={row.linked}
      draggable={row.linked}
      onDragStart={row.linked ? dnd.onDragStart : undefined}
      onDragOver={row.linked ? dnd.onDragOver : undefined}
      onDrop={row.linked ? dnd.onDrop : undefined}
      onDragEnd={dnd.onDragEnd}
      onKeyDown={onKeyDown}
      style={s.row({ linked: row.linked, enabled: row.enabled, dragging: dnd.dragging, over: dnd.over })}
    >
      {row.linked ? (
        <button type="button" aria-label={t("skills.dragHandle", { name: row.name })} style={s.handle}>
          <Icon.Menu size={14} />
        </button>
      ) : (
        <span style={s.handleSpacer} />
      )}
      <Checkbox
        checked={row.linked}
        onChange={onToggle}
        label={
          <span className="mono" style={s.name}>
            {row.name}
          </span>
        }
      />
      {row.position != null && (
        <span className="mono tnum" style={s.position}>
          {t("skills.position", { position: row.position })}
        </span>
      )}
      <Badge color={skillTypeColor(row.type)}>{tSkills(`listItem.type.${row.type}`)}</Badge>
      {!row.enabled && (
        <span title={t("skills.disabledGloballyTitle")}>
          <Badge color="var(--text-muted)" icon="EyeOff">
            {t("skills.disabledGlobally")}
          </Badge>
        </span>
      )}
      <span style={s.description} title={row.description}>
        {row.description}
      </span>
    </li>
  );
}
