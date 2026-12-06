/* BlastRadiusCard — what else a PR can break: stats, the server's summary, callers as GitHub
   links, and the endpoints and cron jobs that depend on each changed symbol. Everything that
   comes from the index is rendered as plain text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Card, SectionLabel, Skeleton } from "@devdigest/ui";
import type { BlastRadius, DownstreamImpact } from "@devdigest/shared";
import { usePrBlastRadius } from "@/lib/hooks/blast";
import { blastStats, callerHref, isDegradedReason, linkSha } from "./helpers";
import { s } from "./styles";

interface BlastRadiusCardProps {
  prId: string | null;
  /** The PR data's `dataUpdatedAt`: the blast is read once the PR (and its files) is stored. */
  prUpdatedAt: number;
  repoFullName: string | null;
  headSha: string;
}

export function BlastRadiusCard({ prId, prUpdatedAt, repoFullName, headSha }: BlastRadiusCardProps) {
  const t = useTranslations("blast");
  const query = usePrBlastRadius(prId, prUpdatedAt);

  return (
    <section aria-label={t("title")}>
      <SectionLabel icon="Activity">{t("title")}</SectionLabel>
      <Card>
        {query.data ? (
          <BlastContent blast={query.data} repoFullName={repoFullName} headSha={headSha} />
        ) : query.error ? (
          <div role="alert" style={s.status}>
            <span style={s.errorText}>
              {t("error")} {query.error.message}
            </span>
            <Button size="sm" icon="RefreshCw" onClick={() => void query.refetch()}>
              {t("retry")}
            </Button>
          </div>
        ) : (
          <div aria-busy="true" aria-label={t("loading")} style={s.body}>
            <Skeleton height={28} width="60%" />
            <Skeleton height={48} />
          </div>
        )}
      </Card>
    </section>
  );
}

function BlastContent({
  blast,
  repoFullName,
  headSha,
}: {
  blast: BlastRadius;
  repoFullName: string | null;
  headSha: string;
}) {
  const t = useTranslations("blast");
  const stats = blastStats(blast);
  const sha = linkSha(blast, headSha);
  const tiles = [
    { key: "symbols", value: stats.symbols },
    { key: "callers", value: stats.callers },
    { key: "endpoints", value: stats.endpoints },
    { key: "crons", value: stats.crons },
  ] as const;

  return (
    <div style={s.body}>
      {blast.degraded && (
        <div role="status" style={s.degraded}>
          <Badge color="var(--warn)" bg="var(--warn-bg)" icon="AlertTriangle">
            {t("degraded.label")}
          </Badge>
          {isDegradedReason(blast.reason) && <span>{t(`degraded.reason.${blast.reason}`)}</span>}
        </div>
      )}

      <div style={s.stats}>
        {tiles.map(({ key, value }) => (
          <div key={key} style={s.stat}>
            <span className="tnum" style={s.statValue}>
              {value}
            </span>
            <span style={s.statLabel}>{t(`stat.${key}`)}</span>
          </div>
        ))}
      </div>

      <span style={s.summary}>{blast.summary}</span>

      {blast.downstream.length === 0 ? (
        <span style={s.note}>
          {stats.symbols === 0 ? t("noSymbols") : t("noDownstream", { count: stats.symbols })}
        </span>
      ) : (
        <div style={s.groups}>
          {blast.downstream.map((group) => (
            <SymbolGroup key={group.symbol} group={group} repoFullName={repoFullName} sha={sha} />
          ))}
        </div>
      )}
    </div>
  );
}

function SymbolGroup({
  group,
  repoFullName,
  sha,
}: {
  group: DownstreamImpact;
  repoFullName: string | null;
  sha: string;
}) {
  const t = useTranslations("blast");
  return (
    <div style={s.group}>
      <h4 style={s.symbol}>{group.symbol}</h4>
      <ul style={s.callers}>
        {group.callers.map((caller) => {
          const label = t("callerLink", { file: caller.file, line: caller.line });
          const href = callerHref(repoFullName, sha, caller);
          return (
            <li key={`${caller.file}:${caller.line}`} style={s.caller}>
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" style={s.callerLink}>
                  {label}
                </a>
              ) : (
                <span>{label}</span>
              )}
              <span style={s.callerName}>{caller.name}</span>
            </li>
          );
        })}
      </ul>
      {group.endpoints_affected.length > 0 && (
        <div role="group" aria-label={t("endpoints")} style={s.chips}>
          {group.endpoints_affected.map((e) => (
            <Badge key={e} color="var(--accent-text)" bg="var(--accent-bg)">
              {e}
            </Badge>
          ))}
        </div>
      )}
      {group.crons_affected.length > 0 && (
        <div role="group" aria-label={t("crons")} style={s.chips}>
          {group.crons_affected.map((c) => (
            <Badge key={c} color="var(--warn)" bg="var(--warn-bg)">
              {c}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
