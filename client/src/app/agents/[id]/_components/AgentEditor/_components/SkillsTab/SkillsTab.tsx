/* SkillsTab — the skills assigned to an agent, in prompt order. The user
   adds, removes, reorders and switches skills in a local draft, then saves the
   whole list (PUT /agents/:id/skills). A skill reaches the prompt only when it
   is on here AND on globally (Skills page). */
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, ErrorState, SearchableSelect, Skeleton } from "@devdigest/ui";
import type { Agent, AgentSkill } from "@devdigest/shared";
import { useSetAgentSkills } from "@/domains/agents/mutations";
import { useAgentSkills } from "@/domains/agents/queries";
import {
  appendAgentSkill,
  countActiveAgentSkills,
  getUnassignedSkills,
  hasAgentSkillsChanged,
  moveAgentSkill,
  removeAgentSkill,
  toSetAgentSkillsInput,
  toggleAgentSkill,
} from "@/domains/agents/utils";
import { useInvalidateSkills, useSkills } from "@/domains/skills/queries";
import { useToast } from "@/lib/toast";
import { AgentSkillRow } from "./_components/AgentSkillRow";

interface ISkillsTabProps {
  agent: Agent;
}

export function SkillsTab({ agent }: ISkillsTabProps) {
  const t = useTranslations("agents");
  const router = useRouter();
  const toast = useToast();
  const invalidateSkills = useInvalidateSkills();
  const { data: savedAgentSkills, isLoading, isError, refetch } = useAgentSkills(agent.id);
  const { data: skills, isError: hasSkillListError, refetch: refetchSkillList } = useSkills();
  const setAgentSkills = useSetAgentSkills({ onSaved: invalidateSkills });
  // null = no local edits; the saved list is shown.
  const [draft, setDraft] = useState<AgentSkill[] | null>(null);

  const savedList = savedAgentSkills ?? [];
  const agentSkills = draft ?? savedList;
  const hasChanges = draft !== null && hasAgentSkillsChanged(draft, savedList);
  const unassignedSkills = getUnassignedSkills(skills ?? [], agentSkills);
  const hasNoSkillsAtAll = skills !== undefined && skills.length === 0;
  const isListReady = !isLoading && !isError;
  const isListEmpty = isListReady && agentSkills.length === 0;

  const addOptions = unassignedSkills.map((skill) => {
    return { value: skill.id, label: skill.name };
  });

  const handleRetry = () => {
    void refetch();
  };

  const handleRetrySkillList = () => {
    void refetchSkillList();
  };

  const handleAdd = (skillId: string) => {
    const skill = unassignedSkills.find((unassignedSkill) => {
      return unassignedSkill.id === skillId;
    });

    if (!skill) {
      return;
    }

    setDraft(appendAgentSkill(agentSkills, skill));
  };

  const handleSave = () => {
    setAgentSkills.mutate(
      { agentId: agent.id, input: toSetAgentSkillsInput(agentSkills) },
      {
        onSuccess: () => {
          setDraft(null);
          toast.success(t("skills.savedToast"));
        },
      },
    );
  };

  const handleDiscard = () => {
    setDraft(null);
  };

  const handleGoToSkills = () => {
    router.push("/skills");
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    setDraft(moveAgentSkill(agentSkills, index, direction));
  };

  const handleToggle = (skillId: string, enabled: boolean) => {
    setDraft(toggleAgentSkill(agentSkills, skillId, enabled));
  };

  const handleRemove = (skillId: string) => {
    setDraft(removeAgentSkill(agentSkills, skillId));
  };

  return (
    <div className="max-w-[720px]">
      <div className="mb-2 flex items-center gap-2.5">
        <h2 className="text-base font-bold">{t("skills.title")}</h2>
        <Badge color="var(--accent-text)" bg="var(--accent-bg)">
          {t("skills.activeCount", { active: countActiveAgentSkills(agentSkills), assigned: agentSkills.length })}
        </Badge>
      </div>
      <p className="mb-3.5 text-[13px] text-text-muted">{t("skills.orderMatters")}</p>

      {isLoading && (
        <div className="flex flex-col gap-1.5">
          <Skeleton height={44} />
          <Skeleton height={44} />
        </div>
      )}
      {isError && <ErrorState body={t("skills.loadError")} onRetry={handleRetry} />}
      {isListEmpty && hasNoSkillsAtAll && (
        <EmptyState
          icon="Sparkles"
          title={t("skills.noSkillsTitle")}
          body={t("skills.noSkillsBody")}
          cta={t("skills.noSkillsCta")}
          onCta={handleGoToSkills}
        />
      )}
      {isListEmpty && !hasNoSkillsAtAll && (
        <EmptyState icon="Sparkles" title={t("skills.emptyTitle")} body={t("skills.emptyBody")} />
      )}
      {isListReady && agentSkills.length > 0 && (
        <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
          {agentSkills.map((agentSkill, index) => {
            return (
              <AgentSkillRow
                key={agentSkill.skill.id}
                agentSkill={agentSkill}
                index={index}
                isLast={index === agentSkills.length - 1}
                onMove={handleMove}
                onToggle={handleToggle}
                onRemove={handleRemove}
              />
            );
          })}
        </ol>
      )}

      {isListReady && skills === undefined && hasSkillListError && (
        <div role="alert" className="mt-3.5 flex items-center gap-2.5">
          <p className="text-xs text-text-muted">{t("skills.addLoadError")}</p>
          <Button kind="secondary" size="sm" icon="RefreshCw" onClick={handleRetrySkillList}>
            {t("skills.addRetry")}
          </Button>
        </div>
      )}
      {isListReady && skills !== undefined && !hasNoSkillsAtAll && (
        <div className="mt-3.5">
          {addOptions.length > 0 ? (
            <SearchableSelect value="" onChange={handleAdd} options={addOptions} placeholder={t("skills.addSkill")} />
          ) : (
            <p className="text-xs text-text-muted">{t("skills.allAssigned")}</p>
          )}
        </div>
      )}

      <div className="mt-5 flex gap-2">
        <Button kind="primary" icon="Check" onClick={handleSave} disabled={!hasChanges || setAgentSkills.isPending}>
          {setAgentSkills.isPending ? t("skills.saving") : t("skills.save")}
        </Button>
        <Button kind="ghost" onClick={handleDiscard} disabled={!hasChanges || setAgentSkills.isPending}>
          {t("skills.discard")}
        </Button>
      </div>
    </div>
  );
}
