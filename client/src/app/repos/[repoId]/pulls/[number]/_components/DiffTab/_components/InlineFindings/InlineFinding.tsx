"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { useFindingAction } from "@/lib/hooks/reviews";
import { FindingCard } from "@/app/repos/[repoId]/pulls/[number]/_components/FindingCard";

/** A FindingCard under its diff row, with Accept / Dismiss wired to the existing endpoint and a × close. */
export function InlineFinding({
  finding,
  prId,
  repoFullName,
  headSha,
  onClose,
}: {
  finding: FindingRecord;
  prId: string;
  repoFullName: string | null;
  headSha: string | null;
  onClose: (id: string) => void;
}) {
  const t = useTranslations("prReview.smartDiff");
  const action = useFindingAction();
  return (
    <div style={{ position: "relative", margin: "6px 12px 8px 56px" }}>
      <FindingCard
        f={finding}
        defaultExpanded
        pending={action.isPending}
        repoFullName={repoFullName}
        headSha={headSha}
        onAction={(kind, reply) => action.mutate({ findingId: finding.id, action: kind, reply, prId })}
      />
      <button
        type="button"
        aria-label={t("closeFinding")}
        onClick={() => onClose(finding.id)}
        style={{
          position: "absolute",
          top: 8,
          right: 8,
          border: "none",
          background: "transparent",
          color: "var(--text-muted)",
          cursor: "pointer",
          display: "inline-flex",
        }}
      >
        <Icon.X size={14} />
      </button>
    </div>
  );
}
