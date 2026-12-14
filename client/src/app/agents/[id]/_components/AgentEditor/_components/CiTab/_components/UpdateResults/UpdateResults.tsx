/* UpdateResults — per-repository outcome of "Update CI config" (PR link or error). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { CiUpdateRepoResult } from "@devdigest/shared";

export function UpdateResults({ results }: { results: CiUpdateRepoResult[] }) {
  const t = useTranslations("ci.ciTab");
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <div style={{ fontWeight: 600, fontSize: 13 }}>{t("updateResultsTitle")}</div>
      <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4, fontSize: 13 }}>
        {results.map((r) => (
          <li key={r.installation_id}>
            <span className="mono">{r.repo}</span>{" "}
            {r.error ? (
              <span role="alert" style={{ color: "var(--danger, #e5484d)" }}>
                {r.error}
              </span>
            ) : r.pr_url ? (
              <a href={r.pr_url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent)" }}>
                {t("updateOk")} ↗
              </a>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
