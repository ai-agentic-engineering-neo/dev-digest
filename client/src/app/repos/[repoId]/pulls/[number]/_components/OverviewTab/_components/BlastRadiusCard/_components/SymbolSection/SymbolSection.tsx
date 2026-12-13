/* SymbolSection — one changed symbol: its callers (linked to the PR head on
   GitHub) and the endpoints and crons they reach. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { DownstreamImpact } from "@devdigest/shared";
import { callerHref, callerLabel } from "../../helpers";
import { s } from "./styles";

interface SymbolSectionProps {
  impact: DownstreamImpact;
  repoFullName: string | null;
  headSha: string;
  defaultOpen: boolean;
}

export function SymbolSection({ impact, repoFullName, headSha, defaultOpen }: SymbolSectionProps) {
  const t = useTranslations("blast");
  return (
    <details style={s.section} open={defaultOpen}>
      <summary style={s.summary}>
        <span className="mono">{impact.symbol}</span>
        <span style={s.count}>{t("callerCount", { count: impact.callers.length })}</span>
      </summary>
      <ul style={s.callers}>
        {impact.callers.map((c) => {
          const href = callerHref(repoFullName, headSha, c);
          return (
            <li key={callerLabel(c)}>
              <span style={s.callerName}>{c.name}</span>
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" className="mono" style={s.link}>
                  {callerLabel(c)}
                </a>
              ) : (
                <span className="mono">{callerLabel(c)}</span>
              )}
            </li>
          );
        })}
      </ul>
      <div style={s.chips}>
        {impact.endpoints_affected.map((e) => (
          <Badge key={e} mono color={s.endpointChip.color} bg={s.endpointChip.background}>
            {e}
          </Badge>
        ))}
        {impact.crons_affected.map((k) => (
          <Badge key={k} mono color={s.cronChip.color} bg={s.cronChip.background}>
            {k}
          </Badge>
        ))}
      </div>
    </details>
  );
}
