/* IntentCard — why the PR was made: the derived intent, its scope, how reliable it is and
   what it rests on. All model- and author-derived text is rendered as plain text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Card, Icon, SectionLabel, Skeleton } from "@devdigest/ui";
import type { IntentConfidence, IntentSource, PrIntentRecord } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { formatTokenFlow, formatUsd } from "@/lib/format";
import { useRecomputeIntent, type IntentState } from "@/lib/hooks/intent";
import { confidenceReason, groupSources, isInferredFromIndirectData } from "./helpers";
import { s } from "./styles";

const CONFIDENCE_COLORS: Record<IntentConfidence, { color: string; bg: string }> = {
  high: { color: "var(--ok)", bg: "var(--ok-bg)" },
  medium: { color: "var(--warn)", bg: "var(--warn-bg)" },
  low: { color: "var(--text-secondary)", bg: "var(--bg-hover)" },
};

export function IntentCard({ prId, state }: { prId: string | null; state: IntentState }) {
  const t = useTranslations("brief.intentCard");
  const { record } = state;
  return (
    <section aria-label={t("title")}>
      <SectionLabel
        icon="Target"
        right={
          record && (
            <Badge {...CONFIDENCE_COLORS[record.confidence]}>
              {t(`confidence.${record.confidence}`)}
            </Badge>
          )
        }
      >
        {t("title")}
      </SectionLabel>
      <Card>
        {record ? <IntentContent prId={prId} record={record} /> : <IntentPending state={state} />}
      </Card>
    </section>
  );
}

/** No intent to show yet: computing, failed, or the PR data is not there. */
function IntentPending({ state }: { state: IntentState }) {
  const t = useTranslations("brief.intentCard");
  if (state.error) {
    return (
      <div role="alert" style={s.status}>
        <span style={s.errorText}>
          {t("error")} {state.error.message}
        </span>
        <Button size="sm" icon="RefreshCw" onClick={state.retry}>
          {t("retry")}
        </Button>
      </div>
    );
  }
  if (!state.isAvailable && !state.isComputing) {
    return (
      <div style={s.body}>
        <span style={s.note}>{t("empty")}</span>
        <span style={s.muted}>{t("emptyHint")}</span>
      </div>
    );
  }
  return (
    <div role="status" style={s.body}>
      {state.isComputing && <span style={s.muted}>{t("computing")}</span>}
      <Skeleton height={16} width="70%" />
      <Skeleton height={48} />
    </div>
  );
}

function IntentContent({ prId, record }: { prId: string | null; record: PrIntentRecord }) {
  const t = useTranslations("brief.intentCard");
  const { recompute, isPending, error } = useRecomputeIntent(prId);
  const indirect = isInferredFromIndirectData(record);
  const groups = groupSources(record.sources);

  const sourceName = (source: IntentSource) =>
    [t(`source.${source.kind}`), source.ref].filter(Boolean).join(" ");

  const button = (
    <Button size="sm" icon="RefreshCw" loading={isPending} disabled={isPending} onClick={recompute}>
      {isPending ? t("recomputing") : t("recompute")}
    </Button>
  );

  return (
    <div style={s.body}>
      {record.stale && (
        <div style={s.staleRow}>
          <Badge color="var(--warn)" bg="var(--warn-bg)" icon="AlertTriangle">
            {t("stale")}
          </Badge>
          <span>{t("staleNotice")}</span>
          {button}
        </div>
      )}
      {error && (
        <span role="alert" style={s.errorText}>
          {error instanceof ApiError && error.status === 429
            ? t("rateLimited")
            : `${t("error")} ${error.message}`}
        </span>
      )}

      <blockquote style={s.quote}>{record.intent}</blockquote>

      <div style={s.columns}>
        <ScopeList title={t("inScope")} items={record.in_scope} included />
        <ScopeList title={t("outOfScope")} items={record.out_of_scope} />
      </div>

      <span style={s.note}>
        {indirect
          ? t("reason.indirectNote", { sources: groups.used.map(sourceName).join(", ") })
          : t(`reason.${confidenceReason(record.sources)}`)}
      </span>

      <SourceList title={t("group.used")} sources={groups.used} name={sourceName} />
      <SourceList title={t("group.missing")} sources={groups.missing} name={sourceName} />
      <SourceList title={t("group.notFetched")} sources={groups.notFetched} name={sourceName} />

      {record.conflicts.length > 0 && (
        <div>
          <h4 style={s.heading}>{t("conflicts")}</h4>
          <ul style={s.list}>
            {record.conflicts.map((conflict, i) => (
              <li key={i}>{conflict}</li>
            ))}
          </ul>
        </div>
      )}

      {!record.stale && <div>{button}</div>}

      <div style={s.footer}>
        {t("footer", {
          model: record.model,
          tokens: formatTokenFlow(record.tokens_in, record.tokens_out),
          cost: formatUsd(record.cost_usd),
        })}
      </div>
    </div>
  );
}

function ScopeList({
  title,
  items,
  included,
}: {
  title: string;
  items: string[];
  included?: boolean;
}) {
  const t = useTranslations("brief.intentCard");
  const Mark = included ? Icon.Check : Icon.X;
  return (
    <div>
      <h4 style={s.heading}>{title}</h4>
      {items.length === 0 ? (
        <span style={s.muted}>{t("none")}</span>
      ) : (
        <ul aria-label={title} style={s.list}>
          {items.map((item, i) => (
            <li key={i} style={s.item}>
              <Mark size={14} style={included ? s.inIcon : s.outIcon} />
              <span style={included ? undefined : s.muted}>{item}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Sources are text only: a reference is author-controlled and never becomes a link. */
function SourceList({
  title,
  sources,
  name,
}: {
  title: string;
  sources: IntentSource[];
  name: (source: IntentSource) => string;
}) {
  const t = useTranslations("brief.intentCard");
  if (sources.length === 0) return null;
  return (
    <div>
      <h4 style={s.heading}>{title}</h4>
      <ul aria-label={title} style={s.list}>
        {sources.map((source, i) => (
          <li key={i} style={s.item}>
            <span>{name(source)}</span>
            {source.status !== "used" && <Badge>{t(`status.${source.status}`)}</Badge>}
            {source.truncated && <Badge>{t("truncated")}</Badge>}
          </li>
        ))}
      </ul>
    </div>
  );
}
