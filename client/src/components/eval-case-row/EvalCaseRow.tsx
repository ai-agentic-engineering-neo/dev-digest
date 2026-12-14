/* EvalCaseRow — one eval case: status icon, name, expected-vs-found, tag, Draft/Confirm (agent cases only), Edit, Delete. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon, IconBtn } from "@devdigest/ui";
import type { EvalCase } from "@devdigest/shared";
import { TruncatedText } from "@/components/eval-metrics";
import { caseTag } from "./helpers";
import { s } from "./styles";

export function EvalCaseRow({
  c,
  onEdit,
  onDelete,
  onConfirm,
  confirming,
}: {
  c: EvalCase;
  onEdit: () => void;
  onDelete: () => void;
  /** Omit for owners without drafts (skills). */
  onConfirm?: () => void;
  confirming?: boolean;
}) {
  const t = useTranslations("eval");
  const lr = c.last_result;
  const StatusIcon = !lr ? Icon.Dot : lr.status === "passed" ? Icon.Check : lr.status === "failed" ? Icon.X : Icon.AlertTriangle;
  const color = !lr ? "var(--text-muted)" : lr.status === "passed" ? "var(--ok)" : "var(--crit)";
  const tag = caseTag(c);
  return (
    <li style={s.row}>
      <span title={lr ? t(`caseStatus.${lr.status}`) : t("caseStatus.neverRun")} style={{ color, display: "flex" }}>
        <StatusIcon size={16} aria-label={lr ? t(`caseStatus.${lr.status}`) : t("caseStatus.neverRun")} />
      </span>
      <TruncatedText text={c.name} mono maxWidth={260} />
      <span style={s.muted}>
        {lr ? t("evalsTab.expectedGot", { expected: lr.expected_count, found: lr.found_count }) : t("caseStatus.neverRun")}
      </span>
      {tag && <Badge mono>{tag}</Badge>}
      {c.status === "draft" && onConfirm && (
        <>
          <Badge color="var(--warn, var(--text-secondary))">{t("caseStatus.draft")}</Badge>
          <Button size="sm" kind="secondary" loading={confirming} onClick={onConfirm}>
            {t("evalsTab.confirm")}
          </Button>
        </>
      )}
      <span style={s.spacer} />
      <IconBtn icon="Edit" label={t("evalsTab.edit", { name: c.name })} onClick={onEdit} />
      <IconBtn icon="Trash" label={t("evalsTab.delete", { name: c.name })} onClick={onDelete} />
    </li>
  );
}
