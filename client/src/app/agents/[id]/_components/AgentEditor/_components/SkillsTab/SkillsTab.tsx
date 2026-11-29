/* SkillsTab — Agent editor ?tab=skills (M2). Link / unlink workspace skills and
   order the linked ones; order = position in the assembled prompt. Every
   change sends the full ordered id list (POST /agents/:id/skills). */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Button, Checkbox, EmptyState, ErrorState, IconBtn, Icon, Skeleton } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { useAgentSkills, useSetAgentSkills } from "@/lib/hooks/agents";
import { useSkills } from "@/lib/hooks/skills";
import { SkillTypeBadge } from "@/components/skill-type-badge";
import { buildRows, filterRows, linkedIds, moveLink, toggleLink, type SkillRow } from "./helpers";

export function SkillsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents.skillsTab");
  const skills = useSkills();
  const links = useAgentSkills(agent.id);
  const setSkills = useSetAgentSkills(agent.id);
  const [query, setQuery] = React.useState("");

  if (skills.isLoading || links.isLoading) {
    return (
      <div className="flex max-w-[720px] flex-col gap-2">
        <Skeleton height={24} width={200} />
        <Skeleton height={44} />
        <Skeleton height={44} />
      </div>
    );
  }
  if (skills.isError || links.isError) {
    return (
      <ErrorState
        body={t("loadError")}
        onRetry={() => {
          void skills.refetch();
          void links.refetch();
        }}
      />
    );
  }

  const all = skills.data ?? [];
  if (all.length === 0) {
    return (
      <div className="max-w-[720px]">
        <EmptyState icon="Sparkles" title={t("emptyTitle")} body={t("emptyBody")} />
        <div className="mt-3 flex justify-center">
          <Link href="/skills">
            <Button kind="secondary" size="sm" icon="Sparkles">
              {t("emptyCta")}
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  // While a save is in flight, show the ids being saved (optimistic order).
  const ids = setSkills.isPending && setSkills.variables ? setSkills.variables : linkedIds(links.data ?? []);
  const rows = buildRows(all, ids);
  const visible = filterRows(rows, query);
  const save = (next: string[]) => setSkills.mutate(next);

  return (
    <div className="flex max-w-[720px] flex-col">
      <div className="mb-3 flex items-center gap-2.5">
        <h2 className="text-base font-bold">{t("title")}</h2>
        <Badge color="var(--accent-text)" bg="var(--accent-bg)">
          {t("linkedCount", { linked: ids.filter((id) => all.some((s) => s.id === id)).length, total: all.length })}
        </Badge>
        {setSkills.isPending && <span className="text-xs text-text-muted">{t("saving")}</span>}
        <label className="ml-auto flex w-[220px] items-center gap-2 rounded-md border border-border bg-bg-surface px-2.5 py-1.5 text-xs text-text-muted">
          <Icon.Search size={13} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("filterPlaceholder")}
            aria-label={t("filterPlaceholder")}
            className="min-w-0 flex-1 bg-transparent text-text-primary outline-none"
          />
        </label>
      </div>
      <p className="mb-3.5 text-[12.5px] text-text-muted">{t("orderHint")}</p>
      {setSkills.isError && <p className="mb-2 text-xs text-crit">{t("saveError")}</p>}

      {visible.length === 0 ? (
        <p className="text-sm text-text-muted">{t("noMatch", { query })}</p>
      ) : (
        <ul className="flex flex-col gap-1.5" aria-label={t("title")}>
          {visible.map((row) => (
            <SkillRowItem
              key={row.skill.id}
              row={row}
              isFirst={row.position === 0}
              isLast={row.position === ids.length - 1}
              onToggle={() => save(toggleLink(ids, row.skill.id))}
              onMove={(delta) => save(moveLink(ids, row.skill.id, delta))}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function SkillRowItem({
  row,
  isFirst,
  isLast,
  onToggle,
  onMove,
}: {
  row: SkillRow;
  isFirst: boolean;
  isLast: boolean;
  onToggle: () => void;
  onMove: (delta: -1 | 1) => void;
}) {
  const t = useTranslations("agents.skillsTab");
  const { skill, linked } = row;
  return (
    <li
      data-testid={`skill-row-${skill.id}`}
      className={`flex items-center gap-3 rounded-md border border-border px-3 py-2.5 ${
        linked ? "bg-bg-hover" : "bg-bg-elevated opacity-75"
      }`}
    >
      <span className="w-5 text-right font-mono text-[11px] text-text-muted tabular-nums">
        {row.position != null ? row.position + 1 : ""}
      </span>
      <Checkbox
        checked={linked}
        onChange={onToggle}
        label={<span className="font-mono text-[12.5px] font-semibold text-text-primary">{skill.name}</span>}
      />
      <SkillTypeBadge type={skill.type} />
      {!skill.enabled && (
        <span title={t("disabledHint")}>
          <Badge color="var(--text-muted)">{t("disabled")}</Badge>
        </span>
      )}
      <div className="ml-auto flex items-center gap-1">
        {linked && (
          <>
            <span className={isFirst ? "pointer-events-none opacity-40" : ""}>
              <IconBtn icon="ArrowUp" size={26} label={t("moveUp", { name: skill.name })} onClick={() => onMove(-1)} />
            </span>
            <span className={isLast ? "pointer-events-none opacity-40" : ""}>
              <IconBtn icon="ArrowDown" size={26} label={t("moveDown", { name: skill.name })} onClick={() => onMove(1)} />
            </span>
          </>
        )}
        <Link
          href={`/skills/${skill.id}`}
          aria-label={t("open", { name: skill.name })}
          title={t("open", { name: skill.name })}
          className="inline-flex p-1 text-text-muted hover:text-text-primary"
        >
          <Icon.ExternalLink size={13} />
        </Link>
      </div>
    </li>
  );
}
