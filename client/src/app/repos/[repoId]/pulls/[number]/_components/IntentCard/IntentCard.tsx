/* IntentCard — what the reviewers were told the PR is for: the derived intent,
   its confidence and sources, with Recompute. Reads the stored record only;
   the intent itself is derived before a review (or on Recompute). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Card, EmptyState, ErrorState, SectionLabel, Skeleton } from "@devdigest/ui";
import type { PrIntentRecord } from "@devdigest/shared";
import { usePrIntent, useRecomputeIntent } from "@/lib/hooks/intent";
import { formatCost, relativeTime } from "../../../helpers";
import { CONFIDENCE_STYLE } from "./constants";
import {
  changeTypeKey,
  confidenceKey,
  isFailedIntent,
  isSafeSourceUrl,
  showTotalCost,
  sourceKindKey,
  sourceStateKey,
} from "./helpers";
import { s } from "./styles";

interface IntentCardProps {
  prId: string;
}

export function IntentCard({ prId }: IntentCardProps) {
  const t = useTranslations("intent");
  const { data, isLoading, isError, refetch } = usePrIntent(prId);
  const recompute = useRecomputeIntent(prId);
  const run = () => recompute.mutate();
  const record = data?.intent ?? null;

  let body: React.ReactNode;
  if (isLoading) body = <Skeleton height={96} />;
  else if (isError) body = <ErrorState title={t("card.loadError")} onRetry={() => refetch()} />;
  else if (!record) {
    body = (
      <EmptyState
        icon="Target"
        title={t("card.empty.title")}
        body={t("card.empty.body")}
        cta={recompute.isPending ? t("card.recomputing") : t("card.empty.cta")}
        onCta={run}
        ctaLoading={recompute.isPending}
      />
    );
  } else if (isFailedIntent(record)) {
    body = (
      <div style={s.card}>
        <div role="status" style={s.notice}>
          {t("card.failed", { error: record.error ?? t("card.unknownError") })}
        </div>
        <div style={s.footer}>
          <span />
          <RecomputeButton pending={recompute.isPending} onClick={run} />
        </div>
      </div>
    );
  } else {
    body = (
      <ReadyBody
        record={record}
        stale={data?.stale ?? false}
        action={<RecomputeButton pending={recompute.isPending} onClick={run} />}
      />
    );
  }

  return (
    <section>
      <SectionLabel icon="Target">{t("card.title")}</SectionLabel>
      <Card pad>
        <div style={s.card}>
          {body}
          {recompute.error && (
            <div role="alert" style={s.alert}>
              {t("card.recomputeFailed", { message: recompute.error.message })}
            </div>
          )}
        </div>
      </Card>
    </section>
  );
}

function RecomputeButton({ pending, onClick }: { pending: boolean; onClick: () => void }) {
  const t = useTranslations("intent");
  return (
    <Button size="sm" icon="RefreshCw" loading={pending} disabled={pending} onClick={onClick}>
      {pending ? t("card.recomputing") : t("card.recompute")}
    </Button>
  );
}

function ReadyBody({ record, stale, action }: { record: PrIntentRecord; stale: boolean; action: React.ReactNode }) {
  const t = useTranslations("intent");
  const style = CONFIDENCE_STYLE[record.confidence];
  return (
    <div style={s.card}>
      <div style={s.headRow}>
        <Badge>{t(changeTypeKey(record.change_type))}</Badge>
        <Badge color={style.color} bg={style.bg}>
          {t(confidenceKey(record.confidence))}
        </Badge>
      </div>
      <p style={s.summary}>{record.intent}</p>

      {(record.in_scope.length > 0 || record.out_of_scope.length > 0) && (
        <div style={s.lists}>
          {record.in_scope.length > 0 && <ScopeList title={t("card.inScope")} items={record.in_scope} />}
          {record.out_of_scope.length > 0 && <ScopeList title={t("card.outOfScope")} items={record.out_of_scope} />}
        </div>
      )}

      {record.sources.length > 0 && (
        <div>
          <div style={s.listTitle}>{t("card.sources")}</div>
          <ul style={s.sources}>
            {record.sources.map((src, i) => (
              <li key={`${src.kind}-${src.label}-${i}`} style={s.source}>
                <span style={s.sourceKind}>{t(sourceKindKey(src))}</span>
                {isSafeSourceUrl(src.url) ? (
                  <a href={src.url} target="_blank" rel="noreferrer noopener">
                    {src.label}
                  </a>
                ) : (
                  <span>{src.label}</span>
                )}
                {!src.fetched && (
                  <span style={s.sourceNote}>
                    {t(`card.${sourceStateKey(src)}`)}
                    {src.note ? ` — ${src.note}` : ""}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {stale && (
        <div role="status" style={s.notice}>
          {t("card.stale")}
        </div>
      )}

      <div style={s.footer}>
        <span>
          {t("card.footer", {
            model: record.model ?? "—",
            when: relativeTime(record.created_at),
            cost: formatCost(record.cost_usd),
          })}
          {showTotalCost(record) && ` · ${t("card.totalCost", { cost: formatCost(record.total_cost_usd) })}`}
        </span>
        {action}
      </div>
    </div>
  );
}

function ScopeList({ title, items }: { title: string; items: string[] }) {
  return (
    <div style={s.listBox}>
      <div style={s.listTitle}>{title}</div>
      <ul style={s.list}>
        {items.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </div>
  );
}
