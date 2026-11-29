/* RiskAreas — where a reviewer should look first: one static chip per risk area.
   Hints from the intent step, never findings. */
"use client";

import React, { useId } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { IntentRiskArea } from "@devdigest/shared";
import { RISK_KIND_STYLE } from "./constants";
import { riskChipTitle, riskKindKey } from "./helpers";
import { s } from "./styles";

interface RiskAreasProps {
  items: IntentRiskArea[];
}

export function RiskAreas({ items }: RiskAreasProps) {
  const t = useTranslations("intent");
  const headingId = useId();
  return (
    <div>
      <h3 id={headingId} style={s.heading}>
        <Icon.AlertTriangle size={13} aria-hidden />
        {t("card.riskAreas")}
      </h3>
      <ul style={s.chipList} aria-labelledby={headingId}>
        {items.map(({ kind, label, paths }) => {
          const { icon, color } = RISK_KIND_STYLE[kind];
          const KindIcon = Icon[icon];
          const title = riskChipTitle(paths);
          return (
            <li key={`${kind}-${label}`} style={s.chip} title={t(title.key, { kind: t(riskKindKey(kind)), paths: title.paths })}>
              <KindIcon size={13} style={s.chipIcon(color)} aria-hidden />
              {label}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
