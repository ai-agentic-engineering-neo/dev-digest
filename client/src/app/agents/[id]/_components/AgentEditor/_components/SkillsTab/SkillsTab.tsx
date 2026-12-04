/* SkillsTab — link skills to an agent, switch them on/off for this agent and
   set their order (= order of the `### Skill:` blocks in the prompt).
   Reorder by native drag-and-drop or the ↑/↓ buttons (keyboard fallback).
   Every change saves immediately (optimistic) with the full ordered list. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Checkbox, Dropdown, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { Agent, AgentSkillLink } from "@devdigest/shared";
import { useAgentSkills, useSetAgentSkills, useSkills } from "../../../../../../../lib/hooks/skills";
import { SkillTypeBadge } from "../../../../../../../components/skill-type-badge";
import { countEffective, matchesFilter, moveItem, toLinkInputs } from "./helpers";
import { s } from "./styles";

export function SkillsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const router = useRouter();
  const { data: links, isLoading, isError, refetch } = useAgentSkills(agent.id);
  const { data: allSkills } = useSkills();
  const setSkills = useSetAgentSkills();
  const [query, setQuery] = React.useState("");
  const [dragFrom, setDragFrom] = React.useState<number | null>(null);
  const [dragOver, setDragOver] = React.useState<number | null>(null);

  const ordered = links ?? [];
  const filtering = query.trim().length > 0;

  const commit = (next: AgentSkillLink[]) =>
    setSkills.mutate({ agentId: agent.id, links: toLinkInputs(next) });

  const move = (from: number, to: number) => commit(moveItem(ordered, from, to));
  const toggle = (index: number, enabled: boolean) =>
    commit(ordered.map((l, i) => (i === index ? { ...l, enabled } : l)));
  const unlink = (index: number) => commit(ordered.filter((_, i) => i !== index));
  const link = (skillId: string) =>
    setSkills.mutate({
      agentId: agent.id,
      links: [...toLinkInputs(ordered), { skill_id: skillId, enabled: true }],
    });

  const linkedIds = new Set(ordered.map((l) => l.skill_id));
  const unlinked = (allSkills ?? []).filter((sk) => !linkedIds.has(sk.id));

  if (isLoading) return <Skeleton height={200} />;
  if (isError) return <ErrorState body={t("skills.loadError")} onRetry={() => refetch()} />;

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("skills.title")}</h2>
        <span style={s.count}>
          {t("skills.enabledCount", { linked: countEffective(ordered), total: ordered.length })}
        </span>
        <div style={s.filter}>
          <Icon.Search size={13} style={s.filterIcon} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("skills.filterPlaceholder")}
            aria-label={t("skills.filterPlaceholder")}
            style={s.filterInput}
          />
        </div>
      </div>
      <p style={s.hint}>{t("skills.orderHint")}</p>

      {ordered.length === 0 && <div style={s.empty}>{t("skills.empty")}</div>}
      {ordered.length > 0 && filtering && !ordered.some((l) => matchesFilter(l, query)) && (
        <div style={s.empty}>{t("skills.noMatch")}</div>
      )}

      <ul style={s.list}>
        {ordered.map((l, i) => {
          if (!matchesFilter(l, query)) return null;
          const name = l.skill.name;
          return (
            <li
              key={l.skill_id}
              data-testid={`skill-row-${name}`}
              draggable={!filtering}
              onDragStart={(e) => {
                setDragFrom(i);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                if (dragFrom == null) return;
                e.preventDefault();
                setDragOver(i);
              }}
              onDragLeave={() => setDragOver((o) => (o === i ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                if (dragFrom != null && dragFrom !== i) move(dragFrom, i);
                setDragFrom(null);
                setDragOver(null);
              }}
              onDragEnd={() => {
                setDragFrom(null);
                setDragOver(null);
              }}
              style={s.row(dragOver === i && dragFrom !== i, !l.skill.enabled)}
            >
              <span style={s.grip(!filtering)} title={t("skills.dragHandle", { name })} aria-hidden="true">
                <Icon.GripVertical size={16} />
              </span>
              <span title={t("skills.enableLabel", { name })} style={s.check}>
                <Checkbox checked={l.enabled} onChange={(v) => toggle(i, v)} />
              </span>
              <span className="mono" style={s.name}>
                {name}
                {!l.skill.enabled && (
                  <span style={s.globalOff} title={t("skills.disabledGloballyTitle")}>
                    {" · "}
                    {t("skills.disabledGlobally")}
                  </span>
                )}
              </span>
              <SkillTypeBadge type={l.skill.type} />
              <button
                type="button"
                style={s.iconBtn}
                aria-label={t("skills.moveUp", { name })}
                disabled={i === 0}
                onClick={() => move(i, i - 1)}
              >
                <Icon.ArrowUp size={14} />
              </button>
              <button
                type="button"
                style={s.iconBtn}
                aria-label={t("skills.moveDown", { name })}
                disabled={i === ordered.length - 1}
                onClick={() => move(i, i + 1)}
              >
                <Icon.ArrowDown size={14} />
              </button>
              <button type="button" style={s.iconBtn} aria-label={t("skills.unlink", { name })} onClick={() => unlink(i)}>
                <Icon.X size={14} />
              </button>
            </li>
          );
        })}
      </ul>

      <div style={s.footer}>
        <Dropdown
          width={260}
          trigger={
            <Button kind="secondary" size="sm" icon="Plus" iconRight="ChevronDown">
              {t("skills.linkSkill")}
            </Button>
          }
          items={
            unlinked.length > 0
              ? unlinked.map((sk) => ({ label: sk.name, icon: "Sparkles" as const, hint: sk.type, onClick: () => link(sk.id) }))
              : [{ label: t("skills.noUnlinked"), muted: true }]
          }
        />
        <Button kind="ghost" size="sm" icon="ExternalLink" onClick={() => router.push("/skills")}>
          {t("skills.manageSkills")}
        </Button>
      </div>
    </div>
  );
}
