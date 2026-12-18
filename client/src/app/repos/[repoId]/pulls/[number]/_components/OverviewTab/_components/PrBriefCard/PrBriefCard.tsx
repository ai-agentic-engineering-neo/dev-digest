/* PR Brief section: states by control-precedence row, verdict provenance, cost, sources.
   All brief/review text is untrusted → plain React text nodes only. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { BriefErrorCode, BriefFileRef, PrRiskBrief, ReviewRecord, Verdict } from "@devdigest/shared";
import { RunCostBadge } from "@/components/run-cost-badge";
import { useGeneratePrBrief, usePrBrief } from "@/lib/hooks/brief";
import { usePrReviews } from "@/lib/hooks/reviews";
import { ApiError } from "@/lib/api";
import { formatRelative } from "@/lib/format";
import { notify } from "@/lib/toast";
import { VerdictBanner } from "@/app/repos/[repoId]/pulls/[number]/_components/VerdictBanner";
import { controlRow } from "../../helpers";
import { shortSha } from "../IntentCard/helpers";
import { s } from "./styles";

export interface PrBriefCardProps {
  prId: string;
  prHeadSha: string | null;
  repoFullName: string;
  onNavigateRef: (ref: BriefFileRef) => void;
}

const SETTINGS_HREF = "/settings/api-keys";

function postErrorCode(e: unknown): BriefErrorCode | "rate_limited" {
  if (e instanceof ApiError) {
    if (e.status === 429) return "rate_limited";
    if (e.status === 503) return "enqueue_failed";
  }
  return "internal";
}

function newestReviewForHead(reviews: readonly ReviewRecord[] | undefined, head: string | null): ReviewRecord | null {
  if (!head) return null;
  let best: ReviewRecord | null = null;
  for (const r of reviews ?? []) {
    if (r.kind !== "review" || r.head_sha !== head) continue;
    if (!best || Date.parse(r.created_at) > Date.parse(best.created_at)) best = r;
  }
  return best;
}

function shedSummary(coverage: PrRiskBrief["coverage"]): { total: number; text: string } {
  const entries = Object.entries(coverage.shed).filter(([, n]) => n > 0);
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  const detail = entries.map(([k, n]) => `${k} ${n}`).join(", ");
  return { total, text: `${detail} · ~${coverage.input_tokens_estimated}` };
}

export function PrBriefCard({ prId, prHeadSha }: PrBriefCardProps) {
  const t = useTranslations("prReview.overview.brief");
  const query = usePrBrief(prId);
  const reviews = usePrReviews(prId);
  const generate = useGeneratePrBrief(prId);
  const state = query.data;
  const row = controlRow(state, generate.isPending, query.isPending ? "pending" : query.isError ? "error" : "success");

  const onGenerate = () => {
   
    generate.mutate(undefined, { onError: (e) => notify.error(t(`error.${postErrorCode(e)}`)) });
  };

  const brief = state?.brief ?? null;
  const generatedAt = brief?.generated_at;
  const relative = React.useMemo(
    () => (generatedAt ? formatRelative(generatedAt, new Date(), Intl.DateTimeFormat().resolvedOptions().locale) : ""),
    [generatedAt],
  );

  const errorCode: BriefErrorCode = state?.latest_generation?.error ?? "internal";
  const errorBody = (code: BriefErrorCode) =>
    code === "no_llm_key" ? (
      <Link href={SETTINGS_HREF} style={s.link}>
        {t("settingsLink")}
      </Link>
    ) : undefined;

  const frame = (children: React.ReactNode) => (
    <section style={s.card}>
      <div style={s.header}>
        <h3 style={s.title}>{t("title")}</h3>
      </div>
      {children}
    </section>
  );

  if (row === 1) return frame(<Skeletons />);
  if (row === 2) return frame(<ErrorState title={t("loadError")} onRetry={() => void query.refetch()} />);

  if (!brief) {
    if (row === 4) {
      return frame(
        <div role="status" style={s.skeletons}>
          <Skeletons />
          <span style={s.label}>{t("generating")}</span>
        </div>,
      );
    }
    if (row === 7) {
      return frame(<ErrorState title={t(`error.${errorCode}`)} body={errorBody(errorCode)} onRetry={onGenerate} />);
    }
    return frame(
      <EmptyState
        icon="Sparkles"
        title={t("emptyTitle")}
        body={t("emptyBody")}
        cta={t("generate")}
        onCta={onGenerate}
        ctaLoading={generate.isPending}
      />,
    );
  }

  const busy = row === 3 || row === 5;
  const review = newestReviewForHead(reviews.data, prHeadSha);
  const summary = brief.summary ?? review?.summary ?? null;
  const summaryLabel = brief.summary
    ? t("provenance.brief", { sha: shortSha(brief.head_sha) })
    : t("provenance.reviewSummary");
  const blockers = review ? review.findings.filter((f) => f.severity === "CRITICAL" && !f.dismissed_at).length : 0;
  const shed = shedSummary(brief.coverage);
  const degraded = brief.coverage.llm === "failed";
  // Source availability comes from the sources' own statuses, never from the LLM outcome.
  const sourcesUnavailable = brief.sources.some((src) => UNAVAILABLE_SOURCE_STATUSES.has(src.status));
  const degradedCode: BriefErrorCode = brief.coverage.error ?? "internal";

  return frame(
    <>
      <div style={s.header}>
        <span style={s.spacer}>
          {busy && <Badge color="var(--text-secondary)">{t("regenerating")}</Badge>}
          <Button
            kind="ghost"
            size="sm"
            icon="RefreshCw"
            aria-label={t("regenerate")}
            title={t("regenerate")}
            disabled={busy}
            onClick={onGenerate}
          />
        </span>
      </div>

      {row === 8 && (
        <div role="alert" style={s.banner("var(--danger, #e5484d)")}>
          <span>{t(`error.${errorCode}`)}</span>
          {errorBody(errorCode)}
        </div>
      )}
      {(row === 8 || row === 9) &&
        state?.stale_reasons.map((reason) => (
          <div key={reason} style={s.banner("var(--warn, var(--border-strong))")}>
            {t(`stale.${reason}`, { sha: shortSha(brief.head_sha) })}
          </div>
        ))}

      {review ? (
        <div style={s.skeletons}>
          <span style={s.label}>{t("provenance.review", { sha: shortSha(review.head_sha ?? null) })}</span>
          <VerdictBanner
            verdict={review.verdict as Verdict}
            summary={null}
            score={review.score}
            findingsCount={review.findings.length}
            blockers={blockers}
            agentName={review.agent_name}
          />
        </div>
      ) : (
        <p style={{ ...s.label, margin: 0 }}>{t("noReviewForHead")}</p>
      )}

      {summary && (
        <div style={s.skeletons}>
          <span style={s.label}>{summaryLabel}</span>
          <p style={s.summary}>{summary}</p>
        </div>
      )}

      <div style={s.meta}>
        <span>
          {t("provenance.briefCost", { cost: "" })}
          <RunCostBadge variant="detailed" costUsd={brief.cost_usd} tokensIn={brief.tokens_in} tokensOut={brief.tokens_out} />
        </span>
        <span>{t("model", { model: brief.model })}</span>
        <span>{t("generatedAt", { time: relative })}</span>
      </div>

      {degraded && (
        <div style={s.banner("var(--danger, #e5484d)")}>
          <span>{t("degraded")}</span>
          {row !== 8 && <span>{t(`error.${degradedCode}`)}</span>}
          {errorBody(degradedCode)}
        </div>
      )}

      {sourcesUnavailable && (
        <div style={s.banner("var(--warn, var(--border-strong))")}>
          <span>{t("sourcesUnavailable")}</span>
        </div>
      )}

      <ul style={s.sources}>
        {brief.sources.map((src) => (
          <li key={src.kind} style={s.source}>
            <span>{t(`source.${src.kind}`)}</span>
            <Badge color="var(--text-secondary)">{t(`sourceStatus.${src.status}`)}</Badge>
            {src.reason && <span style={s.label}>{t(`sourceReason.${src.reason}`)}</span>}
          </li>
        ))}
        {shed.total > 0 && (
          <li style={s.source}>
            <span title={`${t("shedTooltip", { count: shed.total })} (${shed.text})`} style={s.label}>
              <Icon.Info size={13} aria-hidden />
            </span>
          </li>
        )}
      </ul>
    </>,
  );
}

const UNAVAILABLE_SOURCE_STATUSES: ReadonlySet<string> = new Set(["missing", "stale", "degraded", "skipped"]);

function Skeletons() {
  return (
    <div style={s.skeletons}>
      <Skeleton height={16} width="60%" />
      <Skeleton height={14} />
      <Skeleton height={14} width="80%" />
    </div>
  );
}
