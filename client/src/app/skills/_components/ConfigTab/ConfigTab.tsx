"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, FormField, SelectInput, TextInput, Toggle } from "@devdigest/ui";
import type { Skill, SkillType } from "@devdigest/shared";
import { SKILL_TYPES } from "@/components/skill-type-badge";
import { ApiError } from "@/lib/api";
import { useCreateSkill, useDeleteSkill, useSkillTokens, useUpdateSkill } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { ConfirmDialog } from "../ConfirmDialog";
import { isValidSkill, SKILL_LIMITS } from "../skill-limits";
import { SkillBodyEditor } from "./_components/SkillBodyEditor";
import { EMPTY_SKILL } from "./constants";
import {
  commitDraft,
  discardDraft,
  editDraft,
  NEW_SKILL_DRAFT,
  useSkillDraft,
  type SkillDraft,
} from "./draft-store";
import { changedFields } from "./helpers";
import { s } from "./styles";

/** The skill form: edits `skill`, or creates one when it is omitted. */
export function ConfigTab({ skill }: { skill?: Skill }) {
  const t = useTranslations("skills");
  const toast = useToast();
  const router = useRouter();
  const create = useCreateSkill();
  const update = useUpdateSkill();
  const del = useDeleteSkill();
  const [confirmingDelete, setConfirmingDelete] = React.useState(false);

  const mounted = React.useRef(true);
  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const saved = skill
    ? {
        name: skill.name,
        description: skill.description,
        type: skill.type,
        body: skill.body,
        enabled: skill.enabled,
      }
    : EMPTY_SKILL;
  const draftKey = skill?.id ?? NEW_SKILL_DRAFT;
  const draft = useSkillDraft(draftKey);
  const values = { ...saved, ...draft };
  const note = draft.note ?? "";
  const changes = changedFields(saved, draft);
  const dirty = Object.keys(changes).length > 0;
  const bodyChanged = changes.body !== undefined;
  const saving = create.isPending || update.isPending;
  const canSave = !saving && isValidSkill(values) && (!skill || dirty);
  // Only a changed body makes a new version, so the note hides when the pending edit would not.
  const savingSnapshots = !dirty || bodyChanged;
  const tokens = useSkillTokens(values.body);

  const error = create.error ?? update.error;
  const nameTaken = error instanceof ApiError && error.code === "skill_name_taken";

  const edit = (patch: SkillDraft) => {
    if (patch.name !== undefined && nameTaken) {
      create.reset();
      update.reset();
    }
    editDraft(draftKey, saved, patch);
  };

  // Failures reach the user through the global mutation error toast; the draft stays.
  const save = () => {
    const submitted: SkillDraft = { ...draft };
    if (!skill) {
      create.mutateAsync({ ...values, name: values.name.trim() }).then(
        (created) => {
          discardDraft(draftKey);
          toast.success(t("config.saved", { version: created.version }));
          if (mounted.current) router.push(`/skills/${created.id}`);
        },
        () => {},
      );
      return;
    }
    const patch = {
      ...changes,
      ...(changes.name !== undefined ? { name: changes.name.trim() } : {}),
      ...(bodyChanged && note.trim() ? { note: note.trim() } : {}),
    };
    update.mutateAsync({ id: skill.id, patch }).then(
      (next) => {
        commitDraft(draftKey, submitted);
        toast.success(t("config.saved", { version: next.version }));
      },
      () => {},
    );
  };

  const cancel = () => {
    discardDraft(draftKey);
    create.reset();
    update.reset();
    if (!skill) router.push("/skills");
  };

  const remove = (id: string) =>
    del.mutate(id, {
      onSuccess: () => {
        discardDraft(id);
        toast.success(t("config.deleted"));
        router.push("/skills");
      },
    });

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{skill ? t("config.title") : t("config.newTitle")}</h2>
        {skill && <Badge icon="GitCommit">{t("preview.version", { version: skill.version })}</Badge>}
        <label style={s.enabledLabel}>
          {t("config.enabled")}
          <Toggle on={values.enabled} onChange={(enabled) => edit({ enabled })} size={16} />
        </label>
      </div>
      <FormField label={t("config.name")} required>
        <TextInput
          value={values.name}
          onChange={(name) => edit({ name })}
          placeholder={t("config.namePlaceholder")}
          aria-label={t("config.name")}
          aria-invalid={nameTaken || undefined}
          maxLength={SKILL_LIMITS.name}
          mono
        />
        {nameTaken && (
          <div role="alert" style={s.error}>
            {t("config.nameTaken")}
          </div>
        )}
      </FormField>
      <FormField label={t("config.description")} hint={t("config.descriptionHint")}>
        <TextInput
          value={values.description}
          onChange={(description) => edit({ description })}
          placeholder={t("config.descriptionPlaceholder")}
          aria-label={t("config.description")}
          maxLength={SKILL_LIMITS.description}
        />
      </FormField>
      <FormField label={t("config.type")}>
        <SelectInput
          value={values.type}
          onChange={(type) => edit({ type: type as SkillType })}
          options={SKILL_TYPES.map((v) => ({ value: v, label: t(`listItem.type.${v}`) }))}
        />
      </FormField>
      <FormField label={t("config.body")} required hint={t("config.bodyHint")}>
        <SkillBodyEditor
          name={values.name}
          value={values.body}
          onChange={(body) => edit({ body })}
          unsaved={bodyChanged}
          tokens={tokens}
          maxLength={SKILL_LIMITS.body}
        />
      </FormField>
      {skill && bodyChanged && (
        <FormField label={t("config.note")} hint={t("config.noteHint")}>
          <TextInput
            value={note}
            onChange={(next) => edit({ note: next })}
            placeholder={t("config.notePlaceholder")}
            aria-label={t("config.note")}
            maxLength={SKILL_LIMITS.note}
          />
        </FormField>
      )}
      <div style={s.actions}>
        <Button kind="primary" icon="Check" onClick={save} disabled={!canSave}>
          {saving ? t("config.saving") : t("config.save")}
        </Button>
        <Button kind="ghost" onClick={cancel} disabled={saving || (!!skill && !dirty)}>
          {t("config.cancel")}
        </Button>
        {skill && savingSnapshots && (
          <span style={s.snapshot}>
            {t.rich("config.snapshotNote", {
              next: skill.version + 1,
              version: (chunks) => <b style={s.snapshotVersion}>{chunks}</b>,
            })}
          </span>
        )}
      </div>
      {skill && (
        <div style={s.danger}>
          <div style={s.dangerText}>
            <div style={s.dangerTitle}>{t("config.delete")}</div>
            <div style={s.dangerHint}>{t("config.deleteHint")}</div>
          </div>
          <Button
            kind="danger"
            size="sm"
            icon="Trash"
            aria-label={t("config.delete")}
            onClick={() => setConfirmingDelete(true)}
          >
            {t("config.deleteAction")}
          </Button>
        </div>
      )}
      {skill && confirmingDelete && (
        <ConfirmDialog
          danger
          title={t("config.deleteTitle")}
          body={t("config.deleteBody", { name: skill.name })}
          confirmLabel={t("config.deleteConfirm")}
          cancelLabel={t("config.cancel")}
          pending={del.isPending}
          onConfirm={() => remove(skill.id)}
          onClose={() => setConfirmingDelete(false)}
        />
      )}
    </div>
  );
}
