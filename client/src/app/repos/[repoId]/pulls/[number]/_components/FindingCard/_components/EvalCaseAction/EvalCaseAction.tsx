/* EvalCaseAction — "Turn into eval case" on a finding card. Disabled (with the reason in the
   tooltip) until the finding is accepted/dismissed and its review has a live agent; once a
   case exists it becomes a link to that case in the agent's Evals tab. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { useAgents } from "@/lib/hooks/agents";
import { usePrReviews } from "@/lib/hooks/reviews";
import { useFindingEvalLinks } from "@/lib/hooks/eval";
import { EvalCaseEditorModal } from "@/components/eval-case-editor";
import { evalDisabledReason } from "./helpers";

export function EvalCaseAction({ finding, prId }: { finding: FindingRecord; prId?: string | null }) {
  const t = useTranslations("prReview");
  const [open, setOpen] = React.useState(false);
  const reviews = usePrReviews(prId);
  const agents = useAgents();
  const links = useFindingEvalLinks(prId);

  const agentId = reviews.data?.find((r) => r.id === finding.review_id)?.agent_id ?? null;
  const agent = agents.data?.find((a) => a.id === agentId) ?? null;
  const existing = links.data?.links.find((l) => l.finding_id === finding.id);

  if (existing && agentId) {
    return (
      <Link href={`/agents/${agentId}?tab=evals&case=${existing.case_id}`} style={{ fontSize: 12.5 }}>
        {t("evalCase.exists")}
      </Link>
    );
  }

  const reason = evalDisabledReason({ finding, agentId, agentFound: !!agent });
  return (
    <>
      <Button
        kind="secondary"
        size="sm"
        icon="FlaskConical"
        disabled={reason != null}
        title={reason ? t(`evalCase.${reason}`) : undefined}
        onClick={() => setOpen(true)}
      >
        {t("evalCase.action")}
      </Button>
      {open && agent && (
        <EvalCaseEditorModal
          owner={{ kind: "agent", id: agent.id, name: agent.name }}
          findingId={finding.id}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
