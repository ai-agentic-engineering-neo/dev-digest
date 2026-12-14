/* EvalsTab — Agent Editor "Evals" tab: metrics of the latest finished run, the agent's eval
   cases (edit / delete / confirm drafts) and the run-all trigger. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Badge, Button, EmptyState, Modal, Skeleton } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import {
  useCancelEvalRun,
  useDeleteEvalCase,
  useEvalCases,
  useEvalRuns,
  useRefreshWhenRunEnds,
  useStartEvalRun,
  useUpdateEvalCase,
} from "@/lib/hooks/eval";
import { finishedRuns, metricSeries } from "@/lib/eval-metrics";
import { notify } from "@/lib/toast";
import { MetricTiles, RunConfirmModal } from "@/components/eval-metrics";
import { EvalCaseEditorModal } from "@/components/eval-case-editor";
import { EvalCaseRow } from "@/components/eval-case-row";
import { passingCount } from "./helpers";
import { s } from "./styles";

type Editor = { kind: "new" } | { kind: "edit"; id: string } | null;

export function EvalsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("eval");
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const caseParam = search.get("case");

  const cases = useEvalCases({ kind: "agent", id: agent.id });
  const runs = useEvalRuns(agent.id);
  const start = useStartEvalRun(agent.id);
  const cancel = useCancelEvalRun();
  const update = useUpdateEvalCase();
  const remove = useDeleteEvalCase();

  const [editor, setEditor] = React.useState<Editor>(caseParam ? { kind: "edit", id: caseParam } : null);
  const [confirmRun, setConfirmRun] = React.useState(false);
  const [deleting, setDeleting] = React.useState<{ id: string; name: string } | null>(null);

  const runList = runs.data?.runs ?? [];
  const running = runList.find((r) => r.status === "running") ?? null;
  useRefreshWhenRunEnds(!!running);
  const finished = finishedRuns(runList);
  const list = cases.data ?? [];

  const closeEditor = () => {
    setEditor(null);
    if (caseParam) {
      const sp = new URLSearchParams(search.toString());
      sp.delete("case");
      router.replace(`${pathname}?${sp.toString()}`);
    }
  };

  const startRun = (trials: number) =>
    start.mutate(
      { trials },
      {
        onSuccess: () => setConfirmRun(false),
        onError: (e) => {
          setConfirmRun(false);
          notify.error(e instanceof Error ? e.message : String(e));
        },
      },
    );

  return (
    <div style={s.wrap}>
      <section>
        <div style={s.head}>
          <h2 style={s.h2}>{t("evalsTab.metricsTitle")}</h2>
          <Link href={`/eval/agents/${agent.id}`} style={s.link}>
            {t("evalsTab.viewDashboard")}
          </Link>
        </div>
        <MetricTiles
          metrics={finished[0]?.metrics ?? null}
          previous={finished[1]?.metrics ?? null}
          trends={{
            recall: metricSeries(runList, "recall"),
            precision: metricSeries(runList, "precision"),
            grounding_pass_rate: metricSeries(runList, "grounding_pass_rate"),
          }}
        />
      </section>

      <section>
        <div style={s.head}>
          <h2 style={s.h2}>{t("evalsTab.casesHeading")}</h2>
          {list.length > 0 && (
            <Badge color="var(--text-secondary)">
              {t("evalsTab.passing", { passing: passingCount(list), total: list.length })}
            </Badge>
          )}
          <span style={s.spacer} />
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
            <Button size="sm" kind="secondary" icon="Play" disabled={list.length === 0} onClick={() => setConfirmRun(true)}>
              {t("evalsTab.runAll")}
            </Button>
          )}
          <Button size="sm" kind="primary" icon="Plus" onClick={() => setEditor({ kind: "new" })}>
            {t("evalsTab.newCase")}
          </Button>
        </div>

        {cases.isLoading ? (
          <div role="status" aria-label={t("evalsTab.loadingCases")}>
            <Skeleton height={120} />
          </div>
        ) : list.length === 0 ? (
          <EmptyState icon="FlaskConical" title={t("evalsTab.emptyTitle")} body={t("evalsTab.emptyBody")} />
        ) : (
          <ul style={s.list}>
            {list.map((c) => (
              <EvalCaseRow
                key={c.id}
                c={c}
                onEdit={() => setEditor({ kind: "edit", id: c.id })}
                onDelete={() => setDeleting({ id: c.id, name: c.name })}
                onConfirm={() => update.mutate({ id: c.id, patch: { status: "confirmed" } })}
                confirming={update.isPending && update.variables?.id === c.id}
              />
            ))}
          </ul>
        )}
      </section>

      {editor && (
        <EvalCaseEditorModal
          owner={{ kind: "agent", id: agent.id, name: agent.name }}
          caseId={editor.kind === "edit" ? editor.id : undefined}
          onClose={closeEditor}
        />
      )}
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
          <div style={{ padding: 24, fontSize: 14 }}>{t("evalsTab.deleteBody", { name: deleting.name })}</div>
        </Modal>
      )}
    </div>
  );
}
