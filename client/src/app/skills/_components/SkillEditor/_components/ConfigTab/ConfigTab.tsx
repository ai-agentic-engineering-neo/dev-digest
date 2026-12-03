/* ConfigTab — inline editable form in the Skill Editor right pane. Mirrors
   the agent ConfigTab shape (controlled state + save button + enabled toggle);
   a config change bumps the server-side skill version (see skills.helpers). */
"use client";

import React from "react";
import {
  Button,
  FormField,
  SelectInput,
  Textarea,
  TextInput,
  Toggle,
} from "@devdigest/ui";
import type { Skill, SkillType } from "@devdigest/shared";
import { useUpdateSkill } from "../../../../../../lib/hooks/skills";
import { useToast } from "../../../../../../lib/toast";
import { TYPE_OPTIONS } from "../../constants";
import { s } from "../../styles";

export function ConfigTab({ skill }: { skill: Skill }) {
  // State lives inside this component; the parent re-mounts us with
  // `key={skill.id}` on selection change (see SkillEditor.tsx), which
  // reinitialises the form from fresh props. A reset-on-`useEffect` would
  // silently drop uncommitted edits when the user clicks another skill.
  const update = useUpdateSkill();
  const toast = useToast();
  const [name, setName] = React.useState(skill.name);
  const [description, setDescription] = React.useState(skill.description);
  const [type, setType] = React.useState<SkillType>(skill.type);
  const [body, setBody] = React.useState(skill.body);
  const [err, setErr] = React.useState<string | null>(null);

  const dirty =
    name !== skill.name ||
    description !== skill.description ||
    type !== skill.type ||
    body !== skill.body;

  const save = async () => {
    setErr(null);
    if (!name.trim() || !body.trim()) {
      setErr("Name and body are required");
      return;
    }
    update.mutate(
      {
        id: skill.id,
        patch: { name: name.trim(), description: description.trim(), type, body },
      },
      {
        onSuccess: (data) => toast.success(`Saved (v${data.version})`),
        onError: (e) => setErr((e as Error).message),
      },
    );
  };

  // Rough token estimate (chars/4) shown next to the body editor — cheap,
  // good-enough proxy; precise tokenizer counts would require a server call.
  const bodyTokens = Math.round(body.length / 4);
  const filename =
    skill.name.replace(/\s+/g, "-").replace(/[^a-zA-Z0-9-_]/g, "").toLowerCase() + ".md";

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", marginBottom: 20 }}>
        <div style={s.sectionTitle}>
          Configuration
          <span
            style={{
              fontSize: 11,
              padding: "2px 7px",
              borderRadius: 4,
              background: "var(--bg-hover)",
              color: "var(--text-muted)",
              fontWeight: 600,
            }}
          >
            v{skill.version}
          </span>
        </div>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>Enabled</span>
          {/* Toggle reads `skill.enabled` directly — if the write fails, the
              server's unchanged truth stays on the UI instead of drifting. */}
          <Toggle
            on={skill.enabled}
            onChange={(v) => update.mutate({ id: skill.id, patch: { enabled: v } })}
            size={16}
          />
        </div>
      </div>

      <FormField label="Name" required>
        <TextInput value={name} onChange={setName} placeholder="pr-quality-rubric" />
      </FormField>
      <FormField
        label="Description"
        hint="This is the skill's interface — write it as a directive the agent should follow (e.g. “Flag tests that assert only the happy path”), not a free-form summary."
      >
        <TextInput value={description} onChange={setDescription} />
      </FormField>
      <FormField label="Type">
        <SelectInput
          value={type}
          onChange={(v) => setType(v as SkillType)}
          options={TYPE_OPTIONS}
        />
      </FormField>
      <FormField
        label={<span>Skill body <span style={{ color: "var(--crit)" }}>*</span></span>}
        hint="Rendered as a numbered block in every linked, enabled agent's system prompt."
      >
        <div style={s.bodyEditorFrame}>
          <div style={s.bodyEditorBar}>
            <span className="mono">{filename}</span>
            {dirty && (
              <span
                style={{
                  padding: "1px 6px",
                  borderRadius: 4,
                  background: "var(--warn-bg)",
                  color: "var(--warn)",
                  fontSize: 11,
                  fontWeight: 600,
                }}
              >
                unsaved
              </span>
            )}
            <span style={{ marginLeft: "auto" }} className="mono">
              {bodyTokens.toLocaleString()} tokens
            </span>
          </div>
          <Textarea value={body} onChange={setBody} rows={18} mono />
        </div>
      </FormField>

      {err && <div style={{ color: "var(--crit)", fontSize: 13, marginBottom: 12 }}>{err}</div>}

      <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
        <Button
          kind="primary"
          icon="Check"
          onClick={save}
          disabled={!dirty || update.isPending}
        >
          {update.isPending ? "Saving…" : "Save skill"}
        </Button>
        {!dirty && (
          <span style={{ fontSize: 12, color: "var(--text-muted)", alignSelf: "center" }}>
            Saved (v{skill.version})
          </span>
        )}
      </div>
    </div>
  );
}
