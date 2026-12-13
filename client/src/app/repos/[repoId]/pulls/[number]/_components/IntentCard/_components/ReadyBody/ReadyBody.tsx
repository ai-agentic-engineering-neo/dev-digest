/* ReadyBody — a ready intent record: quoted intent, scope columns, risk areas,
   stale notice, collapsed sources (links only to github.com) and the cost footer. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { PrIntentRecord } from "@devdigest/shared";
import { formatCost } from "@/lib/format-cost";
import { relativeTime } from "../../../../../helpers";
import { SCOPE_ICON, type ScopeKind } from "../../constants";
import { hasRiskAreas, hasScope, isEmptyScope, isSafeSourceUrl, showTotalCost, sourceKindKey, sourceStateKey } from "../../helpers";
import { s } from "../../styles";
import { RiskAreas } from "../RiskAreas";

interface ReadyBodyProps {
  record: PrIntentRecord;
  stale: boolean;
  hideRiskAreas?: boolean;
  action: React.ReactNode;
}

export function ReadyBody({ record, stale, hideRiskAreas, action }: ReadyBodyProps) {
  const t = useTranslations("intent");
  return (
    <div style={s.card}>
      <p style={s.quote}>{t("card.quoted", { text: record.intent })}</p>

      {hasScope(record) && (
        <div style={s.scopeGrid}>
          <ScopeColumn kind="in" title={t("card.inScope")} items={record.in_scope} />
          <ScopeColumn kind="out" title={t("card.outOfScope")} items={record.out_of_scope} />
        </div>
      )}

      {!hideRiskAreas && hasRiskAreas(record) && (
        <>
          <hr style={s.divider} />
          <RiskAreas items={record.risk_areas} />
        </>
      )}

      <hr style={s.divider} />

      {stale && (
        <div role="status" style={s.notice}>
          {t("card.stale")}
        </div>
      )}

      {record.sources.length > 0 && (
        <details style={s.details}>
          <summary style={s.detailsSummary}>{t("card.sourcesCount", { count: record.sources.length })}</summary>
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
        </details>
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

function ScopeColumn({ kind, title, items }: { kind: ScopeKind; title: string; items: string[] }) {
  const t = useTranslations("intent");
  const HeadingIcon = Icon[SCOPE_ICON[kind]];
  return (
    <div>
      <h3 style={s.scopeHeading(kind)}>
        <HeadingIcon size={13} aria-hidden />
        {title}
      </h3>
      {isEmptyScope(items) ? (
        <span style={s.muted}>{t("card.noneStated")}</span>
      ) : (
        <ul style={s.scopeList}>
          {items.map((x, i) => (
            <li key={i} style={s.scopeItem}>
              <span style={s.bullet} aria-hidden />
              <span>{x}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
