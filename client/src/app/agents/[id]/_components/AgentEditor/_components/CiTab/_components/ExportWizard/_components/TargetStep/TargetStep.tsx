/* TargetStep — step 1: the CI target (GitHub Actions only for now) and the repository to add it to. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, SelectInput } from "@devdigest/ui";
import type { CiTarget } from "@devdigest/shared";
import { s } from "./styles";

export function TargetStep({
  targets,
  target,
  repo,
  repoNames,
  onRepo,
}: {
  targets: readonly { value: CiTarget; available: boolean }[];
  target: CiTarget;
  repo: string;
  repoNames: readonly string[];
  onRepo: (repo: string) => void;
}) {
  const t = useTranslations("ci.exportWizard.target");
  return (
    <>
      <div style={s.cards}>
        {targets.map((tg) => (
          <button
            key={tg.value}
            type="button"
            aria-pressed={tg.value === target}
            disabled={!tg.available}
            style={s.card(tg.value === target, tg.available)}
          >
            <span style={s.cardHead}>
              {t(tg.value)}
              {tg.available ? <Badge>{t("recommended")}</Badge> : <Badge>{t("comingSoon")}</Badge>}
            </span>
            <span style={s.desc}>{t(`${tg.value}Desc`)}</span>
          </button>
        ))}
      </div>
      <div>
        <div style={s.label}>{t("repoLabel")}</div>
        <SelectInput
          mono={false}
          aria-label={t("repoLabel")}
          value={repo}
          onChange={onRepo}
          options={[{ value: "", label: t("repoPlaceholder") }, ...repoNames.map((r) => ({ value: r, label: r }))]}
        />
      </div>
    </>
  );
}
