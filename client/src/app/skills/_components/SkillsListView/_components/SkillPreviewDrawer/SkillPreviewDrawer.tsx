/* SkillPreviewDrawer — side preview of one skill: metadata, global enabled switch, the
   rendered markdown body and its version history. Edit opens the editor modal. */
"use client";

import React from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Badge, Button, Drawer, Markdown, Skeleton, Toggle } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useDeleteSkill, useSkillVersions, useUpdateSkill } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { skillTypeColor } from "@/lib/skill-type";
import { isImported } from "@/app/skills/helpers";
import { DRAWER_WIDTH } from "./constants";
import { s } from "./styles";

export function SkillPreviewDrawer({
  skill,
  onClose,
  onEdit,
}: {
  skill: Skill;
  onClose: () => void;
  onEdit: () => void;
}) {
  const t = useTranslations("skills");
  const format = useFormatter();
  const toast = useToast();
  const update = useUpdateSkill();
  const del = useDeleteSkill();
  const versions = useSkillVersions(skill.id);

  const remove = () => {
    if (!window.confirm(t("preview.deleteConfirm", { name: skill.name }))) return;
    del.mutate(skill.id, {
      onSuccess: () => {
        toast.success(t("preview.deleted", { name: skill.name }));
        onClose();
      },
    });
  };

  return (
    <Drawer
      width={DRAWER_WIDTH}
      title={<span className="mono">{skill.name}</span>}
      subtitle={skill.description}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <Button kind="danger" icon="Trash" onClick={remove} disabled={del.isPending}>
            {t("preview.delete")}
          </Button>
          <Button kind="primary" icon="Edit" onClick={onEdit}>
            {t("preview.edit")}
          </Button>
        </div>
      }
    >
      <div data-testid="skill-preview" style={s.wrap}>
        <div style={s.metaRow}>
          <Badge color={skillTypeColor(skill.type)}>{t(`listItem.type.${skill.type}`)}</Badge>
          <Badge color={isImported(skill.source) ? "var(--warn)" : "var(--text-secondary)"}>
            {t(`listItem.source.${skill.source}`)}
          </Badge>
          <Badge color="var(--text-secondary)" mono>
            {t("preview.version", { version: skill.version })}
          </Badge>
          {skill.agent_count != null && (
            <span style={s.muted}>{t("card.agentCount", { count: skill.agent_count })}</span>
          )}
          <label style={s.enabled}>
            {skill.enabled ? t("preview.enabled") : t("preview.disabled")}
            <Toggle
              on={skill.enabled}
              size={16}
              label={t("preview.enableToggle")}
              disabled={update.isPending}
              onChange={(enabled) => update.mutate({ id: skill.id, patch: { enabled } })}
            />
          </label>
        </div>

        {isImported(skill.source) && (
          <div role="note" style={s.notice}>
            {t("preview.importedNotice")}
          </div>
        )}

        <section>
          <h3 style={s.h3}>{t("preview.bodyLabel")}</h3>
          <div style={s.body}>
            <Markdown>{skill.body}</Markdown>
          </div>
        </section>

        <section>
          <h3 style={s.h3}>{t("preview.versionsTitle")}</h3>
          {versions.isLoading && <Skeleton height={40} />}
          {versions.isError && <span style={s.muted}>{t("preview.versionsError")}</span>}
          {versions.data && versions.data.length === 0 && <span style={s.muted}>{t("preview.versionsEmpty")}</span>}
          {versions.data && versions.data.length > 0 && (
            <ul style={s.versions}>
              {versions.data.map((v) => (
                <li key={v.version} style={s.versionRow}>
                  <span className="mono" style={s.versionNum}>
                    {t("preview.version", { version: v.version })}
                  </span>
                  <span style={s.muted}>
                    {format.dateTime(new Date(v.created_at), { dateStyle: "medium", timeStyle: "short" })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Drawer>
  );
}
