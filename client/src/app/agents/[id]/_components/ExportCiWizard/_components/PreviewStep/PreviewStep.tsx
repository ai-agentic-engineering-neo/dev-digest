/* PreviewStep — step 2: file list + contents of the selected file. Only the workflow is editable;
   the runner bundle is truncated in the DOM (the full file is still installed). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { CiFile } from "@devdigest/shared";
import { RUNNER_PATH, RUNNER_PREVIEW_CHARS, WORKFLOW_PATH } from "../../constants";

export function PreviewStep({
  files,
  selectedPath,
  loading,
  edited,
  contentsOf,
  onSelect,
  onEdit,
}: {
  files: CiFile[];
  selectedPath: string | null;
  loading: boolean;
  edited: boolean;
  contentsOf: (file: CiFile) => string;
  onSelect: (path: string) => void;
  onEdit: (contents: string) => void;
}) {
  const t = useTranslations("ci.exportWizard");
  const selected = files.find((f) => f.path === selectedPath) ?? files[0];
  const body = selected ? contentsOf(selected) : "";
  const isRunner = selected?.path === RUNNER_PATH;
  const mono: React.CSSProperties = {
    fontFamily: "var(--font-mono, monospace)",
    fontSize: 12,
    background: "var(--bg-surface)",
    border: "1px solid var(--border)",
    borderRadius: 8,
    padding: 12,
    margin: 0,
    width: "100%",
    minHeight: 280,
    boxSizing: "border-box",
  };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "260px 1fr", gap: 16 }}>
      <div>
        <div style={{ fontSize: 11, letterSpacing: "0.05em", color: "var(--text-muted)", marginBottom: 8 }}>
          {t("filesToCreate")}
        </div>
        {loading && <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{t("generating")}</div>}
        <div style={{ display: "grid", gap: 4 }}>
          {files.map((f) => (
            <button
              key={f.path}
              type="button"
              aria-current={f.path === selected?.path}
              onClick={() => onSelect(f.path)}
              className="mono"
              style={{
                textAlign: "left",
                fontSize: 12,
                padding: "6px 8px",
                borderRadius: 6,
                wordBreak: "break-all",
                background: f.path === selected?.path ? "var(--bg-hover)" : "transparent",
                border: "1px solid transparent",
                color: "var(--text-primary)",
              }}
            >
              {f.path}
            </button>
          ))}
        </div>
      </div>
      <div style={{ minWidth: 0 }}>
        {selected && (
          <>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
              <span className="mono" style={{ fontSize: 12.5 }}>
                {selected.path}
              </span>
              <Badge color={selected.editable ? "var(--accent)" : "var(--text-muted)"}>
                {selected.editable ? t("editable") : t("readOnly")}
              </Badge>
            </div>
            {selected.editable && selected.path === WORKFLOW_PATH ? (
              <>
                <textarea
                  aria-label={t("workflowAria")}
                  value={body}
                  onChange={(e) => onEdit(e.target.value)}
                  spellCheck={false}
                  style={{ ...mono, resize: "vertical", color: "var(--text-primary)" }}
                />
                {edited && (
                  <div role="status" style={{ fontSize: 12.5, color: "var(--warn)", marginTop: 8 }}>
                    {t("editedNotice")}
                  </div>
                )}
              </>
            ) : (
              <>
                {isRunner && (
                  <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginBottom: 6 }}>
                    {t("bundleSize", { size: Math.round(body.length / 1024) })}
                  </div>
                )}
                <pre style={{ ...mono, overflow: "auto", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
                  {isRunner ? body.slice(0, RUNNER_PREVIEW_CHARS) : body}
                </pre>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
