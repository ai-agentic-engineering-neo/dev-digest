/* EvalsTab — Skill panel "Evals" tab: metrics of the latest finished run, the skill's eval cases
   (new / edit / delete / import / export), the host agent and the run-all trigger, recent runs.
   One overview request feeds the tiles, badge, running state and run list. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, Modal, Skeleton } from "@devdigest/ui";
import type { SkillListItem } from "@devdigest/shared";
import {
  useCancelEvalRun,
  useDeleteEvalCase,
  useEvalCases,
  useExportSkillCases,
  useRefreshWhenRunEnds,
  useSkillEvalOverview,
  useStartSkillEvalRun,
} from "@/lib/hooks/eval";
import { useAgents } from "@/lib/hooks/agents";
import { notify } from "@/lib/toast";
import { MetricTiles, RunConfirmModal } from "@/components/eval-metrics";
import { EvalCaseEditorModal } from "@/components/eval-case-editor";
import { EvalCaseRow } from "@/components/eval-case-row";
import { HostAgentSelect } from "./_components/HostAgentSelect";
import { ImportCasesModal } from "./_components/ImportCasesModal";
import { SkillRunsList } from "./_components/SkillRunsList";
import { exportFileName, passingBadge, pickHostAgentId, sortAgents } from "./helpers";
import { s } from "./styles";

type Editor = { kind: "new" } | { kind: "edit"; id: string } | null;

export function EvalsTab({ skill }: { skill: Pick<SkillListItem, "id" | "name"> }) {
  const t = useTranslations("eval");
  const overview = useSkillEvalOverview(skill.id);
  const cases = useEvalCases({ kind: "skill", id: skill.id });
  const agents = useAgents();
  const start = useStartSkillEvalRun(skill.id);
  const cancel = useCancelEvalRun();
  const remove = useDeleteEvalCase();
  const exporter = useExportSkillCases(skill.id);

  const [editor, setEditor] = React.useState<Editor>(null);
  const [importing, setImporting] = React.useState(false);
  const [confirmRun, setConfirmRun] = React.useState(false);
  const [deleting, setDeleting] = React.useState<{ id: string; name: string } | null>(null);
  const [pickedHost, setPickedHost] = React.useState<string | null>(null);

  const ov = overview.data;
  const running = ov?.running ?? null;
  useRefreshWhenRunEnds(!!running);

  const agentList = sortAgents(agents.data ?? []);
  const hostId = pickedHost ?? pickHostAgentId(agentList, ov);
  const list = cases.data ?? [];
  const badge = passingBadge(ov?.latest);
  const noAgents = !agents.isLoading && agentList.length === 0;

  const startRun = (trials: number) => {
    if (!hostId) return;
    start.mutate(
      { host_agent_id: hostId, trials },
      {
        onSuccess: () => setConfirmRun(false),
        onError: (e) => {
          setConfirmRun(false);
          notify.error(e instanceof Error ? e.message : String(e));
        },
      },
    );
  };

  const exportCases = () =>
    exporter.mutate(undefined, {
      onSuccess: (files) => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(files, null, 2)], { type: "application/json" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = exportFileName(skill.name);
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      },
      onError: () => notify.error(t("skillEvals.exportFailed")),
    });

  if (overview.isLoading) {
    return (
      <div role="status" aria-label={t("skillEvals.loadingTab")}>
        <Skeleton height={160} />
      </div>
    );
  }
  if (overview.isError && !ov) return <div role="alert">{t("skillEvals.loadError")}</div>;

  return (
    <div style={s.wrap}>
      {overview.connectionLost && (
        <div role="status" style={s.banner}>
          {t("skillEvals.connectionLost")}
        </div>
      )}
      <section>
        <div style={s.head}>
          <h2 style={s.h2}>{t("skillEvals.metricsTitle")}</h2>
        </div>
        <MetricTiles metrics={ov?.latest?.metrics ?? null} previous={ov?.previous?.metrics ?? null} />
      </section>

      <section>
        <div style={s.head}>
          <h2 style={s.h2}>{t("evalsTab.casesHeading")}</h2>
          <Badge color="var(--text-secondary)">
            {badge ? t("evalsTab.passing", { passing: badge.passed, total: badge.total }) : "—"}
          </Badge>
          <span style={s.spacer} />
          <Button size="sm" kind="secondary" icon="Plus" onClick={() => setEditor({ kind: "new" })}>
            {t("evalsTab.newCase")}
          </Button>
          <Button size="sm" kind="secondary" onClick={() => setImporting(true)}>
            {t("skillEvals.importCases")}
          </Button>
          <Button size="sm" kind="secondary" loading={exporter.isPending} disabled={list.length === 0} onClick={exportCases}>
            {t("skillEvals.exportCases")}
          </Button>
        </div>
        <div style={{ ...s.head, marginBottom: 12 }}>
          {agentList.length > 0 && <HostAgentSelect agents={agentList} value={hostId} onChange={setPickedHost} />}
          <span style={s.spacer} />
          {noAgents && <span style={s.hint}>{t("skillEvals.noAgentsHint")}</span>}
          {running ? (
            <>
              <Button size="sm" kind="secondary" disabled>
                {t("evalsTab.progress", { done: running.progress.completed, total: running.progress.total })}
              </Button>
              <Button size="sm" kind="ghost" onClick={() => cancel.mutate(running.id)}>
                {t("evalsTab.cancelRun")}
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              kind="primary"
              icon="Play"
              disabled={list.length === 0 || !hostId}
              title={noAgents ? t("skillEvals.noAgentsHint") : undefined}
              onClick={() => setConfirmRun(true)}
            >
              {t("evalsTab.runAll")}
            </Button>
          )}
        </div>

        {cases.isLoading ? (
          <div role="status" aria-label={t("evalsTab.loadingCases")}>
            <Skeleton height={120} />
          </div>
        ) : list.length === 0 ? (
          <EmptyState icon="FlaskConical" title={t("skillEvals.emptyTitle")} body={t("skillEvals.emptyBody")} />
        ) : (
          <ul style={s.list} data-testid="skill-case-list">
            {list.map((c) => (
              <EvalCaseRow
                key={c.id}
                c={c}
                onEdit={() => setEditor({ kind: "edit", id: c.id })}
                onDelete={() => setDeleting({ id: c.id, name: c.name })}
              />
            ))}
          </ul>
        )}
      </section>

      <section>
        <div style={s.head}>
          <h2 style={s.h2}>{t("skillEvals.recentRuns")}</h2>
        </div>
        <SkillRunsList runs={ov?.recent_runs ?? []} />
      </section>

      {editor && (
        <EvalCaseEditorModal
          owner={{ kind: "skill", id: skill.id, name: skill.name }}
          caseId={editor.kind === "edit" ? editor.id : undefined}
          onClose={() => setEditor(null)}
        />
      )}
      {importing && <ImportCasesModal skill={skill} onClose={() => setImporting(false)} />}
      {confirmRun && (
        <RunConfirmModal
          caseCount={list.length}
          pending={start.isPending}
          onConfirm={startRun}
          onClose={() => setConfirmRun(false)}
        />
      )}
      {deleting && (
        <Modal
          width={440}
          title={t("evalsTab.deleteTitle")}
          onClose={() => setDeleting(null)}
          footer={
            <div style={s.footer}>
              <Button kind="ghost" onClick={() => setDeleting(null)}>
                {t("evalsTab.cancel")}
              </Button>
              <Button
                kind="danger"
                loading={remove.isPending}
                onClick={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
              >
                {t("evalsTab.deleteConfirm")}
              </Button>
            </div>
          }
        >
          <div style={{ padding: 24, fontSize: 14 }}>{t("skillEvals.deleteBody", { name: deleting.name })}</div>
        </Modal>
      )}
    </div>
  );
}
