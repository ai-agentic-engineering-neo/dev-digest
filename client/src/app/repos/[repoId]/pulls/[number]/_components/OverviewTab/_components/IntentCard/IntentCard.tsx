/* IntentCard — Intent Layer (M3): the PR's derived intent, scope, risk areas,
   provenance and cost. All text from the API is untrusted → rendered as plain
   text only (never HTML/Markdown). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, ConfidenceNum, EmptyState, ErrorState, Icon, SectionLabel, Skeleton } from "@devdigest/ui";
import type { PrIntentRecord } from "@devdigest/shared";
import { RunCostBadge } from "@/components/run-cost-badge";
import { usePrIntent, useRegenerateIntent } from "@/lib/hooks/intent";
import { EVIDENCE_COLOR, RISK_ICON } from "./constants";
import { formatGeneratedAt, isSourceUsed, shortSha, sourceLabel, sourceTooltip, toRiskKind } from "./helpers";
import { s } from "./styles";

export function IntentCard({ prId, hideRiskChips = false }: { prId: string; hideRiskChips?: boolean }) {
  const t = useTranslations("prReview.overview.intent");
  const { data, isLoading, isError, refetch } = usePrIntent(prId);
  const regenerate = useRegenerateIntent(prId);
  const onRegenerate = () => regenerate.mutate();

  if (isLoading) {
    return (
      <section>
        <SectionLabel>{t("title")}</SectionLabel>
        <Skeleton height={140} />
      </section>
    );
  }

  if (isError) {
    return (
      <section>
        <SectionLabel>{t("title")}</SectionLabel>
        <ErrorState title={t("loadErrorTitle")} body={t("loadErrorBody")} onRetry={() => refetch()} />
      </section>
    );
  }

  const intent = data?.intent;
  if (!intent) {
    return (
      <section>
        <SectionLabel>{t("title")}</SectionLabel>
        <EmptyState
          icon="Sparkles"
          title={t("emptyTitle")}
          body={t("emptyBody")}
          cta={t("generate")}
          onCta={onRegenerate}
          ctaLoading={regenerate.isPending}
        />
      </section>
    );
  }

  return (
    <section>
      <SectionLabel
        right={
          <div style={s.headerRight}>
            {intent.evidence_level && (
              <Badge color={EVIDENCE_COLOR[intent.evidence_level]}>{t(`evidence.${intent.evidence_level}`)}</Badge>
            )}
            {intent.confidence != null && <ConfidenceNum value={intent.confidence} />}
            <Button size="sm" icon="RefreshCw" loading={regenerate.isPending} onClick={onRegenerate}>
              {t("regenerate")}
            </Button>
          </div>
        }
      >
        {t("title")}
      </SectionLabel>
      <IntentBody intent={intent} hideRiskChips={hideRiskChips} />
    </section>
  );
}

function IntentBody({ intent, hideRiskChips }: { intent: PrIntentRecord; hideRiskChips: boolean }) {
  const t = useTranslations("prReview.overview.intent");
  const generatedAt = formatGeneratedAt(intent.generated_at);
  const CheckIcon = Icon.Check;
  const XIcon = Icon.X;
  return (
    <div style={s.card}>
      {intent.evidence_level === "low" && (
        <div style={s.banner("var(--warn)", "var(--warn-bg)")}>{t("lowEvidenceBanner")}</div>
      )}
      {intent.stale && (
        <div style={s.banner("var(--warn)", "var(--warn-bg)")}>
          {t("staleBanner", { sha: shortSha(intent.head_sha) })}
        </div>
      )}

      <blockquote style={s.quote}>{intent.intent}</blockquote>

      <div style={s.columns}>
        <div>
          <div style={s.colTitle("var(--ok)")}>
            <CheckIcon size={14} />
            {t("inScope")}
          </div>
          <ul style={s.list}>
            {intent.in_scope.map((item, i) => (
              <li key={`${i}-${item}`} style={s.item(false)}>
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div style={s.colTitle("var(--text-muted)")}>
            <XIcon size={14} />
            {t("outOfScope")}
          </div>
          <ul style={s.list}>
            {intent.out_of_scope.map((item, i) => (
              <li key={`${i}-${item}`} style={s.item(true)}>
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {!hideRiskChips && intent.risk_areas.length > 0 && (
        <div>
          <div style={s.colTitle("var(--text-muted)")}>{t("riskAreas")}</div>
          <div style={s.chips}>
            {intent.risk_areas.map((risk, i) => {
              const kind = toRiskKind(risk.kind);
              return (
                <Badge key={`${i}-${risk.label}`} icon={RISK_ICON[kind]} color="var(--text-secondary)">
                  {risk.label}
                </Badge>
              );
            })}
          </div>
        </div>
      )}

      <div style={s.footer}>
        {intent.sources.length > 0 && (
          <>
            <span>{t("sources")}</span>
            <span style={s.sources}>
              {intent.sources.map((source, i) => (
                <span key={`${i}-${source.ref}`} title={sourceTooltip(source)} style={s.source(isSourceUsed(source))}>
                  {sourceLabel(source)}
                </span>
              ))}
            </span>
          </>
        )}
        {(intent.provider || intent.model) && (
          <span className="mono">{[intent.provider, intent.model].filter(Boolean).join(" / ")}</span>
        )}
        <RunCostBadge costUsd={intent.cost_usd} />
        {generatedAt && <span>{t("generatedAt", { time: generatedAt })}</span>}
      </div>
    </div>
  );
}
