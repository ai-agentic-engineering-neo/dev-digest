/* GroundingGateSection — every finding the model proposed, with what the
   grounding gate did with it (kept / dropped + reason). Reasons are shown as text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { GroundingGate } from "@devdigest/shared";
import { s } from "../../styles";
import { TraceSection } from "../TraceSection";

export function GroundingGateSection({ gate }: { gate: GroundingGate | undefined }) {
  const t = useTranslations("runs");
  const kept = gate?.decisions.filter((d) => d.status === "kept").length ?? 0;
  const dropped = gate?.decisions.filter((d) => d.status === "dropped").length ?? 0;

  return (
    <TraceSection
      icon="Shield"
      title={t("trace.gate.title")}
      right={
        gate?.reached ? (
          <Badge color="var(--text-muted)">{t("trace.gate.counts", { kept, dropped })}</Badge>
        ) : undefined
      }
    >
      {!gate ? (
        <span style={s.noToolCalls}>{t("trace.gate.notRecorded")}</span>
      ) : !gate.reached ? (
        <span style={s.noToolCalls}>{t("trace.gate.notReached")}</span>
      ) : gate.decisions.length === 0 ? (
        <span style={s.noToolCalls}>{t("trace.gate.none")}</span>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          {gate.decisions.map((d, i) => (
            <li key={i} style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 12.5 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Badge color={d.status === "kept" ? "var(--ok)" : "var(--crit)"} bg="transparent">
                  {t(d.status === "kept" ? "trace.gate.kept" : "trace.gate.dropped")}
                </Badge>
                <span style={{ fontWeight: 600 }}>{d.title}</span>
              </div>
              <span className="mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                {d.file}:{d.start_line}
                {d.end_line !== d.start_line ? `-${d.end_line}` : ""}
              </span>
              {d.status === "dropped" && d.reason && (
                <span style={{ color: "var(--text-secondary)" }}>{d.reason}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </TraceSection>
  );
}
