/* InlineEditableHeading — click, focus, or press Enter on the italic heading to
   edit the rule in place. Enter saves, Esc cancels. Hover shows a pencil cue.
   Textarea if the rule is long; input otherwise. */
"use client";

import React from "react";
import { Button, Icon } from "@devdigest/ui";

const LONG_RULE_CHARS = 90;

export function InlineEditableHeading({
  value,
  onSave,
  saving,
  saveLabel,
  cancelLabel,
  editHint,
}: {
  value: string;
  onSave: (next: string) => Promise<void> | void;
  saving?: boolean;
  saveLabel: string;
  cancelLabel: string;
  editHint: string;
}) {
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  const [hover, setHover] = React.useState(false);
  const inputRef = React.useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  React.useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const beginEdit = React.useCallback(() => {
    setDraft(value);
    setEditing(true);
  }, [value]);

  const commit = React.useCallback(async () => {
    const next = draft.trim();
    if (!next) {
      setEditing(false);
      setDraft(value);
      return;
    }
    if (next === value) {
      setEditing(false);
      return;
    }
    await onSave(next);
    setEditing(false);
  }, [draft, value, onSave]);

  const cancel = React.useCallback(() => {
    setDraft(value);
    setEditing(false);
  }, [value]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      cancel();
      return;
    }
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey || !(e.target as HTMLElement).tagName.includes("TEXTAREA"))) {
      e.preventDefault();
      void commit();
    }
  };

  if (editing) {
    const isLong = value.length > LONG_RULE_CHARS || draft.length > LONG_RULE_CHARS;
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
        {isLong ? (
          <textarea
            ref={(n) => {
              inputRef.current = n;
            }}
            value={draft}
            rows={3}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKey}
            disabled={saving}
            style={{
              width: "100%",
              resize: "vertical",
              padding: "8px 10px",
              borderRadius: 7,
              border: "1px solid var(--accent)",
              background: "var(--bg-elevated)",
              color: "var(--text-primary)",
              fontSize: 15,
              fontStyle: "italic",
              fontWeight: 600,
              lineHeight: 1.45,
              outline: "none",
            }}
          />
        ) : (
          <input
            ref={(n) => {
              inputRef.current = n;
            }}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKey}
            disabled={saving}
            style={{
              width: "100%",
              padding: "8px 10px",
              borderRadius: 7,
              border: "1px solid var(--accent)",
              background: "var(--bg-elevated)",
              color: "var(--text-primary)",
              fontSize: 15,
              fontStyle: "italic",
              fontWeight: 600,
              outline: "none",
            }}
          />
        )}
        <div style={{ display: "flex", gap: 8 }}>
          <Button kind="primary" size="sm" onClick={commit} loading={saving}>
            {saveLabel}
          </Button>
          <Button kind="ghost" size="sm" onClick={cancel} disabled={saving}>
            {cancelLabel}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={beginEdit}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      title={editHint}
      style={{
        appearance: "none",
        background: "transparent",
        border: "none",
        padding: 0,
        textAlign: "left",
        cursor: "text",
        color: "var(--text-primary)",
        fontSize: 15,
        fontStyle: "italic",
        fontWeight: 600,
        lineHeight: 1.4,
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
      }}
    >
      <span>{value}</span>
      {hover && <Icon.Edit size={13} />}
    </button>
  );
}
