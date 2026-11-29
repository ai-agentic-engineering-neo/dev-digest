/* ConventionCard — one convention candidate: editable rule text, grounding
   evidence (path:a-b + copyable snippet), confidence, and accept/reject.
   Spec: client/specs/2026-11-28-conventions-ui.md § ConventionCard/. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ConfidenceNum, Icon, ProgressBar, TextInput } from "@devdigest/ui";
import type { ConventionCandidate, ConventionStatus } from "@devdigest/shared";
import { useUpdateConvention } from "@/lib/hooks/conventions";
import { s } from "./styles";

// Same thresholds as ConfidenceNum (src/vendor/ui/primitives/ConfidenceNum.tsx);
// duplicated here since ConfidenceNum doesn't export them.
function confidenceColor(confidence: number): string {
  const pct = Math.round(confidence * 100);
  return pct >= 85 ? "var(--ok)" : pct >= 65 ? "var(--warn)" : "var(--text-muted)";
}

export function ConventionCard({
  repoId,
  candidate,
}: {
  repoId: string;
  candidate: ConventionCandidate;
}) {
  const t = useTranslations("conventions");
  const update = useUpdateConvention(repoId);
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(candidate.rule);
  const [copied, setCopied] = React.useState(false);

  // Keep the edit draft in sync with the server value when not actively editing.
  React.useEffect(() => {
    if (!editing) setDraft(candidate.rule);
  }, [candidate.rule, editing]);

  const borderColor =
    candidate.status === "accepted" ? "var(--ok)" : candidate.status === "rejected" ? "var(--border)" : "var(--border)";

  const setStatus = (status: ConventionStatus) => {
    update.mutate({ conventionId: candidate.id, patch: { status } });
  };

  const startEdit = () => {
    setDraft(candidate.rule);
    setEditing(true);
  };

  const cancelEdit = () => {
    setDraft(candidate.rule);
    setEditing(false);
  };

  const saveEdit = () => {
    update.mutate({ conventionId: candidate.id, patch: { rule: draft } });
    setEditing(false);
  };

  const copy = () => {
    void navigator.clipboard?.writeText(candidate.evidence_snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  const range = `${candidate.evidence_path}:${candidate.evidence_start_line}-${candidate.evidence_end_line}`;
  const pct = Math.round(candidate.confidence * 100);

  return (
    <div style={s.card(borderColor, candidate.status === "rejected")}>
      {editing ? (
        <div style={s.editRow}>
          <TextInput value={draft} onChange={setDraft} aria-label={t("card.edit")} />
          <div style={s.editActions}>
            <Button kind="secondary" size="sm" onClick={cancelEdit}>
              {t("card.cancel")}
            </Button>
            <Button kind="primary" size="sm" icon="Check" onClick={saveEdit} disabled={draft.trim() === ""}>
              {t("card.save")}
            </Button>
          </div>
        </div>
      ) : (
        <div style={s.ruleRow}>
          <div style={s.rule}>{candidate.rule}</div>
          <button
            type="button"
            title={t("card.edit")}
            aria-label={t("card.edit")}
            onClick={startEdit}
            style={s.iconBtn}
          >
            <Icon.Edit size={13} />
          </button>
        </div>
      )}

      <div style={s.evidence}>
        <div style={s.evidenceHead}>
          <span className="mono" style={s.evidencePath}>
            {range}
          </span>
          <button
            type="button"
            title={copied ? t("card.copied") : t("card.copy")}
            aria-label={copied ? t("card.copied") : t("card.copy")}
            onClick={copy}
            style={s.iconBtn}
          >
            {copied ? <Icon.Check size={12} /> : <Icon.Copy size={12} />}
          </button>
        </div>
        <pre className="mono" style={s.pre}>
          {candidate.evidence_snippet}
        </pre>
      </div>

      <div style={s.footer}>
        <div style={s.confidence}>
          <ProgressBar value={pct} color={confidenceColor(candidate.confidence)} />
          <ConfidenceNum value={candidate.confidence} />
        </div>
        <div style={s.actions}>
          <Button
            kind={candidate.status === "accepted" ? "primary" : "secondary"}
            size="sm"
            icon="Check"
            onClick={() => setStatus("accepted")}
          >
            {candidate.status === "accepted" ? t("card.accepted") : t("card.accept")}
          </Button>
          <Button
            kind={candidate.status === "rejected" ? "danger" : "secondary"}
            size="sm"
            icon="X"
            onClick={() => setStatus("rejected")}
          >
            {candidate.status === "rejected" ? t("card.rejected") : t("card.reject")}
          </Button>
        </div>
      </div>
    </div>
  );
}
