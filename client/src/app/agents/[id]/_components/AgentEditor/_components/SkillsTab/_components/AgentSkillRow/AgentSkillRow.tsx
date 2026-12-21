/* AgentSkillRow — one skill in an agent's Skills tab: move up/down, name,
   type, a warning when the skill is off globally, the per-agent switch and
   remove. Changes go to the tab's draft through the callbacks. */
"use client";

import { useTranslations } from "next-intl";
import { Badge, Button, IconBtn, Toggle } from "@devdigest/ui";
import type { AgentSkill } from "@devdigest/shared";
import { SkillTypeBadge } from "@/app/_components/SkillTypeBadge";
import { isAgentSkillActive } from "@/domains/agents/utils";

interface IAgentSkillRowProps {
  agentSkill: AgentSkill;
  /** Position in the list, passed back to `onMove`. */
  index: number;
  isLast: boolean;
  onMove: (index: number, direction: -1 | 1) => void;
  onToggle: (skillId: string, enabled: boolean) => void;
  onRemove: (skillId: string) => void;
}

export function AgentSkillRow({ agentSkill, index, isLast, onMove, onToggle, onRemove }: IAgentSkillRowProps) {
  const t = useTranslations("agents");
  const { skill } = agentSkill;
  const isActive = isAgentSkillActive(agentSkill);

  const handleMoveUp = () => {
    onMove(index, -1);
  };

  const handleMoveDown = () => {
    onMove(index, 1);
  };

  const handleToggle = (enabled: boolean) => {
    onToggle(skill.id, enabled);
  };

  const handleRemove = () => {
    onRemove(skill.id);
  };

  return (
    <li
      className={`flex items-center gap-2.5 rounded-[7px] border border-border px-3 py-2 ${
        isActive ? "bg-bg-hover" : "bg-bg-elevated opacity-70"
      }`}
    >
      <div className="flex shrink-0 gap-0.5">
        <Button
          kind="tertiary"
          size="sm"
          icon="ArrowUp"
          aria-label={t("skills.moveUp", { name: skill.name })}
          title={t("skills.moveUp", { name: skill.name })}
          disabled={index === 0}
          onClick={handleMoveUp}
        />
        <Button
          kind="tertiary"
          size="sm"
          icon="ArrowDown"
          aria-label={t("skills.moveDown", { name: skill.name })}
          title={t("skills.moveDown", { name: skill.name })}
          disabled={isLast}
          onClick={handleMoveDown}
        />
      </div>
      <span className="mono min-w-0 flex-1 truncate text-[13px] font-semibold">{skill.name}</span>
      <SkillTypeBadge type={skill.type} />
      {!skill.enabled && (
        <span title={t("skills.disabledGloballyTitle")}>
          <Badge color="var(--warn)" bg="var(--warn-bg)" icon="AlertTriangle">
            {t("skills.disabledGlobally")}
          </Badge>
        </span>
      )}
      <label className="flex items-center">
        <span className="sr-only">{t("skills.toggle", { name: skill.name })}</span>
        <Toggle on={agentSkill.enabled} onChange={handleToggle} size={14} />
      </label>
      <IconBtn icon="Trash" label={t("skills.remove", { name: skill.name })} size={28} danger onClick={handleRemove} />
    </li>
  );
}
