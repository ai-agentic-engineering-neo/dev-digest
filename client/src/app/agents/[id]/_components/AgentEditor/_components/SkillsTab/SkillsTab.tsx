/* SkillsTab — attach / detach workspace skills to this agent and order the linked ones
   (prompt order). Changes save immediately; there is no Save button. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { SkillLinkRow } from "./_components/SkillLinkRow";
import { filterRows } from "./helpers";
import { useSkillLinks } from "./useSkillLinks";
import { s } from "./styles";

export function SkillsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const links = useSkillLinks(agent.id);
  const [filter, setFilter] = React.useState("");
  const [dragId, setDragId] = React.useState<string | null>(null);
  const [overId, setOverId] = React.useState<string | null>(null);
  const [announce, setAnnounce] = React.useState("");

  const rows = filterRows(links.rows, filter);

  const move = (id: string, name: string, delta: -1 | 1) => {
    const linked = links.rows.filter((r) => r.linked);
    const from = linked.findIndex((r) => r.id === id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= linked.length) return;
    links.moveBy(id, delta);
    setAnnounce(t("skills.moved", { name, position: to + 1 }));
  };

  const endDrag = () => {
    setDragId(null);
    setOverId(null);
  };

  const dndFor = (id: string) => ({
    dragging: dragId === id,
    over: overId === id && dragId !== id,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", id);
      setDragId(id);
    },
    onDragOver: (e: React.DragEvent) => {
      if (!dragId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (overId !== id) setOverId(id);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      const from = dragId ?? e.dataTransfer.getData("text/plain");
      if (from && from !== id) links.moveTo(from, id);
      endDrag();
    },
    onDragEnd: endDrag,
  });

  return (
    <div style={s.wrap} data-testid="skills-tab">
      <div style={s.header}>
        <h2 style={s.h2}>{t("skills.title")}</h2>
        <span className="tnum" style={s.counter} data-testid="skills-tab-counter">
          {t("skills.enabledCount", { linked: links.linkedCount, total: links.total })}
        </span>
        {links.saving && (
          <span role="status" style={s.saving}>
            {t("skills.saving")}
          </span>
        )}
        <div style={s.filter}>
          <Icon.Search size={13} style={s.filterIcon} />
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

      {links.isLoading && (
        <div style={s.skeletons}>
          <Skeleton height={44} />
          <Skeleton height={44} />
          <Skeleton height={44} />
        </div>
      )}
      {links.isError && <ErrorState body={t("skills.loadError")} onRetry={links.refetch} />}
      {!links.isLoading && !links.isError && links.total === 0 && (
        <div style={s.empty}>
          <span>{t("skills.empty")}</span>
          <Link href="/skills" style={s.link}>
            {t("skills.emptyCta")}
          </Link>
        </div>
      )}
      {!links.isLoading && !links.isError && links.total > 0 && rows.length === 0 && (
        <div style={s.empty}>{t("skills.noMatch")}</div>
      )}
      {rows.length > 0 && (
        <ul style={s.list} aria-label={t("skills.title")}>
          {rows.map((row) => (
            <SkillLinkRow
              key={row.id}
              row={row}
              onToggle={() => links.toggle(row.id)}
              onMove={(delta) => move(row.id, row.name, delta)}
              dnd={dndFor(row.id)}
            />
          ))}
        </ul>
      )}
      <div aria-live="polite" style={s.srOnly}>
        {announce}
      </div>
    </div>
  );
}
