"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { IntentSource } from "@devdigest/shared";
import { sourceStatusTone } from "../../helpers";
import { s } from "./styles";

/** The inputs the intent was derived from: kind, ref and fetch status (reason as tooltip). */
export function SourceList({ sources }: { sources: IntentSource[] }) {
  const t = useTranslations("brief.intent");
  return (
    <div>
      <div style={s.heading}>{t("sources")}</div>
      {sources.length === 0 ? (
        <div style={s.empty}>{t("emptyList")}</div>
      ) : (
        <ul aria-label={t("sources")} style={s.list}>
          {sources.map((src, i) => {
            const tone = sourceStatusTone(src.status);
            return (
              <li key={`${src.kind}-${src.ref}-${i}`} style={s.row}>
                <span style={s.kind}>{t(`sourceKind.${src.kind}`)}</span>
                <span className="mono" style={s.ref}>
                  {src.ref}
                </span>
                <span title={src.reason} style={s.status}>
                  <Badge color={tone.color} bg={tone.bg}>
                    {t(`sourceStatus.${src.status}`)}
                  </Badge>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
