"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Checkbox, Icon } from "@devdigest/ui";
import type { SkillListItem } from "@devdigest/shared";
import { SkillTypeBadge } from "@/components/skill-type-badge";
import { s } from "../../styles";

export function SkillRow({
  skill,
  linked,
  dragging,
  canDrop,
  onToggle,
  onStep,
  onDragStart,
  onDragEnd,
  onDrop,
}: {
  skill: SkillListItem;
  linked: boolean;
  dragging: boolean;
  canDrop: boolean;
  onToggle: (linked: boolean) => void;
  onStep: (delta: -1 | 1) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDrop: () => void;
}) {
  const t = useTranslations("agents");
  const rowRef = React.useRef<HTMLLIElement>(null);
  const [over, setOver] = React.useState(false);

  return (
    <li
      ref={rowRef}
      data-testid="agent-skill-row"
      style={s.row(linked, dragging, over && canDrop)}
      onKeyDown={(e) => {
        if (!linked || !e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
        e.preventDefault();
        onStep(e.key === "ArrowUp" ? -1 : 1);
      }}
      onDragOver={(e) => {
        if (!canDrop) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (canDrop) onDrop();
      }}
    >
      {linked ? (
        <span
          role="button"
          tabIndex={0}
          draggable
          aria-label={t("skills.reorder", { name: skill.name })}
          title={t("skills.reorder", { name: skill.name })}
          style={s.handle(true)}
          onDragStart={(e) => {
            // Firefox starts a drag only when data is set.
            e.dataTransfer?.setData("text/plain", skill.id);
            if (rowRef.current) e.dataTransfer?.setDragImage?.(rowRef.current, 12, 12);
            onDragStart();
          }}
          onDragEnd={onDragEnd}
        >
          <Icon.Menu size={14} />
        </span>
      ) : (
        <span aria-hidden style={s.handle(false)}>
          <Icon.Menu size={14} />
        </span>
      )}
      <div style={s.name(skill.enabled)}>
        <Checkbox
          checked={linked}
          onChange={onToggle}
          label={
            <span className="mono" style={s.nameText}>
              {skill.name}
            </span>
          }
        />
      </div>
      {!skill.enabled && <span style={s.disabled}>{t("skills.disabledGlobally")}</span>}
      <span style={s.badge(skill.enabled)}>
        <SkillTypeBadge type={skill.type} />
      </span>
    </li>
  );
}
