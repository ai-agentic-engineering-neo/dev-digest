"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon, Skeleton } from "@devdigest/ui";
import type { PrIntentRecord } from "@devdigest/shared";
import { formatUsd } from "@/lib/format";
import { useDeriveIntent, usePrIntent } from "@/lib/hooks/intent";
import { usePrActiveRuns } from "@/lib/hooks/reviews";
import { CONFIDENCE_TONE, RISK_ICON } from "./constants";
import { sortSources } from "./helpers";

const CARD = "bg-bg-elevated border border-border rounded-lg p-4 flex flex-col gap-3";

function BulletColumn({
  title,
  icon,
  iconClass,
  items,
  empty,
}: {
  title: string;
  icon: "Check" | "X";
  iconClass: string;
  items: string[];
  empty: string;
}) {
  const I = Icon[icon];
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted mb-1.5">
        <I size={12} className={iconClass} />
        {title}
      </div>
      {items.length === 0 ? (
        <span className="text-sm text-text-muted">{empty}</span>
      ) : (
        <ul className="m-0 pl-4 flex flex-col gap-1 text-sm text-text-secondary list-disc">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function IntentBody({ intent }: { intent: PrIntentRecord }) {
  const t = useTranslations("brief");
  const sources = sortSources(intent.sources);
  return (
    <>
      <blockquote className="m-0 italic text-text-primary text-sm leading-relaxed">
        {"“"}
        {intent.intent}
        {"”"}
      </blockquote>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <BulletColumn
          title={t("intent.inScope")}
          icon="Check"
          iconClass="text-ok"
          items={intent.in_scope}
          empty={t("intent.noItems")}
        />
        <BulletColumn
          title={t("intent.outOfScope")}
          icon="X"
          iconClass="text-text-muted"
          items={intent.out_of_scope}
          empty={t("intent.noItems")}
        />
      </div>

      <div>
        <div className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-1.5">
          {t("intent.riskAreas")}
        </div>
        {intent.risk_areas.length === 0 ? (
          <span className="text-sm text-text-muted">{t("intent.noRisks")}</span>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {intent.risk_areas.map((r) => (
              <Badge key={`${r.kind}:${r.label}`} icon={RISK_ICON[r.kind]}>
                {r.label}
              </Badge>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1.5 text-xs text-text-muted">
        <div className="flex flex-wrap items-center gap-2">
          {intent.inferred && <span>{t("intent.inferred")}</span>}
          {intent.stale && (
            <Badge color="var(--warn)" bg="var(--warn-bg)">
              {t("intent.stale")}
            </Badge>
          )}
        </div>
        <span>
          {t("intent.derivedWith", { model: intent.model, cost: formatUsd(intent.cost_usd) })}
        </span>
        <details>
          <summary className="cursor-pointer select-none">
            {t("intent.sources.title", { count: sources.length })}
          </summary>
          <ul className="m-0 mt-1.5 pl-0 list-none flex flex-col gap-1">
            {sources.map((s, i) => (
              <li key={`${s.kind}:${s.ref}:${i}`} className="flex flex-wrap gap-x-2">
                <span className="text-text-secondary">{t(`intent.sources.kind.${s.kind}`)}</span>
                <span className="font-mono break-all">{s.ref}</span>
                <span>{t(`intent.sources.status.${s.status}`)}</span>
                {s.note && <span>{s.note}</span>}
              </li>
            ))}
          </ul>
        </details>
      </div>
    </>
  );
}

/** INTENT card of the PR Brief: derived motivation, scope, risk areas, confidence and sources. */
export function IntentCard({ prId }: { prId: string }) {
  const t = useTranslations("brief");
  const { data: active } = usePrActiveRuns(prId);
  const q = usePrIntent(prId, { poll: (active?.length ?? 0) > 0 });
  const derive = useDeriveIntent(prId);
  const intent = q.data?.intent ?? null;
  const tone = intent ? CONFIDENCE_TONE[intent.confidence] : null;

  return (
    <div className={CARD}>
      <div className="flex items-center gap-2">
        <Icon.Target size={14} className="text-text-muted" />
        <span className="text-xs font-bold uppercase tracking-wider text-text-muted">
          {t("intent.title")}
        </span>
        <div className="ml-auto flex items-center gap-2">
          {intent && tone && (
            <Badge color={tone.color} bg={tone.bg}>
              {t(`intent.confidence.${intent.confidence}`)}
            </Badge>
          )}
          {intent && (
            <Button
              kind="ghost"
              size="sm"
              icon="RefreshCw"
              aria-label={t("intent.rederive")}
              title={t("intent.rederive")}
              loading={derive.isPending}
              disabled={derive.isPending}
              onClick={() => derive.mutate()}
            />
          )}
        </div>
      </div>

      {q.isLoading ? (
        <Skeleton height={64} />
      ) : q.isError ? (
        <div className="flex items-center gap-3 text-sm text-text-secondary">
          <span>{t("intent.loadError")}</span>
          <Button size="sm" onClick={() => q.refetch()}>
            {t("intent.retry")}
          </Button>
        </div>
      ) : intent ? (
        <IntentBody intent={intent} />
      ) : (
        <div className="flex flex-col items-start gap-3 text-sm text-text-secondary">
          <span>{t("intent.empty")}</span>
          <Button
            size="sm"
            icon="Target"
            loading={derive.isPending}
            disabled={derive.isPending}
            onClick={() => derive.mutate()}
          >
            {derive.isPending ? t("intent.deriving") : t("intent.derive")}
          </Button>
        </div>
      )}

      {derive.isError && (
        <span role="alert" className="text-sm text-crit">
          {t("intent.deriveError", { message: derive.error.message })}
        </span>
      )}
    </div>
  );
}
