/* HostAgentSelect — picks the agent whose frozen prompt, model and strategy host a skill eval run. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SelectInput } from "@devdigest/ui";

export function HostAgentSelect({
  agents,
  value,
  onChange,
}: {
  agents: readonly { id: string; name: string }[];
  value: string | null;
  onChange: (id: string) => void;
}) {
  const t = useTranslations("eval");
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, minWidth: 0 }}>
      {t("skillEvals.hostLabel")}
      <span style={{ minWidth: 160, maxWidth: 260 }}>
        <SelectInput
          mono={false}
          value={value ?? ""}
          onChange={onChange}
          options={agents.map((a) => ({ value: a.id, label: a.name }))}
        />
      </span>
    </label>
  );
}
