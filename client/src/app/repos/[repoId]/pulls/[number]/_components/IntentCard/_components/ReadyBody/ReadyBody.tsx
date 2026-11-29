/* ReadyBody — a ready intent record: change type, confidence, summary, scope,
   sources (links only to github.com), stale notice and the cost footer. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { PrIntentRecord } from "@devdigest/shared";
import { formatCost, relativeTime } from "../../../../../helpers";
import { CONFIDENCE_STYLE } from "../../constants";
import { changeTypeKey, confidenceKey, isSafeSourceUrl, showTotalCost, sourceKindKey, sourceStateKey } from "../../helpers";
import { s } from "../../styles";

interface ReadyBodyProps {
  record: PrIntentRecord;
  stale: boolean;
  action: React.ReactNode;
}

export function ReadyBody({ record, stale, action }: ReadyBodyProps) {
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
