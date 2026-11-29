/* SkillCard — one skill in the Skills grid: name, type, source, description and
   the global enabled toggle. Click opens the preview drawer. */
"use client";

import { useTranslations } from "next-intl";
import { Toggle } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { SkillTypeBadge } from "@/components/skill-type-badge";
import { SkillSourceLabel } from "./SkillSourceLabel";

export function SkillCard({
  skill,
  active,
  onOpen,
  onToggle,
}: {
  skill: Skill;
  active?: boolean;
  onOpen: (id: string) => void;
  onToggle: (id: string, enabled: boolean) => void;
}) {
  const t = useTranslations("skills");
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={skill.name}
      onClick={() => onOpen(skill.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(skill.id);
        }
      }}
      className={`flex cursor-pointer flex-col gap-2 rounded-lg border bg-bg-elevated p-3.5 transition-colors hover:border-border-strong ${
        active ? "border-border-strong bg-bg-hover" : "border-border"
      } ${skill.enabled ? "" : "opacity-60"}`}
    >
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-mono text-[13px] font-semibold text-text-primary">
          {skill.name}
        </span>
        {!skill.enabled && <span className="text-[11px] text-text-muted">{t("card.disabled")}</span>}
        <div
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          aria-label={t("card.toggleLabel", { name: skill.name })}
        >
          <Toggle on={skill.enabled} onChange={(v) => onToggle(skill.id, v)} size={14} />
        </div>
      </div>
      <p className="line-clamp-2 text-[12.5px] leading-snug text-text-secondary">{skill.description}</p>
      <div className="mt-auto flex items-center gap-2">
        <SkillTypeBadge type={skill.type} />
        <SkillSourceLabel source={skill.source} />
      </div>
    </div>
  );
}
