/* BlastRadiusCard — what else a PR can break: stats, the server's summary, callers as GitHub
   links, and the endpoints and cron jobs that depend on each changed symbol. Everything that
   comes from the index is rendered as plain text. */
"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Card, Icon, SectionLabel, Skeleton } from "@devdigest/ui";
import type { BlastRadius, DownstreamImpact } from "@devdigest/shared";
import { usePrBlastRadius } from "@/lib/hooks/blast";
import { useReindexBlast } from "./hooks/useReindexBlast";
import { STAT_ICONS, blastStats, callerHref, isDegradedReason, linkSha } from "./helpers";
import { s } from "./styles";

interface BlastRadiusCardProps {
  prId: string | null;
  /** The PR's repository: enables the Re-index button of the incomplete-index mark. */
  repoId: string | null;
  /** The PR data's `dataUpdatedAt`: the blast is read once the PR (and its files) is stored. */
  prUpdatedAt: number;
  repoFullName: string | null;
  headSha: string;
}

/** Endpoints are blue, cron jobs orange (CSS variables of @devdigest/ui). */
const STAT_COLORS = {
  symbols: "var(--text-muted)",
  callers: "var(--text-muted)",
  endpoints: "var(--accent-text)",
  crons: "var(--warn)",
} as const;

export function BlastRadiusCard({ prId, repoId, prUpdatedAt, repoFullName, headSha }: BlastRadiusCardProps) {
  const t = useTranslations("blast");
  const query = usePrBlastRadius(prId, prUpdatedAt);

  return (
    <section aria-label={t("title")}>
      <SectionLabel icon="Activity">{t("title")}</SectionLabel>
      <Card>
        {query.data ? (
          <BlastContent
            blast={query.data}
            prId={prId}
            repoId={repoId}
            repoFullName={repoFullName}
            headSha={headSha}
          />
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
  prId,
  repoId,
  repoFullName,
  headSha,
}: {
  blast: BlastRadius;
  prId: string | null;
  repoId: string | null;
  repoFullName: string | null;
  headSha: string;
}) {
  const t = useTranslations("blast");
  const stats = blastStats(blast);
  const sha = linkSha(blast, headSha);
  // Only the first symbol starts open: it has the highest rank.
  const [open, setOpen] = useState<Set<string>>(() => new Set(blast.downstream.slice(0, 1).map((g) => g.symbol)));
  const toggle = (symbol: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(symbol)) next.add(symbol);
      return next;
    });
  const tiles = [
    { key: "symbols", value: stats.symbols },
    { key: "callers", value: stats.callers },
    { key: "endpoints", value: stats.endpoints },
    { key: "crons", value: stats.crons },
  ] as const;

  return (
    <div style={s.body}>
      {blast.degraded && <DegradedMark reason={blast.reason} prId={prId} repoId={repoId} />}

      <div style={s.stats}>
        {tiles.map(({ key, value }) => {
          const StatIcon = Icon[STAT_ICONS[key]];
          return (
            <div key={key} style={s.stat}>
              <StatIcon size={18} style={{ ...s.statIcon, color: STAT_COLORS[key] }} />
              <span className="tnum" style={s.statValue}>
                {value}
              </span>
              <span style={s.statLabel}>{t(`stat.${key}`)}</span>
            </div>
          );
        })}
      </div>

      <span style={s.summary}>{blast.summary}</span>

      {blast.downstream.length === 0 ? (
        <span style={s.note}>
          {stats.symbols === 0 ? t("noSymbols") : t("noDownstream", { count: stats.symbols })}
        </span>
      ) : (
        <div style={s.groups}>
          {blast.downstream.map((group) => (
            <SymbolGroup
              key={group.symbol}
              group={group}
              open={open.has(group.symbol)}
              onToggle={() => toggle(group.symbol)}
              repoFullName={repoFullName}
              sha={sha}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** The incomplete-index mark: why callers may be missing, and a button to rebuild the index. */
function DegradedMark({
  reason,
  prId,
  repoId,
}: {
  reason: string | undefined;
  prId: string | null;
  repoId: string | null;
}) {
  const t = useTranslations("blast");
  return (
    <div role="status" style={s.degraded}>
      <Badge color="var(--warn)" bg="var(--warn-bg)" icon="AlertTriangle">
        {t("degraded.label")}
      </Badge>
      {isDegradedReason(reason) && <span>{t(`degraded.reason.${reason}`)}</span>}
      {repoId && <ReindexButton repoId={repoId} prId={prId} />}
    </div>
  );
}

function ReindexButton({ repoId, prId }: { repoId: string; prId: string | null }) {
  const t = useTranslations("blast");
  const { start, running } = useReindexBlast(repoId, prId);
  return (
    <Button size="sm" icon="RefreshCw" loading={running} disabled={running} onClick={start}>
      {t("degraded.reindex")}
    </Button>
  );
}

function SymbolGroup({
  group,
  open,
  onToggle,
  repoFullName,
  sha,
}: {
  group: DownstreamImpact;
  open: boolean;
  onToggle: () => void;
  repoFullName: string | null;
  sha: string;
}) {
  const t = useTranslations("blast");
  const Chevron = open ? Icon.ChevronDown : Icon.ChevronRight;
  return (
    <div style={s.group}>
      <h4 style={s.symbol}>
        <button type="button" aria-expanded={open} onClick={onToggle} style={s.symbolToggle}>
          <Chevron size={14} aria-hidden="true" />
          <span>{group.symbol}</span>
          <span style={s.callerCount}>{t("callerCount", { count: group.callers.length })}</span>
        </button>
      </h4>
      {open && (
        <>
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
          <ChipGroup
            label={t("endpoints")}
            items={group.endpoints_affected}
            color="var(--accent-text)"
            bg="var(--accent-bg)"
          />
          <ChipGroup label={t("crons")} items={group.crons_affected} color="var(--warn)" bg="var(--warn-bg)" />
        </>
      )}
    </div>
  );
}

/** A labelled row of chips (endpoints or cron jobs); nothing when the list is empty. */
function ChipGroup({ label, items, color, bg }: { label: string; items: string[]; color: string; bg: string }) {
  if (items.length === 0) return null;
  return (
    <div role="group" aria-label={label} style={s.chipGroup}>
      <span style={s.chipCaption}>{label}</span>
      <div style={s.chips}>
        {items.map((item) => (
          <Badge key={item} color={color} bg={bg}>
            {item}
          </Badge>
        ))}
      </div>
    </div>
  );
}
