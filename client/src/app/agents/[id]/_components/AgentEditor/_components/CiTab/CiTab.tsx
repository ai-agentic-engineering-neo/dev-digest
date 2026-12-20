/* CiTab — the agent's CI: installations (with Outdated badges and "Update CI config"),
   the "Fail CI on" policy, the "Add to CI" wizard and the agent's CI runs. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Skeleton } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { CiRunsTable } from "@/components/ci-runs-table";
import { useCiInstallations, useCiRuns, useSetCiFailOn, useUpdateCiConfig } from "@/lib/hooks";
import { ExportWizard } from "./_components/ExportWizard";
import { FailOnSelector } from "./_components/FailOnSelector";
import { InstallationRow } from "./_components/InstallationRow";
import { FAIL_ON_OPTIONS, RUNS_PERIOD_DAYS, STATE_KEY } from "./constants";
import { anyOutdated, relativeAgo } from "./helpers";
import { s } from "./styles";

export function CiTab({ agent }: { agent: Agent }) {
  const t = useTranslations("ci.ciTab");
  const installations = useCiInstallations(agent.id);
  const runs = useCiRuns({ period_days: RUNS_PERIOD_DAYS, agent_id: agent.id });
  const update = useUpdateCiConfig(agent.id);
  const setFailOn = useSetCiFailOn();
  const [wizardOpen, setWizardOpen] = React.useState(false);
  const [failOnChanged, setFailOnChanged] = React.useState(false);

  const list = Array.isArray(installations.data) ? installations.data : [];
  const outdated = anyOutdated(list);

  return (
    <div style={s.wrap}>
      <section aria-label={t("heading")}>
        <div style={s.head}>
          <div>
            <h2 style={s.h2}>{t("heading")}</h2>
            <p style={s.subtitle}>{t("subtitle")}</p>
          </div>
          <div style={s.actions}>
            <Button
              kind="secondary"
              loading={update.isPending}
              disabled={!outdated}
              title={outdated ? undefined : t("upToDate")}
              onClick={() => update.mutate()}
            >
              {update.isPending ? t("updating") : t("update")}
            </Button>
            <Button kind="primary" icon="Plus" onClick={() => setWizardOpen(true)}>
              {t("add")}
            </Button>
          </div>
        </div>
      </section>

      {installations.isError ? (
        <ErrorState title={t("loadError")} body={installations.error.message} onRetry={() => installations.refetch()} />
      ) : installations.isLoading ? (
        <Skeleton />
      ) : list.length === 0 ? (
        <div style={s.empty}>
          <span style={s.emptyTitle}>{t("emptyTitle")}</span>
          <p style={s.muted}>{t("emptyBody")}</p>
        </div>
      ) : (
        <ul style={s.list}>
          {list.map((i) => (
            <InstallationRow
              key={i.id}
              installation={i}
              stateKey={STATE_KEY[i.state]}
              latestRunWhen={relativeAgo(i.latest_run?.ran_at)}
            />
          ))}
        </ul>
      )}

      {update.isError && <p role="alert" style={s.error}>{update.error.message}</p>}
      {update.data && (
        <ul aria-label={t("update")} style={s.results}>
          {update.data.results.map((r) => (
            <li key={r.installation_id}>
              {r.error ? (
                <span role="alert" style={s.error}>{t("updateError", { repo: r.repo, message: r.error.message })}</span>
              ) : r.pr_url ? (
                <a href={r.pr_url} target="_blank" rel="noopener noreferrer" style={s.link}>
                  {r.pr_url}
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <div>
        <FailOnSelector
          value={agent.ci_fail_on}
          options={FAIL_ON_OPTIONS}
          disabled={setFailOn.isPending}
          onChange={(v) =>
            setFailOn.mutate({ id: agent.id, ci_fail_on: v }, { onSuccess: () => setFailOnChanged(true) })
          }
        />
        {setFailOn.isError && <p role="alert" style={s.error}>{t("failOn.saveError", { message: setFailOn.error.message })}</p>}
        {failOnChanged && list.length > 0 && <p style={s.hint}>{t("failOn.outdatedHint")}</p>}
      </div>

      <section aria-label={t("runsTitle")}>
        <h3 style={s.h3}>{t("runsTitle")}</h3>
        {runs.isError ? (
          <ErrorState title={t("loadError")} body={runs.error.message} onRetry={() => runs.refetch()} />
        ) : runs.isLoading ? (
          <Skeleton />
        ) : (
          <CiRunsTable hideAgent runs={runs.data?.runs ?? []} />
        )}
      </section>

      {wizardOpen && <ExportWizard agent={agent} onClose={() => setWizardOpen(false)} />}
    </div>
  );
}
