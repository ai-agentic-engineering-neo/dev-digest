"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon, SectionLabel, Skeleton } from "@devdigest/ui";
import type { IconName } from "@devdigest/ui";
import { githubBlobUrl } from "@/lib/github-urls";
import { useBlastRadius } from "@/lib/hooks/blast";
import { BLAST_VIEWS, type BlastView } from "./constants";
import { BlastGraph } from "./_components/BlastGraph";
import { BlastTree } from "./_components/BlastTree";
import { IndexDegradedNotice } from "./_components/IndexDegradedNotice";
import { PriorPrs } from "./_components/PriorPrs";

const CARD = "bg-bg-elevated border border-border rounded-lg p-4 flex flex-col gap-3";

interface BlastRadiusCardProps {
  prId: string;
  repoId: string;
  repoFullName: string | null;
  baseRef: string;
}

function Stat({ icon, value, label, extra }: { icon: IconName; value: number; label: string; extra?: string }) {
  const I = Icon[icon];
  return (
    <span className="inline-flex items-center gap-1.5">
      <I size={13} className="text-text-muted" />
      <b className="tnum text-text-primary font-semibold">{value}</b>
      {label}
      {extra && <span className="text-text-muted">({extra})</span>}
    </span>
  );
}

/** Blast radius block of the PR Brief: what else the diff can affect, read from the repo-intel index. */
export function BlastRadiusCard({ prId, repoId, repoFullName, baseRef }: BlastRadiusCardProps) {
  const t = useTranslations("blast");
  const { data, isLoading, isError, refetch } = useBlastRadius(prId);
  const [view, setView] = React.useState<BlastView>("tree");

  let body: React.ReactNode;
  if (isLoading) {
    body = (
      <>
        <Skeleton height={16} />
        <Skeleton height={16} width="70%" />
      </>
    );
  } else if (isError || !data) {
    body = (
      <div className="flex items-center gap-2">
        <span className="text-sm text-text-muted">{t("error")}</span>
        <Button size="sm" onClick={() => refetch()}>
          {t("retry")}
        </Button>
      </div>
    );
  } else {
    const linkFor = (file: string, line: number) =>
      repoFullName ? githubBlobUrl(repoFullName, data.ref ?? baseRef, file, line) : null;
    const { stats } = data;
    let main: React.ReactNode;
    if (data.changed_symbols.length === 0) {
      main = !data.degraded && <span className="text-sm text-text-muted">{t("noSymbols")}</span>;
    } else if (data.downstream.length === 0) {
      main = (
        <span className="text-sm text-text-muted">
          {t("noDownstream", { count: data.changed_symbols.length })}
        </span>
      );
    } else if (view === "tree") {
      main = (
        <BlastTree
          downstream={data.downstream}
          changedSymbols={data.changed_symbols}
          maxCallers={data.max_callers_per_symbol}
          linkFor={linkFor}
        />
      );
    } else {
      main = <BlastGraph downstream={data.downstream} factsByFile={data.facts_by_file} linkFor={linkFor} />;
    }
    body = (
      <>
        <div className="flex flex-wrap items-center gap-4 text-[12.5px] text-text-secondary">
          <Stat icon="Code" value={stats.symbols} label={t("stat.symbols")} />
          <Stat
            icon="CornerDownRight"
            value={stats.callers}
            label={t("stat.callers")}
            extra={stats.indirect_callers > 0 ? t("indirectCount", { count: stats.indirect_callers }) : undefined}
          />
          <Stat icon="Globe" value={stats.endpoints} label={t("stat.endpoints")} />
          <Stat icon="Clock" value={stats.crons} label={t("stat.crons")} />
          {data.downstream.length > 0 && (
            <div
              role="group"
              aria-label={t("view.label")}
              className="ml-auto flex gap-0.5 bg-bg-surface border border-border rounded-[7px] p-0.5"
            >
              {BLAST_VIEWS.map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                  className={`px-2.5 py-0.5 text-[11.5px] font-semibold rounded-[5px] capitalize ${
                    view === v ? "bg-bg-elevated text-text-primary" : "text-text-muted"
                  }`}
                >
                  {t(`view.${v}`)}
                </button>
              ))}
            </div>
          )}
        </div>
        {data.degraded && <IndexDegradedNotice reason={data.reason ?? "no_data"} repoId={repoId} prId={prId} />}
        {main}
      </>
    );
  }

  return (
    <div className={CARD}>
      <SectionLabel icon="Workflow">{t("title")}</SectionLabel>
      {body}
      <div className="h-px bg-border my-2" />
      <PriorPrs prId={prId} repoFullName={repoFullName} />
    </div>
  );
}
