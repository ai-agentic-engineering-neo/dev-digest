/* SkillImportDialog — two-step import:
     step 1: user picks a .md file → we POST /skills/import/preview (NO DB write)
     step 2: show the parsed fields + warnings → user confirms → save
   The dialog hard-blocks archive uploads client-side so the preview endpoint's
   rejection is a defence in depth, not the user's first signal. */
"use client";

import React from "react";
import { Button, FormField, Modal, SelectInput, Textarea, TextInput } from "@devdigest/ui";
import type { SkillType } from "@devdigest/shared";
import {
  useCreateSkill,
  useImportSkillPreview,
  type SkillImportPreview,
} from "../../../../lib/hooks/skills";

const TYPE_OPTIONS: { value: SkillType; label: string }[] = [
  { value: "rubric", label: "Rubric" },
  { value: "convention", label: "Convention" },
  { value: "security", label: "Security" },
  { value: "custom", label: "Custom" },
];

const ACCEPT = ".md,.markdown,text/markdown";

export function SkillImportDialog({ onClose, onSaved }: { onClose: () => void; onSaved?: () => void }) {
  const preview = useImportSkillPreview();
  const create = useCreateSkill();

  const [filename, setFilename] = React.useState<string | null>(null);
  const [parsed, setParsed] = React.useState<SkillImportPreview | null>(null);
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [type, setType] = React.useState<SkillType>("custom");
  const [body, setBody] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);

  const onFile = async (file: File) => {
    setErr(null);
    const n = file.name.toLowerCase();
    if (!n.endsWith(".md") && !n.endsWith(".markdown")) {
      // Archives would need server-side unpacking + a strict allow-list that
      // never reads executables. That path is tracked; until then we reject
      // here so the UX fails fast and the user knows why.
      setErr("Only .md / .markdown files are supported. Archive support is coming later.");
      return;
    }
    const content = await file.text();
    try {
      const result = await preview.mutateAsync({ filename: file.name, content });
      setFilename(file.name);
      setParsed(result);
      setName(result.parsed.name);
      setDescription(result.parsed.description);
      setType(result.parsed.type);
      setBody(result.parsed.body);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const save = async () => {
    setErr(null);
    if (!name.trim() || !body.trim()) {
      setErr("Name and body are required");
      return;
    }
    try {
      await create.mutateAsync({
        name: name.trim(),
        description: description.trim(),
        type,
        body,
        source: parsed?.source ?? "extracted",
      });
      onSaved?.();
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <Modal
      width={720}
      title="Import skill"
      subtitle="Upload a .md file. Imports are previewed first — nothing is saved until you confirm. A third-party skill becomes external instructions inside the agent's prompt; review the body before enabling it."
      onClose={onClose}
      footer={
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <Button kind="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            kind="primary"
            icon="Check"
            onClick={save}
            disabled={!parsed || create.isPending}
          >
            {create.isPending ? "Saving…" : "Save imported skill"}
          </Button>
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: 20 }}>
        {!parsed && (
          <FormField
            label="Markdown file"
            hint="Optional YAML frontmatter (name, description, type) is parsed and pre-fills the form below. Executables inside archives would be ignored, never run."
          >
            <input
              type="file"
              accept={ACCEPT}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onFile(f);
              }}
              style={{ fontSize: 13 }}
            />
            {preview.isPending && (
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
                Parsing preview…
              </div>
            )}
          </FormField>
        )}

        {parsed && (
          <>
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 7,
                background: "var(--bg-hover)",
                border: "1px solid var(--border)",
                fontSize: 12,
                color: "var(--text-secondary)",
              }}
            >
              Previewing <strong>{filename}</strong>. The body will be injected as data
              into every linked agent's prompt — nothing is executed. Review and confirm below.
            </div>

            {parsed.warnings.length > 0 && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 7,
                  background: "var(--warn-bg)",
                  color: "var(--warn)",
                  fontSize: 12,
                  lineHeight: 1.5,
                }}
              >
                {parsed.warnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            )}

            {parsed.skippedFiles.length > 0 && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 7,
                  background: "var(--bg-hover)",
                  fontSize: 12,
                }}
              >
                <strong>Skipped (never read):</strong>
                <ul style={{ margin: "6px 0 0 18px" }}>
                  {parsed.skippedFiles.map((f) => (
                    <li key={f} className="mono">
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <FormField label="Name" required>
              <TextInput value={name} onChange={setName} />
            </FormField>
            <FormField
              label="Description"
              hint="This is the skill's interface — write it as a directive the agent should follow."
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
            <FormField label="Body (Markdown)">
              <Textarea value={body} onChange={setBody} rows={12} mono />
            </FormField>
          </>
        )}

        {err && <div style={{ color: "var(--crit)", fontSize: 13 }}>{err}</div>}
      </div>
    </Modal>
  );
}
