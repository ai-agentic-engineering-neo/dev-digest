/* SkillPreviewDrawer — read-only preview of one skill (meta + rendered body),
   with the enabled toggle, Edit (→ /skills/:id) and Delete. */
"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, Drawer, Icon, Markdown, Toggle } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { SkillTypeBadge } from "@/components/skill-type-badge";
import { useDeleteSkill, useUpdateSkill } from "@/lib/hooks/skills";
import { SkillSourceLabel } from "../SkillCard";
import { isImportedSkill } from "@/lib/skills";
import { PREVIEW_DRAWER_WIDTH } from "./constants";

export function SkillPreviewDrawer({ skill, onClose }: { skill: Skill; onClose: () => void }) {
  const t = useTranslations("skills");
  const router = useRouter();
  const update = useUpdateSkill();
  const del = useDeleteSkill();
  const imported = isImportedSkill(skill);

  const onDelete = () => {
    if (!window.confirm(t("preview.deleteConfirm", { name: skill.name }))) return;
    del.mutate(skill.id, { onSuccess: onClose });
  };

  return (
    <Drawer
      width={PREVIEW_DRAWER_WIDTH}
      onClose={onClose}
      title={<span className="font-mono">{skill.name}</span>}
      subtitle={
        <span className="mt-1 flex items-center gap-2">
          <SkillTypeBadge type={skill.type} />
          <SkillSourceLabel source={skill.source} />
          <Badge mono>{t("preview.version", { version: skill.version })}</Badge>
        </span>
      }
      footer={
        <div className="flex items-center gap-2">
          <Button kind="danger" size="sm" icon="Trash" onClick={onDelete} loading={del.isPending}>
            {t("preview.delete")}
          </Button>
          <div className="ml-auto">
            <Button kind="primary" size="sm" icon="Edit" onClick={() => router.push(`/skills/${skill.id}`)}>
              {t("preview.edit")}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <label className="flex items-center gap-3 text-[13px] font-medium text-text-primary">
          <Toggle on={skill.enabled} onChange={(enabled) => update.mutate({ id: skill.id, patch: { enabled } })} />
          {skill.enabled ? t("preview.enabled") : t("preview.disabled")}
        </label>

        {imported && (
          <div className="flex items-start gap-2.5 rounded-lg border border-warn bg-warn-bg p-3 text-[12.5px] text-text-secondary">
            <Icon.AlertTriangle size={15} className="mt-px shrink-0 text-warn" />
            <span>{t("preview.importedNotice")}</span>
          </div>
        )}

        <section>
          <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-text-muted">
            {t("preview.description")}
          </h3>
          <p className="text-[13px] leading-relaxed text-text-primary">{skill.description}</p>
        </section>

        <section>
          <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-text-muted">{t("preview.body")}</h3>
          <div className="rounded-lg border border-border bg-bg-elevated p-4 text-[13px]">
            <Markdown>{skill.body}</Markdown>
          </div>
        </section>
      </div>
    </Drawer>
  );
}
