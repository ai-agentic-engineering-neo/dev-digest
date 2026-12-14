/* GroupedFindings — the "Findings" section of the PR Findings tab: the latest
   done review of each agent, similar findings grouped into one card. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel } from "@devdigest/ui";
import type { ReviewRecord } from "@devdigest/shared";
import { FindingCard } from "@/components/finding-card";
import { useFindingAction } from "@/lib/hooks/reviews";
import { buildGroupedView } from "./helpers";
import { s } from "./styles";
import { GroupCard } from "./_components/GroupCard";

export function GroupedFindings({
  prId,
  reviews,
  repoFullName,
  headSha,
}: {
  prId: string;
  reviews: ReviewRecord[];
  repoFullName?: string | null;
  headSha?: string | null;
}) {
  const t = useTranslations("prReview");
  const action = useFindingAction();
  const view = React.useMemo(() => buildGroupedView(reviews), [reviews]);
  const { groups, singles } = view.result;
  if (groups.length === 0 && singles.length === 0) return null;

  const pendingId = action.isPending ? (action.variables?.findingId ?? null) : null;
  const act = (findingId: string, kind: "accept" | "dismiss") =>
    action.mutate({ findingId, action: kind, prId });

  return (
    <div style={s.section}>
      <SectionLabel
        icon="AlertOctagon"
        right={<span style={s.hint}>{t("findingsGroup.hint")}</span>}
      >
        {t("findingsGroup.title")}
      </SectionLabel>

      {groups.map((g) => (
        <GroupCard
          key={g.key}
          group={g}
          byId={view.byId}
          prId={prId}
          repoFullName={repoFullName}
          headSha={headSha}
          pendingId={pendingId}
          onAction={act}
        />
      ))}

      {singles.map((single) => {
        const f = view.byId.get(single.id);
        if (!f) return null;
        return (
          <div key={f.id}>
            <div style={s.author}>{single.agent_name}</div>
            <FindingCard
              f={f}
              prId={prId}
              repoFullName={repoFullName}
              headSha={headSha}
              pending={pendingId === f.id}
              onAction={(a) => (a === "accept" || a === "dismiss") && act(f.id, a)}
            />
          </div>
        );
      })}
    </div>
  );
}
