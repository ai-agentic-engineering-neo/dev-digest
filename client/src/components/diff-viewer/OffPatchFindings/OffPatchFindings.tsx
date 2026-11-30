/* OffPatchFindings — findings whose start line isn't in the file's patch, listed
   at the end of the file so none is silently dropped. */
"use client";

import { useTranslations } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import type { DiffFindingApi } from "../findings";

export function OffPatchFindings({
  findings,
  renderFinding,
}: {
  findings: FindingRecord[];
  renderFinding: DiffFindingApi["renderFinding"];
}) {
  const t = useTranslations("shell");
  if (findings.length === 0) return null;
  return (
    <div className="mx-3.5 mb-1 ml-[58px] mt-1 flex flex-col gap-2 border-t border-border pt-2.5">
      <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
        {t("diffViewer.offPatchTitle", { count: findings.length })}
      </span>
      {findings.map((f) => (
        <div key={f.id}>{renderFinding(f)}</div>
      ))}
    </div>
  );
}
