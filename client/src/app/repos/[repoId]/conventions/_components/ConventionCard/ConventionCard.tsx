"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, IconBtn, ProgressBar, Textarea } from "@devdigest/ui";
import type { ConventionCandidate, UpdateConventionInput } from "@devdigest/shared";
import { formatPercent } from "@/lib/format";
import { githubBlobUrl } from "@/lib/github-urls";
import { RULE_MAX_CHARS, evidenceLabel, nextStatus } from "../../helpers";
import { COPIED_RESET_MS } from "./constants";
import { s } from "./styles";

export function ConventionCard({
  convention,
  repo,
  onUpdate,
}: {
  convention: ConventionCandidate;
  /** Absent while the repo list is loading: the evidence path is then plain text. */
  repo?: { full_name: string; default_branch: string };
  onUpdate: (patch: UpdateConventionInput) => void;
}) {
  const t = useTranslations("conventions");
  const { rule, category, status, confidence, evidence_sha, evidence_path } = convention;
  const accepted = status === "accepted";
  const rejected = status === "rejected";
  const [draft, setDraft] = React.useState<string | null>(null);
  const label = evidenceLabel(convention);
  const percent = formatPercent(confidence);

  return (
    <article style={s.card(status)}>
      <div style={s.head}>
        <div style={s.main}>
          {draft === null ? (
            <div style={s.ruleRow}>
              <p style={s.rule}>{rule}</p>
              <IconBtn icon="Edit" label={t("card.editRule")} size={26} onClick={() => setDraft(rule)} />
            </div>
          ) : (
            <RuleEditor
              draft={draft}
              onChange={setDraft}
              onCancel={() => setDraft(null)}
              onSave={(text) => {
                if (text !== rule) onUpdate({ rule: text });
                setDraft(null);
              }}
            />
          )}
          <div style={s.tags}>
            <Badge color="var(--text-muted)">{category}</Badge>
            {accepted && (
              <Badge icon="Check" color="var(--ok)">
                {t("card.accepted")}
              </Badge>
            )}
            {rejected && (
              <Badge icon="X" color="var(--text-muted)">
                {t("card.rejected")}
              </Badge>
            )}
          </div>
        </div>
        <div style={s.actions}>
          <Button
            kind={accepted ? "primary" : "secondary"}
            size="sm"
            icon="Check"
            aria-pressed={accepted}
            onClick={() => onUpdate({ status: nextStatus(status, "accepted") })}
          >
            {t("card.accept")}
          </Button>
          <Button
            kind={rejected ? "danger" : "ghost"}
            size="sm"
            icon="X"
            aria-pressed={rejected}
            onClick={() => onUpdate({ status: nextStatus(status, "rejected") })}
          >
            {t("card.reject")}
          </Button>
        </div>
      </div>

      <div style={s.evidence}>
        <div style={s.evidenceHead}>
          {repo ? (
            <a
              className="mono"
              style={s.path}
              href={githubBlobUrl(
                repo.full_name,
                evidence_sha ?? repo.default_branch,
                evidence_path,
                convention.start_line,
                convention.end_line,
              )}
              target="_blank"
              rel="noreferrer"
              title={t("card.openEvidence")}
            >
              {label}
            </a>
          ) : (
            <span className="mono" style={s.path}>
              {label}
            </span>
          )}
          <CopyButton text={label} />
        </div>
        <pre className="mono" style={s.snippet}>
          {convention.evidence_snippet}
        </pre>
      </div>

      <div style={s.confidence}>
        <div
          style={s.bar}
          role="meter"
          aria-label={t("card.confidenceLabel")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(confidence * 100)}
        >
          <ProgressBar value={confidence * 100} />
        </div>
        <span className="tnum">{t("card.confidence", { percent })}</span>
      </div>
    </article>
  );
}

function RuleEditor({
  draft,
  onChange,
  onSave,
  onCancel,
}: {
  draft: string;
  onChange: (text: string) => void;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("conventions");
  const box = React.useRef<HTMLDivElement>(null);
  const text = draft.trim();
  const tooLong = text.length > RULE_MAX_CHARS;

  // The design-system Textarea takes no ref or autoFocus.
  React.useEffect(() => {
    box.current?.querySelector("textarea")?.focus();
  }, []);

  return (
    <div
      ref={box}
      style={s.editor}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        onCancel();
      }}
    >
      <label style={s.editorLabel}>
        {t("card.ruleLabel")}
        <Textarea value={draft} onChange={onChange} rows={3} />
      </label>
      {tooLong && (
        <p role="alert" style={s.editorError}>
          {t("card.ruleTooLong", { max: RULE_MAX_CHARS })}
        </p>
      )}
      <div style={s.editorActions}>
        <Button kind="primary" size="sm" disabled={!text || tooLong} onClick={() => onSave(text)}>
          {t("card.save")}
        </Button>
        <Button kind="ghost" size="sm" onClick={onCancel}>
          {t("card.cancel")}
        </Button>
      </div>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const t = useTranslations("conventions");
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_RESET_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <IconBtn
      icon={copied ? "Check" : "Copy"}
      label={copied ? t("card.copied") : t("card.copyPath")}
      size={26}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(
          () => setCopied(true),
          () => {}, // Refused by the browser: the button stays «Copy path».
        );
      }}
    />
  );
}
