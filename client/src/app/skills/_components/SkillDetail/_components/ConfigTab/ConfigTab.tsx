"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Toggle } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useUpdateSkill, type SkillInput } from "@/lib/hooks/skills";
import { SkillForm } from "@/app/skills/_components/SkillForm/SkillForm";
import { isValidSkill } from "@/app/skills/_components/SkillForm/helpers";
import { s } from "../../styles";

const FIELDS = ["name", "description", "type", "body"] as const;

/** Inline editor. `enabled` saves at once (like the card toggle); the fields save on Save. */
export function ConfigTab({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  const update = useUpdateSkill();
  const [draft, setDraft] = React.useState<SkillInput>(() => ({
    name: skill.name,
    description: skill.description,
    type: skill.type,
    body: skill.body,
  }));
  const dirty = FIELDS.some((k) => draft[k] !== skill[k]);

  return (
    <>
      <div style={s.sectionHead}>
        <h2 style={s.h2}>{t("config.title")}</h2>
        <Badge icon="GitCommit" mono>
          {t("preview.version", { version: skill.version })}
        </Badge>
        <span style={{ marginLeft: "auto", fontSize: 13, color: "var(--text-secondary)" }}>
          {t("preview.enabled")}
        </span>
        <Toggle
          on={skill.enabled}
          onChange={(enabled) => update.mutate({ id: skill.id, patch: { enabled } })}
          label={t("card.toggle", { name: skill.name })}
        />
      </div>
      <SkillForm value={draft} onChange={setDraft} />
      <div style={{ display: "flex", alignItems: "center", gap: 10, justifyContent: "flex-end" }}>
        {dirty && <Badge color="var(--warn)">{t("config.unsaved")}</Badge>}
        <Button
          kind="primary"
          icon="Check"
          loading={update.isPending}
          disabled={!dirty || !isValidSkill(draft)}
          // A failure is toasted globally and the draft stays.
          onClick={() => update.mutate({ id: skill.id, patch: draft })}
        >
          {t("editor.save")}
        </Button>
      </div>
    </>
  );
}
