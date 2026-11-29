"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Dropdown, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { AGENT_TEMPLATES } from "../agent-templates";
import { AgentCard } from "../AgentCard";
import { filterAgents } from "./helpers";
import { s } from "./styles";

/** The list column of the agents screen: title, «Add Agent» menu, search and the agent cards. */
export function AgentsList({
  agents,
  isLoading,
  isError,
  activeId,
  onRetry,
  onSelect,
  onToggle,
  onCreate,
}: {
  agents: Agent[];
  isLoading: boolean;
  isError: boolean;
  activeId?: string;
  onRetry: () => void;
  onSelect: (id: string) => void;
  onToggle: (id: string, enabled: boolean) => void;
  onCreate: () => void;
}) {
  const t = useTranslations("agents");
  const [search, setSearch] = React.useState("");
  const shown = filterAgents(agents, search);

  return (
    <>
      <div style={s.head}>
        <div style={s.titleRow}>
          <h1 style={s.h1}>{t("list.title")}</h1>
          <Dropdown
            width={210}
            align="right"
            trigger={
              <Button kind="primary" size="sm" icon="Plus" iconRight="ChevronDown">
                {t("list.addAgent")}
              </Button>
            }
            items={[
              { label: t("list.createFromScratch"), icon: "Edit", onClick: onCreate },
              { divider: true },
              ...AGENT_TEMPLATES.map((key) => ({
                label: t(`templates.${key}`),
                icon: "Cpu" as const,
                muted: true,
                onClick: onCreate,
              })),
            ]}
          />
        </div>
        <div style={s.search}>
          <Icon.Search size={13} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("list.searchPlaceholder")}
            aria-label={t("list.searchPlaceholder")}
            style={s.searchInput}
          />
        </div>
      </div>
      <div style={s.items}>
        {isLoading ? (
          <div style={s.skeletons} data-testid="agents-list-skeleton">
            <Skeleton height={96} />
            <Skeleton height={96} />
            <Skeleton height={96} />
          </div>
        ) : isError ? (
          <ErrorState body={t("list.loadError")} onRetry={onRetry} />
        ) : agents.length > 0 && shown.length === 0 ? (
          <p style={s.noMatch}>{t("list.noMatch")}</p>
        ) : (
          shown.map((a) => (
            <AgentCard
              key={a.id}
              ag={a}
              active={a.id === activeId}
              onClick={() => onSelect(a.id)}
              onToggle={(enabled) => onToggle(a.id, enabled)}
            />
          ))
        )}
      </div>
    </>
  );
}
