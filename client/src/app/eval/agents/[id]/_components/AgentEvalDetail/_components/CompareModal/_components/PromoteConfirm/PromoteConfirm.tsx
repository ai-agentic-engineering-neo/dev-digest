/* PromoteConfirm — confirm dialog before restoring a run's frozen system prompt onto the agent:
   plain-text line diff, config differences, in-progress note. Pure: the parent owns the request. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Modal, Button } from "@devdigest/ui";
import type { Agent, EvalRunDetail } from "@devdigest/shared";
import { lineDiff, runConfigDiffs } from "../../helpers";
import { DiffView } from "../DiffView";

export function PromoteConfirm({
  agent,
  run,
  running,
  pending,
  error,
  onConfirm,
  onCancel,
}: {
  agent: Agent;
  run: EvalRunDetail;
  running: boolean;
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("eval");
  const diff = React.useMemo(() => lineDiff(agent.system_prompt, run.system_prompt), [agent.system_prompt, run.system_prompt]);
  const configDiffs = runConfigDiffs(run, agent);
  const v = run.agent_version;

  return (
    <Modal
      width={680}
      title={t("compare.promote.title", { version: v })}
      subtitle={t("compare.promote.subtitle", { name: agent.name, from: agent.version, to: v })}
      onClose={onCancel}
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Button kind="ghost" onClick={onCancel}>
            {t("compare.promote.cancel")}
          </Button>
          <Button kind="primary" disabled={pending} aria-busy={pending} onClick={onConfirm}>
            {pending ? t("compare.promote.busy") : t("compare.promote.confirm")}
          </Button>
        </div>
      }
    >
      <div style={{ padding: 24, display: "grid", gap: 16 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>{t("compare.promote.diffHeading", { version: v })}</div>
          <DiffView lines={diff} label={t("compare.promptDiff")} />
        </div>
        <div style={{ fontSize: 13 }}>{t("compare.promote.note")}</div>
        {configDiffs.length > 0 && (
          <div style={{ fontSize: 13, display: "grid", gap: 4 }}>
            <div style={{ fontSize: 12, fontWeight: 700 }}>{t("compare.promote.configHeading")}</div>
            {configDiffs.map((d) => (
              <div key={d.key}>
                {t("compare.promote.configRow", { field: t(`compare.promote.configField.${d.key}`), run: d.run, current: d.current })}
              </div>
            ))}
            <div style={{ color: "var(--text-muted)" }}>{t("compare.promote.measuredWith", { version: v })}</div>
          </div>
        )}
        {running && <div style={{ fontSize: 13, color: "var(--text-muted)" }}>{t("compare.promote.running")}</div>}
        {error && (
          <div role="alert" style={{ fontSize: 13, color: "var(--crit)" }}>
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
}
