/* SkillsTab — which skills this agent uses, and in what prompt order. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Checkbox, EmptyState, ErrorState, Icon, Skeleton, TextInput } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { useAgentSkills, useSetAgentSkills, useSkills } from "../../../../../../../lib/hooks/skills";
import { SkillTypeBadge } from "../../../../../../../components/skill-type-badge";
import { moveLink, setChecked, toPayload, toRows } from "./helpers";
import { s } from "./styles";

export function SkillsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const skills = useSkills();
  const links = useAgentSkills(agent.id);
  const save = useSetAgentSkills(agent.id);
  const [filter, setFilter] = React.useState("");
  const [dragId, setDragId] = React.useState<string | null>(null);
  const handles = React.useRef(new Map<string, HTMLElement>());
  const refocusId = React.useRef<string | null>(null);

  // Reordering moves DOM nodes, which can drop focus: give it back to the handle.
  React.useEffect(() => {
    if (!refocusId.current) return;
    handles.current.get(refocusId.current)?.focus();
    refocusId.current = null;
  }, [links.data]);

  if (skills.isError || links.isError) {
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
  // Nothing is editable until both lists are in: a save replaces the whole set.
  if (!skills.data || !links.data) return <Skeleton height={200} />;
  if (skills.data.length === 0) {
    return <EmptyState icon="Sparkles" title={t("skills.emptyTitle")} body={t("skills.emptyBody")} />;
  }

  const payload = toPayload(links.data);
  const rows = toRows(skills.data, links.data);
  const query = filter.trim().toLowerCase();
  const visible = query
    ? rows.filter((r) => `${r.skill.name} ${r.skill.description}`.toLowerCase().includes(query))
    : rows;
  // With rows hidden, "move up" would be ambiguous, so ordering is off while filtering.
  const canReorder = !query;

  const move = (id: string, to: number) => {
    const next = moveLink(payload, id, to);
    if (next) save.mutate(next);
  };

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.title}>{t("skills.title")}</h2>
        <Badge color="var(--text-secondary)">
          {t("skills.enabledCount", {
            linked: rows.filter((r) => r.checked).length,
            total: rows.length,
          })}
        </Badge>
      </div>
      <p style={s.hint}>{t("skills.orderHint")}</p>
      <TextInput
        value={filter}
        onChange={setFilter}
        placeholder={t("skills.filterPlaceholder")}
        aria-label={t("skills.filterPlaceholder")}
      />
      <ul style={s.list}>
        {visible.map(({ skill, linked, checked }) => {
          const index = payload.findIndex((l) => l.skill_id === skill.id);
          return (
            <li
              key={skill.id}
              style={s.row(dragId === skill.id)}
              onDragOver={(e) => {
                if (dragId && linked) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragId && linked) move(dragId, index);
                setDragId(null);
              }}
            >
              {linked && canReorder ? (
                <span
                  ref={(el) => {
                    if (el) handles.current.set(skill.id, el);
                    else handles.current.delete(skill.id);
                  }}
                  role="button"
                  tabIndex={0}
                  draggable
                  aria-label={t("skills.reorderHandle", { name: skill.name })}
                  title={t("skills.reorderHandle", { name: skill.name })}
                  style={s.handle}
                  onDragStart={(e) => {
                    // Firefox won't start a drag without data.
                    e.dataTransfer.setData("text/plain", skill.id);
                    setDragId(skill.id);
                  }}
                  onDragEnd={() => setDragId(null)}
                  onKeyDown={(e) => {
                    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                    e.preventDefault();
                    refocusId.current = skill.id;
                    move(skill.id, index + (e.key === "ArrowUp" ? -1 : 1));
                  }}
                >
                  <Icon.Menu size={14} />
                </span>
              ) : (
                <span style={s.handlePlaceholder} />
              )}
              <div style={s.check}>
                <Checkbox
                  checked={checked}
                  onChange={(v) => save.mutate(setChecked(payload, skill.id, v))}
                  label={skill.name}
                />
              </div>
              {!skill.enabled && <Badge color="var(--text-muted)">{t("skills.disabledGlobally")}</Badge>}
              <SkillTypeBadge type={skill.type} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
