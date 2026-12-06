/* IntentCard — what the reviewers were told the PR is for: the derived intent,
   its confidence and sources, with Recompute. Reads the stored record only;
   the intent itself is derived before a review (or on Recompute). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Card, EmptyState, ErrorState, SectionLabel, Skeleton } from "@devdigest/ui";
import type { PrIntentRecord } from "@devdigest/shared";
import { usePrIntent, useRecomputeIntent } from "@/lib/hooks/intent";
import { CONFIDENCE_STYLE } from "./constants";
import { changeTypeKey, confidenceKey, isFailedIntent } from "./helpers";
import { ReadyBody } from "./_components/ReadyBody";
import { s } from "./styles";

interface IntentCardProps {
  prId: string;
  /** Hide the risk-area chips (the PR brief shows the risks instead). */
  hideRiskAreas?: boolean;
  /** Shown inside the card under the intent, after a divider (the PR brief's risk areas). */
  children?: React.ReactNode;
}

export function IntentCard({ prId, hideRiskAreas, children }: IntentCardProps) {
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
        hideRiskAreas={hideRiskAreas}
        action={<RecomputeButton pending={recompute.isPending} onClick={run} />}
      />
    );
  }

  return (
    <section>
      <Card pad>
        <SectionLabel icon="Target" right={record && !isFailedIntent(record) ? <MetaBadges record={record} /> : undefined}>
          {t("card.title")}
        </SectionLabel>
        <div style={s.card}>
          {body}
          {recompute.error && (
            <div role="alert" style={s.alert}>
              {t("card.recomputeFailed", { message: recompute.error.message })}
            </div>
          )}
          {children && (
            <>
              <hr style={s.divider} />
              {children}
            </>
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

function MetaBadges({ record }: { record: PrIntentRecord }) {
  const t = useTranslations("intent");
  const style = CONFIDENCE_STYLE[record.confidence];
  return (
    <div style={s.headBadges}>
      <Badge>{t(changeTypeKey(record.change_type))}</Badge>
      <Badge color={style.color} bg={style.bg}>
        {t(confidenceKey(record.confidence))}
      </Badge>
    </div>
  );
}
