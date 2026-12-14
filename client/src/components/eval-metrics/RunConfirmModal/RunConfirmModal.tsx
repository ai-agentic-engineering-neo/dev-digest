/* RunConfirmModal — states what a run will cost in work (case count × trials) and lets the
   user pick trials (1–5) before anything starts. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Modal, Button, SelectInput } from "@devdigest/ui";

const TRIAL_OPTIONS = ["1", "2", "3", "4", "5"];

export function RunConfirmModal({
  caseCount,
  pending,
  onConfirm,
  onClose,
}: {
  caseCount: number;
  pending?: boolean;
  onConfirm: (trials: number) => void;
  onClose: () => void;
}) {
  const t = useTranslations("eval");
  const [trials, setTrials] = React.useState("1");
  return (
    <Modal
      width={460}
      title={t("runConfirm.title")}
      onClose={onClose}
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <Button kind="ghost" onClick={onClose}>
            {t("runConfirm.cancel")}
          </Button>
          <Button kind="primary" loading={pending} onClick={() => onConfirm(Number(trials))}>
            {t("runConfirm.start")}
          </Button>
        </div>
      }
    >
      <div style={{ padding: 24, display: "grid", gap: 14, fontSize: 14 }}>
        <div>{t("runConfirm.cases", { count: caseCount })}</div>
        <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>
          {t("runConfirm.trials")}
          <SelectInput value={trials} onChange={setTrials} options={TRIAL_OPTIONS} />
        </label>
        <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
          {t("runConfirm.total", { total: caseCount * Number(trials) })}
        </div>
      </div>
    </Modal>
  );
}
