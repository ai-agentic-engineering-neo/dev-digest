/* InstallStep — step 4: open the PR or download the zip, plus what the repository needs
   (the secret, workflow write permission). Failures are shown as the server's reason. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button } from "@devdigest/ui";
import { SECRET_NAME } from "./constants";
import { s } from "./styles";

export type InstallErrorView =
  | { kind: "otherAgent"; agent: string }
  | { kind: "secret"; path: string }
  | { kind: "failed"; message: string };

export function InstallStep({
  repo,
  branch,
  fileCount,
  docsUrl,
  prUrl,
  error,
  zipError,
  zipPending,
  regeneratePrompt,
  onZip,
  onKeepEdit,
  onRegenerate,
}: {
  repo: string;
  branch: string;
  fileCount: number;
  docsUrl: string;
  prUrl: string | null;
  error: InstallErrorView | null;
  zipError: string | null;
  zipPending: boolean;
  regeneratePrompt: boolean;
  onZip: () => void;
  onKeepEdit: () => void;
  onRegenerate: () => void;
}) {
  const t = useTranslations("ci.exportWizard.installStep");
  return (
    <>
      {regeneratePrompt && (
        <div role="group" aria-label={t("promptTitle")} style={s.prompt}>
          <strong>{t("promptTitle")}</strong>
          <span>{t("promptBody")}</span>
          <div style={s.actions}>
            <Button kind="secondary" onClick={onKeepEdit}>
              {t("keepEdit")}
            </Button>
            <Button kind="secondary" onClick={onRegenerate}>
              {t("regenerate")}
            </Button>
          </div>
        </div>
      )}
      <div style={{ ...s.card, ...s.primary }}>
        <div style={s.title}>
          {t("prTitle")}
          <Badge>{t("recommended")}</Badge>
        </div>
        <span>{t("prBody", { repo, branch, count: fileCount })}</span>
        {prUrl && (
          <>
            <p style={s.ok}>{t("done")}</p>
            <a href={prUrl} target="_blank" rel="noopener noreferrer" style={s.link}>
              {t("prLink")}
            </a>
          </>
        )}
        {error?.kind === "otherAgent" && <p role="alert" style={s.error}>{t("otherAgent", { agent: error.agent })}</p>}
        {error?.kind === "failed" && <p role="alert" style={s.error}>{t("failed", { message: error.message })}</p>}
      </div>
      <div style={s.card}>
        <div style={s.title}>{t("zipTitle")}</div>
        <span>{t("zipBody")}</span>
        <div style={s.actions}>
          <Button kind="secondary" icon="ArrowDown" loading={zipPending} onClick={onZip}>
            {t("zipButton")}
          </Button>
        </div>
        {zipError && <p role="alert" style={s.error}>{t("failed", { message: zipError })}</p>}
      </div>
      <p style={s.note}>{t("secretNote", { key: SECRET_NAME })}</p>
      <a href={docsUrl} target="_blank" rel="noopener noreferrer" style={s.link}>
        {t("docsLink")}
      </a>
    </>
  );
}
