/* RunsFilters — repository / agent / status filters of the CI Runs list. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SelectInput } from "@devdigest/ui";
import type { CiRunStatus } from "@devdigest/shared";
import { STATUS_OPTIONS } from "../../helpers";

export interface RunsFiltersValue {
  repo: string;
  agent_id: string;
  status: CiRunStatus | "";
}

export function RunsFilters({
  value,
  repos,
  agents,
  onChange,
}: {
  value: RunsFiltersValue;
  repos: string[];
  agents: { id: string; name: string }[];
  onChange: (next: RunsFiltersValue) => void;
}) {
  const t = useTranslations("ci.runs");
  const ts = useTranslations("ci.status");
  const field = (label: string, control: React.ReactNode) => (
    <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--text-muted)", minWidth: 180 }}>
      <span>{label}</span>
      {control}
    </label>
  );
  return (
    <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
      {field(
        t("filters.repo"),
        <SelectInput
          mono={false}
          value={value.repo}
          onChange={(repo) => onChange({ ...value, repo })}
          options={[{ value: "", label: t("filters.allRepos") }, ...repos.map((r) => ({ value: r, label: r }))]}
        />,
      )}
      {field(
        t("filters.agent"),
        <SelectInput
          mono={false}
          value={value.agent_id}
          onChange={(agent_id) => onChange({ ...value, agent_id })}
          options={[{ value: "", label: t("filters.allAgents") }, ...agents.map((a) => ({ value: a.id, label: a.name }))]}
        />,
      )}
      {field(
        t("filters.status"),
        <SelectInput
          mono={false}
          value={value.status}
          onChange={(status) => onChange({ ...value, status: status as CiRunStatus | "" })}
          options={[{ value: "", label: t("filters.allStatuses") }, ...STATUS_OPTIONS.map((s) => ({ value: s, label: ts(s) }))]}
        />,
      )}
    </div>
  );
}
