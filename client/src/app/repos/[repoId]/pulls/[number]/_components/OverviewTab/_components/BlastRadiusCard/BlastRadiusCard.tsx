/* BlastRadiusCard — what the PR's changed symbols can reach: callers, HTTP
   endpoints and crons, read from the repo index (no model call). */
"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Card, ErrorState, SectionLabel, Skeleton } from "@devdigest/ui";
import { useBlastRadius } from "@/lib/hooks/blast";
import { useResyncRepoIntel } from "@/lib/hooks/repo-intel";
import { BLAST_VIEWS, SKELETON_HEIGHT, STAT_KEYS, type BlastView } from "./constants";
import {
  blastStats,
  callerLimit,
  hasDownstream,
  impactedSymbols,
  isDefaultOpen,
  quietSymbolCount,
  reasonKey,
} from "./helpers";
import { BlastGraph } from "./_components/BlastGraph";
import { PriorPrs } from "./_components/PriorPrs";
import { SymbolSection } from "./_components/SymbolSection";
import { s } from "./styles";

interface BlastRadiusCardProps {
  prId: string;
  repoId: string;
  repoFullName: string | null;
  headSha: string;
}

export function BlastRadiusCard({ prId, repoId, repoFullName, headSha }: BlastRadiusCardProps) {
  const t = useTranslations("blast");
  const { data: blast, isLoading, isError, refetch } = useBlastRadius(prId);
  const resync = useResyncRepoIntel(repoId);
  const [view, setView] = useState<BlastView>("tree");
  const [resyncStarted, setResyncStarted] = useState(false);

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
    const impacted = impactedSymbols(blast);
    const quiet = quietSymbolCount(blast);
    body = (
      <div style={s.body}>
        <div style={s.stats}>
          {STAT_KEYS.map((k) => (
            <div key={k} style={s.stat}>
              <span style={s.statValue}>{stats[k]}</span>
              <span style={s.statLabel}>{t(`stat.${k}`)}</span>
            </div>
          ))}
        </div>
        {blast.degraded && (
          <div style={s.resyncRow}>
            <div role="status" style={s.notice}>
              {t("degraded", { reason: t(reasonKey(blast.reason)) })}
            </div>
            <Button
              size="sm"
              loading={resync.isPending}
              onClick={() => resync.mutate(undefined, { onSuccess: () => setResyncStarted(true) })}
            >
              {t("resync")}
            </Button>
            {resyncStarted && !resync.isError && <span style={s.note}>{t("resyncStarted")}</span>}
            {resync.isError && (
              <span role="alert" style={s.error}>
                {t("resyncFailed")}
              </span>
            )}
          </div>
        )}
        {limit != null && <div style={s.note}>{t("capped", { limit })}</div>}
        {!hasDownstream(blast) && !blast.degraded && (
          <div style={s.note}>{t("noDownstream", { count: blast.changed_symbols.length })}</div>
        )}
        {impacted.length > 0 && (
          <div style={s.toolbar}>
            {BLAST_VIEWS.map((v) => (
              <Button key={v} size="sm" active={view === v} aria-pressed={view === v} onClick={() => setView(v)}>
                {t(`view.${v}`)}
              </Button>
            ))}
          </div>
        )}
        {view === "graph" ? (
          <BlastGraph downstream={impacted} />
        ) : (
          <div style={s.sections}>
            {impacted.map((d, i) => (
              <SymbolSection
                key={d.symbol}
                impact={d}
                repoFullName={repoFullName}
                headSha={headSha}
                defaultOpen={isDefaultOpen(i)}
              />
            ))}
          </div>
        )}
        {impacted.length > 0 && quiet > 0 && <div style={s.note}>{t("quietSymbols", { count: quiet })}</div>}
        <PriorPrs prId={prId} repoFullName={repoFullName} />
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
