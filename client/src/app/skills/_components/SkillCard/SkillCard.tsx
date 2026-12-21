/* SkillCard — one skill in the Skills grid and in the editor's left list:
   name, type, description, source, global Enabled toggle and the number of
   agents it is linked to. The name is the button that opens the skill; its
   ::after covers the card, so a click anywhere on the card opens it too, while
   the toggle sits above that layer. The focus ring is drawn on that layer;
   `outline-none!` turns off the global :focus-visible ring on the name. */
"use client";

import { useTranslations } from "next-intl";
import { Icon, Toggle, type IconName } from "@devdigest/ui";
import type { SkillSource, SkillSummary } from "@devdigest/shared";
import { SkillTypeBadge } from "@/app/_components/SkillTypeBadge";
import { SKILL_SOURCE_LABEL_KEYS, SKILL_TYPE_COLORS } from "@/domains/skills/constants";
import { useUpdateSkill } from "@/domains/skills/mutations";
import { isUntrustedSource } from "@/domains/skills/utils";
import { useInvalidateAgentSkills } from "@/domains/agents/queries";

const SOURCE_ICONS: Record<SkillSource, IconName> = {
  manual: "Edit",
  imported_url: "Link",
  imported_file: "Upload",
  extracted: "Wrench",
  community: "Globe",
};

interface ISkillCardProps {
  skill: SkillSummary;
  /** The skill open in the editor next to the list. */
  isActive?: boolean;
  /** Card in the editor's left list: stacked with a gap below, as in the design. */
  isCompact?: boolean;
  onOpen: () => void;
}

export function SkillCard({ skill, isActive = false, isCompact = false, onOpen }: ISkillCardProps) {
  const t = useTranslations("skills");
  const invalidateAgentSkills = useInvalidateAgentSkills();
  const updateSkill = useUpdateSkill({ onChanged: invalidateAgentSkills });

  const SourceIcon = Icon[SOURCE_ICONS[skill.source]];
  const typeColor = SKILL_TYPE_COLORS[skill.type];
  const shouldReviewBeforeEnabling = isUntrustedSource(skill.source) && !skill.enabled;

  const handleToggleEnabled = (enabled: boolean) => {
    updateSkill.mutate({ id: skill.id, patch: { enabled } });
  };

  return (
    <div
      className={`relative cursor-pointer rounded-lg border ${isCompact ? "mb-2" : ""} p-[13px] ${
        isActive ? "border-border-strong bg-bg-hover" : "border-border bg-bg-elevated hover:bg-bg-hover"
      } ${skill.enabled ? "" : "opacity-60"}`}
    >
      <div className="flex items-center gap-2">
        <div
          className="grid size-[26px] shrink-0 place-items-center rounded-[7px]"
          style={{ color: typeColor, backgroundColor: `${typeColor}1f` }}
        >
          <Icon.Sparkles size={14} />
        </div>
        <button
          type="button"
          aria-current={isActive ? "true" : undefined}
          onClick={onOpen}
          className="mono min-w-0 flex-1 cursor-pointer truncate text-left text-[12.5px] font-semibold text-text-primary outline-none! after:absolute after:inset-0 after:rounded-lg focus-visible:after:outline-2 focus-visible:after:outline-accent"
        >
          {skill.name}
        </button>
        <label className="relative z-10 flex items-center">
          <span className="sr-only">{t("card.toggle", { name: skill.name })}</span>
          <Toggle on={skill.enabled} onChange={handleToggleEnabled} size={14} />
        </label>
      </div>

      <div className="my-[7px] truncate text-xs leading-snug text-text-muted">{skill.description}</div>

      <div className="flex flex-wrap items-center gap-[7px]">
        <SkillTypeBadge type={skill.type} />
        <span className="inline-flex items-center gap-[3px] text-[10.5px] text-text-muted">
          <SourceIcon size={11} />
          {t(SKILL_SOURCE_LABEL_KEYS[skill.source])}
        </span>
        {shouldReviewBeforeEnabling && (
          <span
            title={t("card.reviewBeforeEnablingTitle")}
            className="relative z-10 inline-flex items-center gap-[3px] text-[10.5px] font-medium text-warn"
          >
            <Icon.AlertTriangle size={11} />
            {t("card.reviewBeforeEnabling")}
          </span>
        )}
      </div>

      <div className="mt-[9px] border-t border-border pt-[9px] text-[11px] text-text-muted">
        <span className="tnum">{t("card.agentCount", { count: skill.agent_count })}</span>
      </div>
    </div>
  );
}
