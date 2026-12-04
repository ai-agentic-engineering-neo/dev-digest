/* IntentCard — M3 Intent Layer on the PR Overview tab: the derived intent,
   in/out of scope, risk areas, sources, confidence and a Re-derive action.
   States: loading · empty (Derive intent) · full · low confidence (banner) ·
   stale (head moved). Data comes from lib/hooks/intent. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon, Skeleton } from "@devdigest/ui";
import type { IntentSource, PrIntentRecord } from "@devdigest/shared";
import { useDeriveIntent, usePrIntent } from "@/lib/hooks/intent";
import { formatUsd } from "@/lib/format-cost";
import { CONFIDENCE_COLOR, LOW_CONFIDENCE } from "./constants";
import { formatScore, isStale, shortSha, showsRef, splitSources } from "./helpers";
import { s } from "./styles";

export interface IntentCardProps {
  prId: string;
  headSha: string;
}

function ScopeList({ title, items, kind }: { title: string; items: string[]; kind: "in" | "out" }) {
  const I = kind === "in" ? Icon.CheckCircle : Icon.XCircle;
  return (
    <div>
      <div style={s.scopeTitle}>{title}</div>
      {items.length > 0 ? (
        <ul style={s.list}>
          {items.map((item) => (
            <li key={item} style={s.item}>
              <I size={18} aria-hidden style={kind === "in" ? s.iconIn : s.iconOut} />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      ) : (
        <span style={s.meta}>—</span>
      )}
    </div>
  );
}

function IntentDetails({ record }: { record: PrIntentRecord }) {
  const t = useTranslations("prReview.intent");
  const { used, notFetched, unreachable } = splitSources(record.sources);
  const label = (src: IntentSource) =>
    showsRef(src) ? `${t(`sourceKinds.${src.kind}`)} ${src.ref}` : t(`sourceKinds.${src.kind}`);
  const risks = record.risk_areas ?? [];

  return (
    <>
      {record.confidence === LOW_CONFIDENCE && (
        <div role="note" style={s.banner}>
          {t("lowBanner")}
        </div>
      )}
      <blockquote style={s.intent}>{record.intent}</blockquote>
      <ScopeList kind="in" title={t("inScope")} items={record.in_scope} />
      <ScopeList kind="out" title={t("outOfScope")} items={record.out_of_scope} />
      {risks.length > 0 && (
        <div>
          <div style={s.scopeTitle}>{t("riskAreas")}</div>
          <div style={s.risks}>
            {risks.map((r) => (
              <Badge key={r.label} icon="AlertTriangle" color="var(--warn)" bg="var(--warn-bg)">
                {r.label}
              </Badge>
            ))}
          </div>
        </div>
      )}
      <div style={s.meta}>
        {used.length > 0 && (
          <div>
            {t("sources")}: {used.map(label).join(" · ")}
          </div>
        )}
        {notFetched.length > 0 && (
          <div>
            {t("notFetched")}: {notFetched.map((src) => src.ref).join(" · ")}
          </div>
        )}
        {unreachable.length > 0 && (
          <div>
            {t("unreachable")}: {unreachable.map(label).join(" · ")}
          </div>
        )}
        <div className="mono">
          {[
            record.provider && record.model ? `${record.provider}/${record.model}` : record.model,
            formatUsd(record.cost_usd),
            record.head_sha ? t("forSha", { sha: shortSha(record.head_sha) }) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
      </div>
    </>
  );
}

export function IntentCard({ prId, headSha }: IntentCardProps) {
  const t = useTranslations("prReview.intent");
  const { data: record, isLoading, isError } = usePrIntent(prId);
  const derive = useDeriveIntent(prId);
  const onDerive = () => derive.mutate({ force: true });
  const stale = record ? isStale(record, headSha) : false;

  const header = record ? (
    <div style={s.headerRight}>
      {stale && (
        <Badge icon="Clock" color="var(--warn)" bg="var(--warn-bg)">
          {t("stale")}
        </Badge>
      )}
      {record.confidence && (
        <Badge dot color={CONFIDENCE_COLOR[record.confidence]}>
          {t("confidenceBadge", {
            level: t(`confidence.${record.confidence}`),
            score: formatScore(record.confidence_score),
          }).trim()}
        </Badge>
      )}
      <Button kind="secondary" size="sm" icon="RefreshCw" loading={derive.isPending} onClick={onDerive}>
        {t("rederive")}
      </Button>
    </div>
  ) : undefined;

  return (
    <section aria-label={t("title")} style={s.card}>
      <div style={s.header}>
        <Icon.Target size={18} aria-hidden style={s.headerIcon} />
        <span style={s.headerTitle}>{t("title")}</span>
        {header}
      </div>
        {isLoading ? (
          <Skeleton height={60} />
        ) : isError ? (
          <p role="alert" style={s.error}>
            {t("loadError")}
          </p>
        ) : record ? (
          <IntentDetails record={record} />
        ) : (
          <div style={s.empty}>
            <p style={s.muted}>{t("empty")}</p>
            <Button kind="primary" size="sm" icon="Sparkles" loading={derive.isPending} onClick={onDerive}>
              {t("derive")}
            </Button>
          </div>
        )}
        {derive.error && (
          <p role="alert" style={s.error}>
            {t("deriveError", { message: derive.error.message })}
          </p>
        )}
    </section>
  );
}
