/* EvalsTab — the agent's regression set: metric cards from its latest suite
   run, the eval cases (run / edit / delete / confirm a draft), "Run all evals"
   with a 2 s poll until the run ends, and the runs table with compare. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon, IconBtn, Skeleton } from "@devdigest/ui";
import type { Agent, EvalCase } from "@devdigest/shared";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EvalCaseEditor } from "@/components/eval-case-editor";
import { MetricTile, RunsTable, SectionTitle } from "@/components/eval-runs";
import { isRunActive, METRIC_COLOR, NO_VALUE, summaryCards } from "@/lib/eval-metrics";
import {
  useDeleteEvalCase,
  useEvalCases,
  useEvalRun,
  useEvalRuns,
  useEvalSummary,
  useStartCaseRun,
  useStartSuiteRun,
  useUpdateEvalCase,
} from "@/lib/hooks/evals";
import { CASE_STATE_ICON, SUMMARY_DAYS, TILE_KEYS, TILE_LABEL_KEY, TRACES_COLOR } from "./constants";
import { caseResultLine, caseState, expectationLabel, hasActiveCase, isDraftCase, passingCount } from "./helpers";
import { s } from "./styles";

type Editing = { kind: "new" } | { kind: "edit"; evalCase: EvalCase };

export function EvalsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("eval");
  const cases = useEvalCases(agent.id);
  const summary = useEvalSummary(agent.id, SUMMARY_DAYS);
  const runs = useEvalRuns(agent.id);
  const [editing, setEditing] = React.useState<Editing | null>(null);
  const [deleting, setDeleting] = React.useState<EvalCase | null>(null);
  const [runId, setRunId] = React.useState<string | null>(null);
  const startSuite = useStartSuiteRun(agent.id);
  const startCase = useStartCaseRun();
  const update = useUpdateEvalCase();
  const remove = useDeleteEvalCase();
  const run = useEvalRun(runId, { poll: true });

  const list = cases.data ?? [];
  const running = startSuite.isPending || isRunActive(run.data) || (!!runId && run.isLoading);
  const canRun = hasActiveCase(list);
  const runError = startSuite.error ?? startCase.error;

  return (
    <div style={s.wrap}>
      <section aria-label={t("evalsTab.metricsTitle")}>
        <SectionTitle
          icon="Activity"
          right={
            <Link href={`/evals/${agent.id}`} style={s.link}>
              {t("evalsTab.viewDashboard")}
            </Link>
          }
        >
          {t("evalsTab.metricsTitle")}
        </SectionTitle>
        <div style={s.cards}>
          {summary.isLoading && <Skeleton height={96} />}
          {summary.data &&
            summaryCards(summary.data)
              .filter((c) => TILE_KEYS.includes(c.key as (typeof TILE_KEYS)[number]))
              .map((c) => (
                <MetricTile
                  key={c.key}
                  label={t(`evalsTab.tiles.${TILE_LABEL_KEY[c.key as keyof typeof TILE_LABEL_KEY]}`)}
                  value={c.value}
                  color={c.key === "cases_passed" ? TRACES_COLOR : METRIC_COLOR[c.key as keyof typeof METRIC_COLOR]}
                  delta={c.delta}
                  sub={
                    c.key === "grounding_pass_rate"
                      ? t("evalsTab.invalidCitations", {
                          count: summary.data?.latest?.metrics?.invalid_citations ?? NO_VALUE,
                        })
                      : undefined
                  }
                />
              ))}
        </div>
      </section>

      <section aria-label={t("evalsTab.casesHeading")}>
        <div style={s.head}>
          <div style={s.headLeft}>
            <h2 style={s.h2}>{t("evalsTab.casesHeading")}</h2>
            {list.length > 0 && <span style={s.chip}>{t("evalsTab.passing", { passed: passingCount(list), total: list.length })}</span>}
          </div>
          <div style={s.actionsRight}>
            {!canRun && <span style={s.hint}>{t("evalsTab.addFirst")}</span>}
            <Button kind="secondary" icon="Play" disabled={!canRun || running} onClick={() => startSuite.mutate(undefined, { onSuccess: (r) => setRunId(r.id) })}>
              {running ? t("evalsTab.running") : t("evalsTab.runAll")}
            </Button>
            <Button kind="primary" icon="Plus" onClick={() => setEditing({ kind: "new" })}>
              {t("evalsTab.newCase")}
            </Button>
          </div>
        </div>
        {runError && (
          <p role="alert" style={s.error}>
            {runError.message}
          </p>
        )}
        {cases.isLoading && <Skeleton height={64} />}
        {cases.data && list.length === 0 && <p style={s.muted}>{t("evalsTab.emptyCases")}</p>}
        <ul style={s.list}>
          {list.map((c) => {
            const result = caseResultLine(c);
            const expectation = expectationLabel(c);
            const state = CASE_STATE_ICON[caseState(c)];
            const StateIcon = Icon[state.icon];
            return (
              <li key={c.id} style={s.row}>
                <span style={s.stateIcon(state.color)}>
                  <StateIcon size={16} />
                </span>
                <span style={s.nameBlock}>
                  <span title={c.name} style={s.name}>
                    {c.name}
                  </span>
                  <span style={s.detail}>
                    {result.key === "never" ? t("evalsTab.neverRun") : t("evalsTab.result", result.values)}
                  </span>
                </span>
                {isDraftCase(c) && <Badge>{t("evalsTab.draft")}</Badge>}
                <span style={{ ...s.caseChip, marginLeft: "auto" }}>
                  {expectation.key === "assertNot" ? t("evalsTab.assertNot") : t("evalsTab.expects", expectation.values)}
                </span>
                <span style={s.actions}>
                  {isDraftCase(c) && (
                    <IconBtn
                      icon="Check"
                      label={t("evalsTab.confirmCase", { name: c.name })}
                      onClick={() => update.mutate({ id: c.id, patch: { status: "active" } })}
                    />
                  )}
                  <IconBtn
                    icon="Play"
                    label={t("evalsTab.runCase", { name: c.name })}
                    onClick={() => startCase.mutate(c.id, { onSuccess: (r) => setRunId(r.id) })}
                  />
                  <IconBtn icon="Edit" label={t("evalsTab.editCase", { name: c.name })} onClick={() => setEditing({ kind: "edit", evalCase: c })} />
                  <IconBtn icon="Trash" danger label={t("evalsTab.deleteCase", { name: c.name })} onClick={() => setDeleting(c)} />
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-label={t("evalsTab.runsHeading")}>
        <h2 style={s.h2}>{t("evalsTab.runsHeading")}</h2>
        <RunsTable agentId={agent.id} currentVersion={agent.version} runs={runs.data ?? []} />
      </section>

      {editing && (
        <EvalCaseEditor
          key={editing.kind === "edit" ? editing.evalCase.id : "new"}
          agentId={agent.id}
          initial={editing.kind === "edit" ? editing.evalCase : null}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={t("evalsTab.deleteTitle")}
          message={t("evalsTab.deleteMessage", { name: deleting.name })}
          confirmLabel={t("evalsTab.delete")}
          onConfirm={() => {
            remove.mutate(deleting.id);
            setDeleting(null);
          }}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
