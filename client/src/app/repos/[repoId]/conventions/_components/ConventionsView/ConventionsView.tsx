/* ConventionsView — header + bulk actions + candidate list + Create-Skill modal. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { ApiError } from "@/lib/api";
import { relativeTime } from "@/lib/relative-time";
import { useToast } from "@/lib/toast";
import {
  useBulkUpdateConventions,
  useConventions,
  useExtractConventions,
} from "@/lib/hooks";
import { CandidateCard } from "../CandidateCard/CandidateCard";
import { CreateSkillModal } from "../CreateSkillModal/CreateSkillModal";

export function ConventionsView({
  repoId,
  repoFullName,
  defaultBranch,
}: {
  repoId: string;
  repoFullName: string;
  defaultBranch: string;
}) {
  const t = useTranslations("conventions");
  const toast = useToast();
  const { data, isLoading, isError, error, refetch } = useConventions(repoId);
  const extract = useExtractConventions(repoId);
  const bulk = useBulkUpdateConventions(repoId);

  const [modalOpen, setModalOpen] = React.useState(false);
  // After an extract, remember the sample count locally (not persisted server-side).
  const [sampleCount, setSampleCount] = React.useState<number | null>(null);

  const candidates = data?.candidates ?? [];
  const pending = candidates.filter((c) => !c.accepted);
  const accepted = candidates.filter((c) => c.accepted);
  const scannedAt = data?.scannedAt ?? null;
  const hasAny = candidates.length > 0;

  const runExtract = React.useCallback(async () => {
    try {
      const res = await extract.mutateAsync();
      setSampleCount(res.sampleCount);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : t("page.extractionFailed");
      toast.error(msg);
    }
  }, [extract, toast, t]);

  const runBulk = React.useCallback(
    async (action: "acceptAll" | "rejectAll") => {
      try {
        const res = await bulk.mutateAsync(action);
        toast.success(t("toasts.bulkDone", { action, count: res.updated }));
      } catch {
        toast.error(t("page.extractionFailed"));
      }
    },
    [bulk, toast, t],
  );

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 20,
        padding: "24px 32px 44px",
      }}
    >
      <Header
        repoFullName={repoFullName}
        sampleCount={sampleCount}
        scannedAt={scannedAt}
        hasAny={hasAny}
        acceptedCount={accepted.length}
        extracting={extract.isPending}
        onRescan={runExtract}
        onOpenCreate={() => setModalOpen(true)}
        t={t}
      />

      {hasAny && pending.length > 0 && (
        <div style={{ display: "flex", gap: 8 }}>
          <Button
            kind="secondary"
            icon="Check"
            onClick={() => runBulk("acceptAll")}
            loading={bulk.isPending && bulk.variables === "acceptAll"}
          >
            {t("page.acceptAll", { count: pending.length })}
          </Button>
          <Button
            kind="ghost"
            icon="X"
            onClick={() => runBulk("rejectAll")}
            loading={bulk.isPending && bulk.variables === "rejectAll"}
          >
            {t("page.rejectAll")}
          </Button>
        </div>
      )}

      {isLoading ? (
        <>
          <Skeleton height={80} />
          <Skeleton height={80} />
        </>
      ) : isError ? (
        <ErrorState
          title={t("page.extractionFailed")}
          body={error instanceof ApiError ? error.message : t("page.loadError")}
          onRetry={() => refetch()}
        />
      ) : !hasAny ? (
        <EmptyState
          icon="ListChecks"
          title={t("page.empty.title")}
          body={t("page.empty.body")}
          cta={t("page.empty.cta")}
          onCta={runExtract}
          ctaLoading={extract.isPending}
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {candidates.map((c) => (
            <CandidateCard
              key={c.id}
              candidate={c}
              repoId={repoId}
              repoFullName={repoFullName}
              defaultBranch={defaultBranch}
            />
          ))}
        </div>
      )}

      {modalOpen && <CreateSkillModal repoId={repoId} onClose={() => setModalOpen(false)} />}
    </div>
  );
}

function Header({
  repoFullName,
  sampleCount,
  scannedAt,
  hasAny,
  acceptedCount,
  extracting,
  onRescan,
  onOpenCreate,
  t,
}: {
  repoFullName: string;
  sampleCount: number | null;
  scannedAt: string | null;
  hasAny: boolean;
  acceptedCount: number;
  extracting: boolean;
  onRescan: () => void;
  onOpenCreate: () => void;
  t: (key: string, values?: Record<string, number | string>) => string;
}) {
  const parts: string[] = [];
  if (sampleCount != null) {
    parts.push(t("page.subtitlePrefix") + t("page.subtitleFiles", { count: sampleCount }));
  }
  if (scannedAt) {
    parts.push(t("page.subtitleScanAt", { time: relativeTime(scannedAt) }).trim());
  }
  const subtitle = parts.length > 0 ? parts.join(" ") : t("page.subtitleNeverScanned");
  const rescanLabel = extracting
    ? t("page.scanning")
    : hasAny
      ? t("page.rescan")
      : t("page.runExtraction");

  return (
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>
          {t("page.title")}
          <span className="mono" style={{ color: "var(--accent)" }}>
            {repoFullName}
          </span>
        </h1>
        <p style={{ color: "var(--text-secondary)", fontSize: 13, margin: "4px 0 0" }}>{subtitle}</p>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <Button
          kind="primary"
          icon="Sparkles"
          onClick={onOpenCreate}
          disabled={acceptedCount === 0}
        >
          {t("page.createSkillButton", { count: acceptedCount })}
        </Button>
        <Button kind="secondary" icon="RefreshCw" onClick={onRescan} loading={extracting}>
          {rescanLabel}
        </Button>
      </div>
    </div>
  );
}
