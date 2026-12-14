/* EvalCaseEditorModal — create an eval case from a finding (`findingId`), edit one
   (`caseId`) or start a blank one (neither). Loads the source, then hands a draft to the form. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Modal, Skeleton, Button } from "@devdigest/ui";
import type { EvalCase } from "@devdigest/shared";
import { useEvalCase, useEvalCasePreview } from "@/lib/hooks/eval";
import { CaseEditorBody } from "./_components/CaseEditorBody";
import { blankDraft, draftFromCase, draftFromPreview, toInlineError, type CaseDraft, type CaseOwner } from "./helpers";
import { s } from "./styles";

export function EvalCaseEditorModal({
  owner,
  findingId,
  caseId,
  onClose,
  onSaved,
}: {
  /** Whose case this is: an agent or a skill. */
  owner: CaseOwner;
  findingId?: string;
  caseId?: string;
  onClose: () => void;
  onSaved?: (c: EvalCase) => void;
}) {
  const t = useTranslations("eval");
  const [scope, setScope] = React.useState<"pr" | "file">("pr");
  const preview = useEvalCasePreview(findingId, scope, !!findingId && !caseId);
  const existing = useEvalCase(caseId);

  const source = caseId ? existing : findingId ? preview : null;
  let draft: CaseDraft | null = null;
  if (!source) draft = blankDraft();
  else if (source.data) draft = caseId ? draftFromCase(existing.data!) : draftFromPreview(preview.data!);

  if (!draft) {
    return (
      <Modal width={560} title={t("caseEditor.newTitle")} onClose={onClose}>
        <div style={s.state}>
          {source?.isError ? (
            <div role="alert">
              {toInlineError(source.error).message}
              <div style={{ marginTop: 12 }}>
                {scope === "file" && (
                  <Button size="sm" kind="secondary" onClick={() => setScope("pr")}>
                    {t("caseEditor.backToPr")}
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div role="status" aria-label={t("caseEditor.loading")}>
              <Skeleton height={120} />
            </div>
          )}
        </div>
      </Modal>
    );
  }

  return (
    <CaseEditorBody
      key={`${caseId ?? findingId ?? "new"}:${scope}`}
      draft={draft}
      owner={owner}
      caseId={caseId}
      onClose={onClose}
      onSaved={onSaved}
      onTrimToFile={draft.too_large && scope === "pr" ? () => setScope("file") : undefined}
    />
  );
}
