/* CandidateCard — one row in the conventions list.
   - inline-editable italic rule heading
   - evidence block: path:start-end + copy icon + monospace snippet
   - ConfidenceBar
   - right-side actions: Accept as Skill / Edit first / Reject (or Accepted + Undo) */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Card, Icon, IconBtn } from "@devdigest/ui";
import type { ConventionCandidate } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";
import { useToast } from "@/lib/toast";
import { useDeleteConvention, useUpdateConvention } from "@/lib/hooks";
import { ConfidenceBar } from "../ConfidenceBar/ConfidenceBar";
import { InlineEditableHeading } from "../InlineEditableHeading/InlineEditableHeading";

export function CandidateCard({
  candidate,
  repoId,
  repoFullName,
  defaultBranch,
}: {
  candidate: ConventionCandidate;
  repoId: string;
  repoFullName: string;
  defaultBranch: string;
}) {
  const t = useTranslations("conventions");
  const toast = useToast();
  const update = useUpdateConvention(repoId);
  const remove = useDeleteConvention(repoId);
  const [editingNow, setEditingNow] = React.useState(false);

  const saveRule = React.useCallback(
    async (rule: string) => {
      try {
        await update.mutateAsync({ conventionId: candidate.id, patch: { rule } });
        toast.success(t("toasts.ruleSaved"));
      } catch {
        toast.error(t("page.extractionFailed"));
      } finally {
        setEditingNow(false);
      }
    },
    [update, candidate.id, toast, t],
  );

  const toggleAccept = React.useCallback(
    async (accepted: boolean) => {
      try {
        await update.mutateAsync({ conventionId: candidate.id, patch: { accepted } });
      } catch {
        toast.error(t(accepted ? "toasts.acceptFailed" : "toasts.ruleSaved"));
      }
    },
    [update, candidate.id, toast, t],
  );

  const reject = React.useCallback(async () => {
    try {
      await remove.mutateAsync(candidate.id);
    } catch {
      toast.error(t("toasts.rejectFailed"));
    }
  }, [remove, candidate.id, toast, t]);

  const copyPath = React.useCallback(() => {
    void navigator.clipboard?.writeText(candidate.evidence_path);
  }, [candidate.evidence_path]);

  const blobUrl = githubBlobUrl(
    repoFullName,
    defaultBranch,
    candidate.evidence_path,
    candidate.start_line,
    candidate.end_line,
  );

  return (
    <Card>
      <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          <InlineEditableHeading
            value={candidate.rule}
            onSave={saveRule}
            saving={update.isPending && editingNow}
            saveLabel={t("card.saveRule")}
            cancelLabel={t("card.cancelRule")}
            editHint={t("card.editFirst")}
          />

          <EvidenceBlock
            path={candidate.evidence_path}
            startLine={candidate.start_line}
            endLine={candidate.end_line}
            snippet={candidate.evidence_snippet}
            blobUrl={blobUrl}
            onCopyPath={copyPath}
            copyLabel={t("card.evidenceCopy")}
          />

          <ConfidenceBar value={candidate.confidence} label={t("card.confidence")} />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 180 }}>
          {candidate.accepted ? (
            <>
              <Badge color="var(--ok)" bg="var(--ok-bg)" icon="Check">
                {t("card.accepted")}
              </Badge>
              <Button
                kind="ghost"
                size="sm"
                onClick={() => toggleAccept(false)}
                disabled={update.isPending}
              >
                {t("page.undo")}
              </Button>
            </>
          ) : (
            <>
              <Button
                kind="primary"
                size="sm"
                icon="Sparkles"
                onClick={() => toggleAccept(true)}
                loading={update.isPending}
              >
                {t("card.acceptAsSkill")}
              </Button>
              <Button
                kind="secondary"
                size="sm"
                icon="Edit"
                onClick={() => setEditingNow(true)}
                disabled={update.isPending || remove.isPending}
              >
                {t("card.editFirst")}
              </Button>
              <Button
                kind="ghost"
                size="sm"
                icon="X"
                onClick={reject}
                loading={remove.isPending}
              >
                {t("card.reject")}
              </Button>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}

function EvidenceBlock({
  path,
  startLine,
  endLine,
  snippet,
  blobUrl,
  onCopyPath,
  copyLabel,
}: {
  path: string;
  startLine: number;
  endLine: number;
  snippet: string;
  blobUrl: string;
  onCopyPath: () => void;
  copyLabel: string;
}) {
  const range = endLine && endLine !== startLine ? `${startLine}-${endLine}` : `${startLine}`;
  return (
    <div
      style={{
        border: "1px solid var(--border)",
        borderRadius: 8,
        overflow: "hidden",
        background: "var(--bg-primary)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "6px 10px",
          background: "var(--bg-surface)",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <a
          href={blobUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mono"
          style={{
            fontSize: 12,
            color: "var(--text-secondary)",
            textDecoration: "none",
          }}
        >
          {path}:{range}
          <Icon.ExternalLink size={11} style={{ marginLeft: 4, verticalAlign: "-2px" }} />
        </a>
        <IconBtn icon="Copy" label={copyLabel} size={24} onClick={onCopyPath} />
      </div>
      <pre
        className="mono"
        style={{
          margin: 0,
          padding: "10px 12px",
          fontSize: 12.5,
          lineHeight: 1.55,
          color: "var(--text-primary)",
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
        }}
      >
        {snippet}
      </pre>
    </div>
  );
}
