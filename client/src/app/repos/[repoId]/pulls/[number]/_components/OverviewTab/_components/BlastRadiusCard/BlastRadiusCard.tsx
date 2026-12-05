/* BlastRadiusCard — what the PR's changed symbols can reach: callers, HTTP
   endpoints and crons, read from the repo index (no model call). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Card, ErrorState, SectionLabel, Skeleton } from "@devdigest/ui";
import { useBlastRadius } from "@/lib/hooks/blast";
import { SKELETON_HEIGHT } from "./constants";
import { blastStats, callerLimit, hasDownstream, reasonKey } from "./helpers";
import { SymbolSection } from "./_components/SymbolSection";
import { s } from "./styles";

interface BlastRadiusCardProps {
  prId: string;
  repoId: string;
  repoFullName: string | null;
  headSha: string;
}

export function BlastRadiusCard({ prId, repoFullName, headSha }: BlastRadiusCardProps) {
  const t = useTranslations("blast");
  const { data: blast, isLoading, isError, refetch } = useBlastRadius(prId);

  let body: React.ReactNode = null;
  if (isLoading) {
    body = (
      <div role="status" aria-label={t("loading")}>
        <Skeleton height={SKELETON_HEIGHT} />
      </div>
    );
  } else if (isError || !blast) {
    body = <ErrorState title={t("error")} onRetry={() => refetch()} />;
  } else {
    const stats = blastStats(blast);
    const limit = callerLimit(blast);
    body = (
      <div style={s.body}>
        <div style={s.stats}>
          {(["symbols", "callers", "endpoints", "crons"] as const).map((k) => (
            <div key={k} style={s.stat}>
              <span style={s.statValue}>{stats[k]}</span>
              <span style={s.statLabel}>{t(`stat.${k}`)}</span>
            </div>
          ))}
        </div>
        {blast.degraded && (
          <div role="status" style={s.notice}>
            {t("degraded", { reason: t(reasonKey(blast.reason)) })}
          </div>
        )}
        {limit != null && <div style={s.note}>{t("capped", { limit })}</div>}
        {!hasDownstream(blast) && !blast.degraded && (
          <div style={s.note}>{t("noDownstream", { count: blast.changed_symbols.length })}</div>
        )}
        <div style={s.sections}>
          {blast.downstream.map((d) => (
            <SymbolSection key={d.symbol} impact={d} repoFullName={repoFullName} headSha={headSha} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <section>
      <Card pad>
        <SectionLabel icon="GitBranch">{t("title")}</SectionLabel>
        {body}
      </Card>
    </section>
  );
}
