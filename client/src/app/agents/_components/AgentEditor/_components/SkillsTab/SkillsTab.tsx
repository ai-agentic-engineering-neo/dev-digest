"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { Agent, SkillListItem } from "@devdigest/shared";
import { linkedSkillIds } from "@/lib/agent-skills";
import { useAgentSkills, useChangeAgentSkills, useSkills } from "@/lib/hooks/skills";
import { SkillRow } from "./_components/SkillRow";
import { moveTo, orderSkills, setLinked, stepBy } from "./helpers";
import { s } from "./styles";

/** Skills tab — which skills the agent uses, and in what order they enter the prompt. */
export function SkillsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const skills = useSkills();
  const links = useAgentSkills(agent.id);
  const change = useChangeAgentSkills(agent.id);
  const [filter, setFilter] = React.useState("");
  const [dragId, setDragId] = React.useState<string | null>(null);
  const [announcement, setAnnouncement] = React.useState("");

  if (skills.isLoading || links.isLoading) {
    return (
      <div style={s.loading}>
        <Skeleton height={40} />
        <Skeleton height={40} />
        <Skeleton height={40} />
      </div>
    );
  }
  if (!skills.data || !links.data) {
    return (
      <ErrorState
        body={t("skills.loadError")}
        onRetry={() => {
          void skills.refetch();
          void links.refetch();
        }}
      />
    );
  }

  const { linked, others } = orderSkills(skills.data, linkedSkillIds(links.data));
  const q = filter.trim().toLowerCase();
  const matches = (name: string) => name.toLowerCase().includes(q);
  const shown = [...linked, ...others].filter((sk) => matches(sk.name));
  const visibleIds = new Set(shown.map((sk) => sk.id));

  const step = (skill: SkillListItem, delta: -1 | 1) =>
    void change((ids) => {
      const next = stepBy(ids, skill.id, delta, (id) => visibleIds.has(id));
      if (next !== ids) {
        const position = next.indexOf(skill.id) + 1;
        setAnnouncement(t("skills.moved", { name: skill.name, position }));
      }
      return next;
    });

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("skills.title")}</h2>
        <Badge color="var(--accent-text)" bg="var(--accent-bg)">
          {t("skills.enabledCount", { linked: linked.length, total: skills.data.length })}
        </Badge>
        <div style={s.filter}>
          <Icon.Search size={13} />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t("skills.filterPlaceholder")}
            aria-label={t("skills.filterPlaceholder")}
            style={s.filterInput}
          />
        </div>
      </div>
      <p style={s.hint}>{t("skills.orderHint")}</p>
      {skills.data.length === 0 ? (
        <p style={s.empty}>{t("skills.empty")}</p>
      ) : shown.length === 0 ? (
        <p style={s.empty}>{t("skills.noMatch")}</p>
      ) : (
        <ul style={s.list}>
          {shown.map((skill) => {
            const isLinked = linked.includes(skill);
            return (
              <SkillRow
                key={skill.id}
                skill={skill}
                linked={isLinked}
                dragging={dragId === skill.id}
                onToggle={(on) => void change((ids) => setLinked(ids, skill.id, on))}
                onStep={(delta) => step(skill, delta)}
                onDragStart={() => setDragId(skill.id)}
                onDragEnd={() => setDragId(null)}
                canDrop={isLinked && dragId !== null && dragId !== skill.id}
                onDrop={() => {
                  if (dragId) void change((ids) => moveTo(ids, dragId, skill.id));
                  setDragId(null);
                }}
              />
            );
          })}
        </ul>
      )}
      <span role="status" style={s.srOnly}>
        {announcement}
      </span>
    </div>
  );
}
