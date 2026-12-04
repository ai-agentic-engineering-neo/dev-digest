/* ConventionCard — one extracted convention: the rule (click to edit), its
   evidence (file path, a link to the file on GitHub when the repo is known,
   + verbatim snippet, copyable), a confidence bar, an
   Accept toggle (click again to unaccept) and Reject, which discards it. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, IconBtn, MonoLink, ProgressBar, Textarea } from "@devdigest/ui";
import type { ConventionCandidate, UpdateConventionInput } from "@devdigest/shared";
import { COPIED_MS } from "./constants";
import { confidenceColor, toPercent } from "./helpers";
import { s } from "./styles";

export function ConventionCard({
  candidate,
  evidenceHref,
  onChange,
  onReject,
}: {
  candidate: ConventionCandidate;
  /** The evidence file on GitHub; without it the path is plain text. */
  evidenceHref?: string;
  onChange: (patch: UpdateConventionInput) => void;
  /** Discard the candidate. */
  onReject: () => void;
}) {
  const t = useTranslations("conventions.card");
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(candidate.rule);
  const [copied, setCopied] = React.useState(false);
  const copiedTimer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pct = toPercent(candidate.confidence);

  // Don't let a pending "copied" reset fire after the card unmounts (e.g. a re-scan).
  React.useEffect(() => () => clearTimeout(copiedTimer.current), []);

  const startEdit = () => {
    setDraft(candidate.rule);
    setEditing(true);
  };

  const saveRule = () => {
    const rule = draft.trim();
    if (rule && rule !== candidate.rule) onChange({ rule });
    setEditing(false);
  };

  const copy = () => {
    void navigator.clipboard?.writeText(candidate.evidence_snippet);
    setCopied(true);
    clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), COPIED_MS);
  };

  return (
    <article style={s.card(candidate.accepted)} aria-label={candidate.rule}>
      <div style={s.main}>
        {editing ? (
          <div style={s.editor}>
            <Textarea value={draft} onChange={setDraft} rows={2} />
            <div style={s.editorActions}>
              <Button kind="primary" size="sm" onClick={saveRule} disabled={!draft.trim()}>
                {t("save")}
              </Button>
              <Button kind="ghost" size="sm" onClick={() => setEditing(false)}>
                {t("cancel")}
              </Button>
            </div>
          </div>
        ) : (
          <div style={s.ruleRow}>
            <h3 style={s.rule}>{candidate.rule}</h3>
            <IconBtn icon="Edit" label={t("editRule")} onClick={startEdit} />
          </div>
        )}

        <div style={s.evidence}>
          <div style={s.evidenceHead}>
            <span className="mono" style={s.path}>
              {evidenceHref ? (
                <MonoLink href={evidenceHref}>{candidate.evidence_path}</MonoLink>
              ) : (
                candidate.evidence_path
              )}
            </span>
            <IconBtn icon={copied ? "Check" : "Copy"} label={copied ? t("copied") : t("copy")} onClick={copy} />
          </div>
          <pre className="mono" style={s.snippet}>
            {candidate.evidence_snippet}
          </pre>
        </div>

        <div style={s.confidence}>
          <span>{t("confidence")}</span>
          <div style={s.bar}>
            <ProgressBar value={pct} color={confidenceColor(candidate.confidence)} height={5} />
          </div>
          <span className="mono tnum">{pct}%</span>
        </div>
      </div>

      <div style={s.actions}>
        <Button
          kind={candidate.accepted ? "primary" : "secondary"}
          icon="Check"
          full
          aria-pressed={candidate.accepted}
          onClick={() => onChange({ accepted: !candidate.accepted })}
        >
          {candidate.accepted ? t("accepted") : t("accept")}
        </Button>
        <Button kind="ghost" icon="X" full onClick={onReject}>
          {t("reject")}
        </Button>
      </div>
    </article>
  );
}
