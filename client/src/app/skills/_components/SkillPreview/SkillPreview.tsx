"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, IconBtn, Markdown } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useDeleteSkill } from "../../../../lib/hooks/skills";
import { SkillTypeBadge } from "../../../../components/skill-type-badge";
import { s } from "./styles";

/** Right-hand panel: the selected skill's markdown body + Edit / Delete. */
export function SkillPreview({
  skill,
  onEdit,
  onClose,
}: {
  skill: Skill;
  onEdit: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("skills");
  const del = useDeleteSkill();
  return (
    <aside style={s.panel}>
      <div style={s.header}>
        <h2 style={s.name}>{skill.name}</h2>
        <IconBtn icon="X" label={t("preview.close")} onClick={onClose} />
      </div>
      <div style={s.meta}>
        <SkillTypeBadge type={skill.type} />
        <Badge color="var(--text-muted)">{t(`listItem.source.${skill.source}`)}</Badge>
        <Badge color="var(--text-muted)">{t("preview.version", { version: skill.version })}</Badge>
      </div>
      <p style={s.description}>{skill.description}</p>
      <div style={s.actions}>
        <Button kind="secondary" size="sm" icon="Edit" onClick={onEdit}>
          {t("preview.edit")}
        </Button>
        <Button
          kind="danger"
          size="sm"
          icon="Trash"
          loading={del.isPending}
          onClick={() => {
            if (window.confirm(t("preview.confirmDelete", { name: skill.name }))) {
              del.mutate(skill.id, { onSuccess: onClose });
            }
          }}
        >
          {t("preview.delete")}
        </Button>
      </div>
      <div style={s.body}>
        <Markdown>{skill.body}</Markdown>
      </div>
    </aside>
  );
}
