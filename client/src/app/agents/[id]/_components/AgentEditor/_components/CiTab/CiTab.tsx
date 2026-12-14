/* CiTab — agent "CI" tab: deployments (installations), Fail CI on, Update CI config, Add to CI. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { useCiOverview, useCiUpdate } from "@/lib/hooks/ci";
import { useUpdateAgent } from "@/lib/hooks/agents";
import { FailCiOnControl } from "./_components/FailCiOnControl";
import { InstallationRow } from "./_components/InstallationRow";
import { UpdateResults } from "./_components/UpdateResults";

export function CiTab({
  agent,
  onAddToCi,
  addBlockedReason,
}: {
  agent: Agent;
  onAddToCi?: () => void;
  /** Tooltip text when "Add to CI" is unavailable for this agent. */
  addBlockedReason?: string | null;
}) {
  const t = useTranslations("ci.ciTab");
  const overview = useCiOverview(agent.id);
  const update = useCiUpdate();
  const updateAgent = useUpdateAgent();
  const [failOnChanged, setFailOnChanged] = React.useState(false);

  if (overview.isLoading) return <Skeleton height={160} />;
  if (overview.isError || !overview.data) {
    return <ErrorState title={t("loadError")} onRetry={() => overview.refetch()} />;
  }

  const installs = overview.data.installations;
  const count = installs.length;
  const now = Date.now();
  const blocked = !!addBlockedReason;
  const addProps = { disabled: blocked || !onAddToCi, title: addBlockedReason ?? undefined };

  return (
    <div style={{ display: "grid", gap: 20, maxWidth: 820 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <h2 style={{ fontSize: 16, fontWeight: 700 }}>{t("heading")}</h2>
        {count > 0 && <Badge color="var(--ok)">{t("activeBadge", { count })}</Badge>}
        <div style={{ marginLeft: "auto", display: "flex", gap: 10 }}>
          <Button
            kind="secondary"
            size="sm"
            disabled={count === 0 || update.isPending}
            loading={update.isPending}
            onClick={() => update.mutate(agent.id)}
          >
            {update.isPending ? t("updating") : t("update")}
          </Button>
          <Button kind="primary" size="sm" icon="Plus" onClick={onAddToCi} {...addProps}>
            {t("add")}
          </Button>
        </div>
      </div>

      <FailCiOnControl
        value={agent.ci_fail_on}
        disabled={updateAgent.isPending}
        onChange={(ci_fail_on) => {
          updateAgent.mutate({ id: agent.id, patch: { ci_fail_on } });
          setFailOnChanged(true);
        }}
      />
      {failOnChanged && count > 0 && (
        <div role="status" style={{ fontSize: 13, color: "var(--warn)" }}>
          {t("failOnNotice")}
        </div>
      )}

      {update.data && <UpdateResults results={update.data.results} />}

      {count === 0 ? (
        <EmptyState
          icon="Workflow"
          title={t("emptyTitle")}
          body={t("emptyBody")}
          cta={blocked ? undefined : t("add")}
          onCta={blocked ? undefined : onAddToCi}
        />
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {installs.map((inst) => (
            <InstallationRow key={inst.id} inst={inst} now={now} />
          ))}
          <button
            type="button"
            onClick={onAddToCi}
            {...addProps}
            style={{
              padding: "12px 16px",
              borderRadius: 10,
              border: "1px dashed var(--border-strong)",
              background: "transparent",
              color: "var(--text-secondary)",
              textAlign: "left",
            }}
          >
            {t("addRepository")}
          </button>
        </div>
      )}
    </div>
  );
}
