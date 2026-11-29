/* SkillListItem — compact skill row in the editor sidebar (design: icon, mono
   name, enabled toggle, delete, one-line description, type + source,
   "needs vetting" for imported skills nobody enabled yet). */
"use client";

import { useTranslations } from "next-intl";
import { Icon, Toggle } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { SkillTypeBadge } from "@/components/skill-type-badge";
import { needsVetting } from "@/lib/skills";
import { SkillSourceLabel } from "@/app/skills/_components/SkillCard";

export function SkillListItem({
  skill,
  active,
  onOpen,
  onToggle,
  onDelete,
}: {
  skill: Skill;
  active: boolean;
  onOpen: () => void;
  onToggle: (enabled: boolean) => void;
  onDelete: () => void;
}) {
  const t = useTranslations("skills");
  return (
    <div
      className={`mb-1 rounded-lg border px-3 py-2.5 transition-colors ${
        active ? "border-border-strong bg-bg-hover" : "border-transparent hover:bg-bg-hover"
      } ${skill.enabled ? "" : "opacity-60"}`}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpen}
          aria-current={active ? "page" : undefined}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <Icon.Sparkles size={13} className="shrink-0 text-accent" />
          <span className="truncate font-mono text-[12.5px] font-semibold text-text-primary">{skill.name}</span>
        </button>
        <span aria-label={t("card.toggleLabel", { name: skill.name })}>
          <Toggle on={skill.enabled} onChange={onToggle} size={13} />
        </span>
        <button
          type="button"
          onClick={onDelete}
          aria-label={t("card.delete", { name: skill.name })}
          title={t("card.delete", { name: skill.name })}
          className="inline-flex p-1 text-text-muted hover:text-crit"
        >
          <Icon.Trash size={13} />
        </button>
      </div>
      <button type="button" onClick={onOpen} tabIndex={-1} className="mt-1 block w-full text-left">
        <span className="block truncate text-[11.5px] text-text-muted">{skill.description}</span>
        <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <SkillTypeBadge type={skill.type} />
          <SkillSourceLabel source={skill.source} />
          {needsVetting(skill) && (
            <span
              title={t("card.needsVettingTitle")}
              className="inline-flex items-center gap-1 rounded bg-warn-bg px-1.5 py-px text-[10.5px] font-semibold text-warn"
            >
              <Icon.AlertTriangle size={10} />
              {t("card.needsVetting")}
            </span>
          )}
        </span>
      </button>
    </div>
  );
}
