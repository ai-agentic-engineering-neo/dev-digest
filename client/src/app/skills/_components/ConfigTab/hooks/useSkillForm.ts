"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { Skill } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useCreateSkill, useUpdateSkill } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import {
  commitDraft,
  discardDraft,
  editDraft,
  NEW_SKILL_DRAFT,
  useSkillDraft,
  type SkillDraft,
} from "@/app/skills/_components/skill-draft";
import { isValidSkill } from "@/app/skills/_components/skill-limits";
import { EMPTY_SKILL } from "../constants";
import { buildSkillPatch, changedFields } from "../helpers";

/** State and actions of the skill form: edits `skill`, or creates one when it is omitted. */
export function useSkillForm(skill?: Skill) {
  const t = useTranslations("skills");
  const toast = useToast();
  const router = useRouter();
  const create = useCreateSkill();
  const update = useUpdateSkill();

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
    update.mutateAsync({ id: skill.id, patch: buildSkillPatch(changes, note) }).then(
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

  return {
    values,
    note,
    dirty,
    bodyChanged,
    saving,
    canSave,
    savingSnapshots,
    nameTaken,
    edit,
    save,
    cancel,
  };
}
