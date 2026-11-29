/* ConventionCard — one extracted convention: the rule (editable inline), category and status
   tags, the evidence, model confidence, and Accept / Reject (clicking the active one resets
   the card to pending). Presentational: the view owns the mutations. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, ProgressBar } from "@devdigest/ui";
import type { ConventionCandidate, ConventionStatus } from "@devdigest/shared";
import { EvidenceBlock } from "./_components/EvidenceBlock";
import { CONVENTION_RULE_MAX } from "./constants";
import { confidenceColor, confidencePct, nextStatus, ruleError, type ReviewDecision } from "./helpers";
import { STATUS_TAG, s } from "./styles";

export function ConventionCard({
  convention: c,
  onSetStatus,
  onSaveRule,
}: {
  convention: ConventionCandidate;
  onSetStatus: (status: ConventionStatus) => void;
  /** Resolves when saved; the editor stays open (with the text) when it rejects. */
  onSaveRule: (rule: string) => Promise<unknown>;
}) {
  const t = useTranslations("conventions");
  const [editing, setEditing] = React.useState(false);
  const [text, setText] = React.useState(c.rule);
  const [saving, setSaving] = React.useState(false);

  const error = editing ? ruleError(text) : null;
  const errorText =
    error?.kind === "required"
      ? t("card.required")
      : error?.kind === "tooLong"
        ? t("card.tooLong", { count: error.count, max: error.max })
        : null;
  const pct = confidencePct(c.confidence);

  const startEdit = () => {
    setText(c.rule);
    setEditing(true);
  };

  const save = async () => {
    if (error) return;
    const rule = text.trim();
    if (rule === c.rule) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await onSaveRule(rule);
      setEditing(false);
    } catch {
      // The mutation rolls back and raises a toast; keep the text so the user can retry.
    } finally {
      setSaving(false);
    }
  };

  const decide = (clicked: ReviewDecision) => onSetStatus(nextStatus(c.status, clicked));

  return (
    <article style={s.card} data-testid="convention-card" data-status={c.status}>
      {(c.category || c.status !== "pending") && (
        <div style={s.tags}>
          {c.category && <Badge mono>{c.category}</Badge>}
          {c.status !== "pending" && (
            <Badge
              color={STATUS_TAG[c.status].color}
              bg={STATUS_TAG[c.status].bg}
              icon={c.status === "accepted" ? "Check" : "X"}
            >
              {c.status === "accepted" ? t("card.accepted") : t("card.rejected")}
            </Badge>
          )}
        </div>
      )}

      {editing ? (
        <div style={s.editor}>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label={t("card.ruleLabel")}
            rows={3}
            style={s.textarea}
            autoFocus
          />
          <div style={s.editorFoot}>
            {errorText && (
              <span role="alert" style={s.error}>
                {errorText}
              </span>
            )}
            <span className="tnum" style={s.counter(text.trim().length > CONVENTION_RULE_MAX)}>
              {text.trim().length}/{CONVENTION_RULE_MAX}
            </span>
            <Button kind="ghost" size="sm" onClick={() => setEditing(false)} disabled={saving}>
              {t("card.cancel")}
            </Button>
            <Button kind="primary" size="sm" icon="Check" onClick={save} disabled={!!error || saving}>
              {saving ? t("card.saving") : t("card.save")}
            </Button>
          </div>
        </div>
      ) : (
        <div style={s.ruleRow}>
          <p style={s.rule}>{c.rule}</p>
          <Button kind="tertiary" size="sm" icon="Edit" onClick={startEdit}>
            {t("card.edit")}
          </Button>
        </div>
      )}

      <EvidenceBlock
        path={c.evidence_path}
        startLine={c.evidence_start_line}
        endLine={c.evidence_end_line}
        url={c.evidence_url}
        snippet={c.evidence_snippet}
      />

      <div style={s.footer}>
        <div style={s.confidence}>
          <span style={s.confidenceLabel}>{t("card.confidence")}</span>
          <div
            style={s.confidenceBar}
            role="meter"
            aria-label={t("card.confidence")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <ProgressBar value={pct} color={confidenceColor(c.confidence)} />
          </div>
          <span className="mono tnum" style={s.confidenceValue}>
            {t("card.confidenceValue", { pct })}
          </span>
        </div>
        <div style={s.actions}>
          <Button
            kind={c.status === "rejected" ? "danger" : "ghost"}
            size="sm"
            icon="X"
            aria-pressed={c.status === "rejected"}
            onClick={() => decide("rejected")}
          >
            {t("card.reject")}
          </Button>
          <Button
            kind={c.status === "accepted" ? "primary" : "secondary"}
            size="sm"
            icon="Check"
            aria-pressed={c.status === "accepted"}
            onClick={() => decide("accepted")}
          >
            {t("card.accept")}
          </Button>
        </div>
      </div>
    </article>
  );
}
