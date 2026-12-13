/* LastRunBlock — the result of a case's last run, or "Running…" while one is in flight. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { formatCost } from "@/lib/format-cost";
import { durationSeconds, type RunView } from "./helpers";
import { s } from "./styles";

export function LastRunBlock({ view, running }: { view: RunView; running: boolean }) {
  const t = useTranslations("eval");

  const tone = running ? "none" : view.status === "pass" || view.status === "fail" ? view.status : "none";

  return (
    <section aria-label={t("caseEditor.lastRun.heading")} style={s.lastRun(tone)}>
      <strong style={s.lastRunHead(tone)}>{t("caseEditor.lastRun.heading")}</strong>
      {running ? (
        <span>{t("caseEditor.running")}</span>
      ) : (
        <>
          <span>{t(`caseEditor.lastRun.status.${view.status}`)}</span>
          {view.status !== "never" && (
            <>
              <span>{t("caseEditor.lastRun.counts", { expected: view.expected, got: view.predicted })}</span>
              <span>
                {view.durationMs == null ? t("common.dash") : t("caseEditor.lastRun.duration", { seconds: durationSeconds(view.durationMs) })} ·{" "}
                {formatCost(view.costUsd)}
              </span>
            </>
          )}
        </>
      )}
    </section>
  );
}
