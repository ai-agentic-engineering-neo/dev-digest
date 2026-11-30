/* IntentCard — the PR's derived intent (M3): summary, in/out of scope, confidence,
   sources and missing context, with a stale badge and Re-derive. Read before review
   results, so the reviewer sees the scope first. */
"use client";

import React from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Badge, Button, Card, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import { useDeriveIntent, usePrIntent } from "@/lib/hooks/intent";
import { ScopeList } from "./_components/ScopeList";
import { SourceList } from "./_components/SourceList";
import { confidenceTone, deriveErrorMessage, shortSha } from "./helpers";
import { s } from "./styles";

export function IntentCard({ prId }: { prId: string }) {
  const t = useTranslations("brief.intent");
  const format = useFormatter();
  const query = usePrIntent(prId);
  const derive = useDeriveIntent(prId);

  if (query.isPending) {
    return (
      <Card>
        <div role="status" aria-busy="true" style={s.skeleton}>
          <Skeleton height={18} width={220} />
          <Skeleton height={44} />
          <Skeleton height={80} />
        </div>
      </Card>
    );
  }

  // A failed refetch keeps the last good data (TanStack Query 5): show the error only when there is nothing to show.
  if (!query.data) {
    return (
      <Card>
        <ErrorState title={t("loadError")} onRetry={() => query.refetch()} />
      </Card>
    );
  }

  const deriveFailed = derive.isError && (
    <ErrorState title={t("deriveError")} body={deriveErrorMessage(derive.error) ?? t("deriveErrorBody")} />
  );

  const { intent, stale, current_head_sha } = query.data;

  if (!intent) {
    return (
      <Card>
        <div style={s.empty}>
          <div style={s.emptyText}>
            <span style={s.emptyTitle}>{t("empty")}</span>
            <span style={s.emptyHint}>{t("emptyHint")}</span>
          </div>
          <Button
            kind="secondary"
            icon="Sparkles"
            loading={derive.isPending}
            disabled={derive.isPending}
            onClick={() => derive.mutate({})}
          >
            {t("deriveNow")}
          </Button>
        </div>
        {deriveFailed}
      </Card>
    );
  }

  const tone = confidenceTone(intent.confidence);
  const when = format.dateTime(new Date(intent.derived_at), { dateStyle: "medium", timeStyle: "short" });

  return (
    <Card>
      <div style={s.card}>
        <div style={s.header}>
          <span style={s.title}>
            <Icon.Target size={15} style={s.titleIcon} />
            {t("title")}
          </span>
          <Badge color={tone.color} bg={tone.bg} dot>
            {t(`confidence.${intent.confidence}`)}
          </Badge>
          {stale && (
            <>
              <Badge color="var(--warn)" bg="var(--warn-bg)" icon="Clock">
                {t("stale")}
              </Badge>
              <span style={s.staleDetail}>
                {t("staleDetail", {
                  derived: shortSha(intent.head_sha) || t("emptyList"),
                  head: shortSha(current_head_sha) || t("emptyList"),
                })}
              </span>
            </>
          )}
          <div style={s.headerAction}>
            <Button
              kind="ghost"
              size="sm"
              icon="RefreshCw"
              loading={derive.isPending}
              disabled={derive.isPending}
              onClick={() => derive.mutate({ force: true })}
            >
              {t("rederive")}
            </Button>
          </div>
        </div>

        <blockquote aria-label={t("summary")} style={s.summary}>
          {intent.summary}
        </blockquote>

        <div style={s.scopeGrid}>
          <ScopeList
            title={t("inScope")}
            items={intent.in_scope}
            emptyLabel={t("emptyList")}
            icon="Check"
            color="var(--ok)"
          />
          <ScopeList
            title={t("outOfScope")}
            items={intent.out_of_scope}
            emptyLabel={t("emptyList")}
            icon="X"
            color="var(--text-muted)"
          />
        </div>

        <SourceList sources={intent.sources} />

        {intent.missing_context.length > 0 && (
          <div role="note" style={s.missing}>
            <Icon.AlertTriangle size={15} style={s.missingIcon} />
            <div>
              <div style={s.missingTitle}>{t("missingContext")}</div>
              <ul style={s.missingList}>
                {intent.missing_context.map((m, i) => (
                  <li key={`${i}-${m}`}>{m}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {deriveFailed}

        <div style={s.footer}>
          {intent.model ? t("derivedBy", { model: intent.model, when }) : t("derivedAt", { when })}
        </div>
      </div>
    </Card>
  );
}
