/* BlastRadiusCard — what else a PR can break: stats, the server's summary, callers as GitHub
   links, and the endpoints and cron jobs that depend on each changed symbol. Everything that
   comes from the index is rendered as plain text. */
"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Card, Icon, Modal, SectionLabel, Skeleton, type IconName } from "@devdigest/ui";
import type { BlastRadius } from "@devdigest/shared";
import { usePrBlastRadius } from "@/lib/hooks/blast";
import { useReindexBlast } from "./hooks/useReindexBlast";
import { STAT_ICONS, blastStats, callerHref, isDegradedReason, linkSha } from "./helpers";
import { BlastGraph } from "./_components/BlastGraph";
import { BlastTree } from "./_components/BlastTree";
import { PriorPrs } from "./_components/PriorPrs";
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

type BlastView = "tree" | "graph";

const VIEWS = [
  { key: "tree", icon: "Menu" },
  { key: "graph", icon: "Workflow" },
] as const satisfies readonly { key: BlastView; icon: IconName }[];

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
        <PriorPrs prId={prId} prUpdatedAt={prUpdatedAt} repoFullName={repoFullName} />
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
  const [view, setView] = useState<BlastView>("tree");
  const [fullscreen, setFullscreen] = useState(false);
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

      <div style={s.viewBar}>
        <div role="group" aria-label={t("view.label")} style={s.viewSwitch}>
          {VIEWS.map(({ key, icon }) => (
            <Button
              key={key}
              size="sm"
              icon={icon}
              kind={view === key ? "primary" : "secondary"}
              aria-pressed={view === key}
              onClick={() => setView(key)}
            >
              {t(`view.${key}`)}
            </Button>
          ))}
        </div>
        {view === "graph" && blast.downstream.length > 0 && (
          <Button size="sm" onClick={() => setFullscreen(true)}>
            {t("view.fullscreen")}
          </Button>
        )}
      </div>

      {view === "tree" ? (
        <BlastTree blast={blast} repoFullName={repoFullName} sha={sha} />
      ) : (
        <BlastGraph blast={blast} repoFullName={repoFullName} sha={sha} />
      )}
      {fullscreen && (
        <Modal width={1200} title={t("graph.title")} onClose={() => setFullscreen(false)}>
          <BlastGraph blast={blast} repoFullName={repoFullName} sha={sha} />
        </Modal>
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
