/* UnmappedFindings — findings of a file whose `start_line` is not in the rendered
   diff (e.g. an older head SHA), listed at the top of the file body so nothing is
   silently dropped. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import { FindingCard } from "@/components/findings/FindingCard";
import type { DiffFindingApi } from "../findings";
import { s } from "../styles";

export function UnmappedFindings({ findings, api }: { findings: FindingRecord[]; api: DiffFindingApi }) {
  const t = useTranslations("shell");
  if (findings.length === 0) return null;
  return (
    <div style={s.unmappedWrap}>
      <span style={s.unmappedTitle}>{t("diffViewer.unmappedTitle", { count: findings.length })}</span>
      {findings.map((f) => (
        <FindingCard
          key={f.id}
          f={f}
          onAction={(action) => api.onAction(f, action)}
          pending={api.isPending(f.id)}
          repoFullName={api.repoFullName}
          headSha={api.headSha}
        />
      ))}
    </div>
  );
}
