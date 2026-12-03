/* SkillEditorDialog — create OR edit a skill. The description's helper text
   tells authors the field doubles as the skill's interface: future agents see
   it listed, so it must be written as a directive, not a description. */
"use client";

import React from "react";
import {
  Button,
  FormField,
  Modal,
  SelectInput,
  Textarea,
  TextInput,
} from "@devdigest/ui";
import type { Skill, SkillType } from "@devdigest/shared";
import {
  useCreateSkill,
  useUpdateSkill,
  type CreateSkillInput,
} from "../../../../lib/hooks/skills";

const TYPE_OPTIONS: { value: SkillType; label: string }[] = [
  { value: "rubric", label: "Rubric" },
  { value: "convention", label: "Convention" },
  { value: "security", label: "Security" },
  { value: "custom", label: "Custom" },
];

export interface SkillEditorInitial {
  name?: string;
  description?: string;
  type?: SkillType;
  body?: string;
  // Non-manual sources are passed through from the import flow so the record's
  // provenance ('extracted', 'community'…) is preserved on first save.
  source?: CreateSkillInput["source"];
}

export function SkillEditorDialog({
  mode,
  skill,
  initial,
  onClose,
  onSaved,
}: {
  mode: "create" | "edit";
  skill?: Skill;
  initial?: SkillEditorInitial;
  onClose: () => void;
  onSaved?: (saved: Skill) => void;
}) {
  const [name, setName] = React.useState(initial?.name ?? skill?.name ?? "");
  const [description, setDescription] = React.useState(
    initial?.description ?? skill?.description ?? "",
  );
  const [type, setType] = React.useState<SkillType>(
    initial?.type ?? (skill?.type as SkillType | undefined) ?? "custom",
  );
  const [body, setBody] = React.useState(initial?.body ?? skill?.body ?? "");
  const [err, setErr] = React.useState<string | null>(null);

  const create = useCreateSkill();
  const update = useUpdateSkill();
  const pending = create.isPending || update.isPending;

  const submit = async () => {
    setErr(null);
    const trimmed = name.trim();
    if (!trimmed) return setErr("Name is required");
    if (!body.trim()) return setErr("Body is required");
    try {
      if (mode === "create") {
        const saved = await create.mutateAsync({
          name: trimmed,
          description: description.trim(),
          type,
          body,
          ...(initial?.source ? { source: initial.source } : {}),
        });
        onSaved?.(saved);
      } else if (skill) {
        const saved = await update.mutateAsync({
          id: skill.id,
          patch: { name: trimmed, description: description.trim(), type, body },
        });
        onSaved?.(saved);
      }
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <Modal
      width={720}
      title={mode === "create" ? "Create skill" : `Edit skill — ${skill?.name ?? ""}`}
      subtitle={
        mode === "create"
          ? "A skill is a reusable rule block. Agents attach skills in order and the enabled ones are appended to the system prompt."
          : "Saving a changed body creates a new immutable version."
      }
      onClose={onClose}
      footer={
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <Button kind="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button kind="primary" icon="Check" onClick={submit} disabled={pending}>
            {pending ? "Saving…" : mode === "create" ? "Create skill" : "Save changes"}
          </Button>
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: 20 }}>
        <FormField label="Name" required>
          <TextInput
            value={name}
            onChange={setName}
            placeholder="pr-quality-rubric"
          />
        </FormField>
        <FormField
          label="Description"
          hint="This is the skill's interface — write it as a directive the agent should follow (e.g. “Flag tests that assert only the happy path”), not as a free-form summary."
        >
          <TextInput
            value={description}
            onChange={setDescription}
            placeholder="Flag …"
          />
        </FormField>
        <FormField label="Type">
          <SelectInput
            value={type}
            onChange={(v) => setType(v as SkillType)}
            options={TYPE_OPTIONS}
          />
        </FormField>
        <FormField
          label="Body (Markdown)"
          hint="Appended to every linked agent's prompt as a block, in the order configured for that agent."
        >
          <Textarea value={body} onChange={setBody} rows={12} mono />
        </FormField>
        {err && (
          <div style={{ color: "var(--crit)", fontSize: 13 }}>{err}</div>
        )}
      </div>
    </Modal>
  );
}
