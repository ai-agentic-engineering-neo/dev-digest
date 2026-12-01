"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Dropdown, Icon } from "@devdigest/ui";
import { AGENT_TEMPLATES } from "../agent-templates";
import { s } from "./styles";

/** Shown in place of the editor while the workspace has no agent. */
export function AgentsEmpty({ onCreate }: { onCreate: () => void }) {
  const t = useTranslations("agents");
  return (
    <div style={s.wrap}>
      <div style={s.content}>
        <div style={s.iconBox}>
          <Icon.Cpu size={30} />
        </div>
        <h2 style={s.title}>{t("empty.title")}</h2>
        <p style={s.body}>{t("empty.body")}</p>
        <div style={s.actions}>
          <Button kind="primary" icon="Plus" onClick={onCreate}>
            {t("empty.cta")}
          </Button>
          <Dropdown
            width={200}
            trigger={
              <Button kind="secondary" iconRight="ChevronDown">
                {t("empty.fromTemplate")}
              </Button>
            }
            items={AGENT_TEMPLATES.map((key) => ({
              label: t(`templates.${key}`),
              icon: "Cpu" as const,
              onClick: onCreate,
            }))}
          />
        </div>
      </div>
    </div>
  );
}
