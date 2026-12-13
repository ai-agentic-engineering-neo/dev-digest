/* FindingCard — ported from findings.jsx (createElement → TSX).
   Severity icon+label, category, file:line, confidence, markdown rationale +
   suggestion, accept/dismiss actions. Accept/dismiss reflect persisted
   timestamps. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  Icon,
  SeverityBadge,
  CategoryTag,
  MonoLink,
  ConfidenceNum,
  Button,
  Markdown,
  type Severity,
  type Category,
} from "@devdigest/ui";
import type { FindingRecord, FindingActionKind } from "@devdigest/shared";
import { EvalCaseEditor } from "@/components/eval-case-editor";
import { ApiError } from "@/lib/api";
import { useEvalCaseDraft } from "@/lib/hooks/evals";
import { SEV_COLOR, SEV_COLOR_FALLBACK } from "./constants";
import { canTurnIntoCase, existingCaseOwnerId, lineLabel } from "./helpers";
import { isInteractiveTarget } from "../../../../../../../lib/keyboard";
import { githubBlobUrl } from "../../../../../../../lib/github-urls";
import { s } from "./styles";

export function FindingCard({
  f,
  focused,
  defaultExpanded,
  onAction,
  pending,
  repoFullName,
  headSha,
}: {
  f: FindingRecord;
  focused?: boolean;
  defaultExpanded?: boolean;
  onAction?: (action: FindingActionKind, reply?: string) => void;
  pending?: boolean;
  repoFullName?: string | null;
  headSha?: string | null;
}) {
  const t = useTranslations("prReview");
  const te = useTranslations("eval");
  const draft = useEvalCaseDraft();
  const [expanded, setExpanded] = React.useState(defaultExpanded ?? false);
  const sevColor = SEV_COLOR[f.severity] ?? SEV_COLOR_FALLBACK;
  const fileHref =
    repoFullName && headSha
      ? githubBlobUrl(repoFullName, headSha, f.file, f.start_line, f.end_line)
      : undefined;
  const accepted = !!f.accepted_at;
  const dismissed = !!f.dismissed_at;
  const muted = accepted || dismissed;

  return (
    <div role="article" aria-label={f.title} data-finding-id={f.id} style={s.card(!!focused, sevColor, muted)}>
      {/* The title button is the keyboard target; clicking anywhere else on the header toggles too. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
      <div
        onClick={(e) => {
          if (!isInteractiveTarget(e.target)) setExpanded((v) => !v);
        }}
        style={s.header}
      >
        <div style={s.badgeWrap}>
          <SeverityBadge severity={f.severity as Severity} compact />
        </div>
        <div style={s.headerMain}>
          <div style={s.titleRow}>
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
              style={{ ...s.titleButton, ...s.title(muted, dismissed) }}
            >
              {f.title}
            </button>
            <CategoryTag category={f.category as Category} />
            {accepted && <span style={s.acceptedTag}>{t("finding.accepted")}</span>}
            {dismissed && <span style={s.dismissedTag}>{t("finding.dismissed")}</span>}
          </div>
          <div style={s.metaRow}>
            <MonoLink href={fileHref}>
              {f.file}:{lineLabel(f)}
            </MonoLink>
            <ConfidenceNum value={f.confidence} />
          </div>
        </div>
        <Icon.ChevronDown size={16} style={s.chevron(expanded)} />
      </div>

      {expanded && (
        <div style={s.body}>
          <div style={s.prose}>
            <Markdown>{f.rationale}</Markdown>
          </div>
          {f.suggestion && (
            <div style={s.suggestionWrap}>
              <div style={s.suggestionLabel}>{t("finding.suggestedFix")}</div>
              <div style={s.prose}>
                <Markdown>{f.suggestion}</Markdown>
              </div>
            </div>
          )}

          <div style={s.actions}>
            <Button
              kind="secondary"
              size="sm"
              icon="Check"
              disabled={pending}
              active={accepted}
              onClick={() => onAction?.("accept")}
            >
              {t("finding.accept")}
            </Button>
            <Button
              kind="ghost"
              size="sm"
              icon="X"
              disabled={pending}
              active={dismissed}
              onClick={() => onAction?.("dismiss")}
            >
              {t("finding.dismiss")}
            </Button>
            <Button
              kind="ghost"
              size="sm"
              icon="Plus"
              disabled={!canTurnIntoCase(f) || draft.isPending}
              onClick={() => draft.mutate(f.id)}
            >
              {te("findingAction.turnIntoCase")}
            </Button>
            {!canTurnIntoCase(f) && <span style={s.actionHint}>{te("findingAction.triageFirst")}</span>}
          </div>
          {draft.error &&
            (draft.error instanceof ApiError && draft.error.code === "eval_case_exists" ? (
              <p role="status" style={s.actionNote}>
                {te("findingAction.alreadyCase")}{" "}
                {existingCaseOwnerId(draft.error.details) && (
                  <Link href={`/agents/${existingCaseOwnerId(draft.error.details)}?tab=evals`} style={s.actionLink}>
                    {te("findingAction.openCases")}
                  </Link>
                )}
              </p>
            ) : (
              <p role="alert" style={s.actionError}>
                {draft.error.message}
              </p>
            ))}
          {draft.data && !draft.isPending && (
            <EvalCaseEditor agentId={draft.data.owner_id} initial={draft.data} onClose={() => draft.reset()} />
          )}
        </div>
      )}
    </div>
  );
}
