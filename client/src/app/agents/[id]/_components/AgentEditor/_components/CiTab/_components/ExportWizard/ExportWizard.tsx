/* ExportWizard — "Export to CI": Target → Preview → Configure → Install in a modal dialog.
   Generated files come from the preview query (re-requested when the options change); edits
   are kept here and sent with the export or zip request. Closing with edits asks first. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ExportWizardSteps, Modal } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { useCiPreview, useDownloadCiZip, useExportCi } from "@/lib/hooks";
import { useActiveRepo } from "@/lib/repo-context";
import { ConfigureStep } from "./_components/ConfigureStep";
import { InstallStep } from "./_components/InstallStep";
import { PreviewStep } from "./_components/PreviewStep";
import { TargetStep } from "./_components/TargetStep";
import {
  CI_BRANCH,
  DEFAULT_TARGET,
  POST_AS_OPTIONS,
  SETUP_DOCS_URL,
  STEP_CONFIGURE,
  STEP_INSTALL,
  STEP_KEYS,
  STEP_PREVIEW,
  STEP_TARGET,
  TARGETS,
  TRIGGERS,
  ZIP_FILENAME,
} from "./constants";
import { defaultSelectedPath, errorView, exportBody, fileCount, needsRegeneratePrompt } from "./helpers";
import { s } from "./styles";
import { useWizardState } from "./useWizardState";

export function ExportWizard({ agent, onClose }: { agent: Pick<Agent, "id" | "name">; onClose: () => void }) {
  const t = useTranslations("ci.exportWizard");
  const { repos, activeRepo } = useActiveRepo();
  const w = useWizardState(activeRepo?.full_name ?? "");
  const inFlight = React.useRef(false);

  const previewBody = w.step >= STEP_PREVIEW && w.repo ? exportBody(w.repo, w.postAs, w.triggers, null) : null;
  const preview = useCiPreview(agent.id, previewBody);
  const exportCi = useExportCi(agent.id);
  const zip = useDownloadCiZip(agent.id);

  const files = preview.data?.files;
  const editedCount = Object.keys(w.edits).length;
  const prompt = needsRegeneratePrompt(w.edits, w.editedAtKey, w.currentKey);
  const failure = exportCi.error;
  const installError = failure
    ? errorView(failure instanceof ApiError ? failure.code : undefined, failure instanceof ApiError ? failure.details : undefined, failure.message)
    : null;
  const done = exportCi.isSuccess;

  const requestClose = () => {
    if (editedCount > 0 && !done) w.setConfirmingClose(true);
    else onClose();
  };

  const back = () => {
    exportCi.reset();
    w.goTo(w.step - 1);
  };

  const install = () => {
    if (inFlight.current || exportCi.isPending || !w.repo) return;
    inFlight.current = true;
    exportCi.mutate(exportBody(w.repo, w.postAs, w.triggers, w.edits), {
      onError: (e) => {
        const view = e instanceof ApiError ? errorView(e.code, e.details, e.message) : null;
        if (view?.kind === "secret") w.showSecret(view.path);
      },
      onSettled: () => {
        inFlight.current = false;
      },
    });
  };

  const downloadZip = () =>
    zip.mutate(exportBody(w.repo, w.postAs, w.triggers, w.edits), {
      onSuccess: (blob) => saveBlob(blob, ZIP_FILENAME),
    });

  const continueDisabled =
    (w.step === STEP_TARGET && !w.repo) || (w.step === STEP_PREVIEW && !preview.isSuccess);
  const installDisabled =
    exportCi.isPending || done || prompt || installError?.kind === "otherAgent" || !preview.isSuccess;

  const footer = (
    <div style={s.footer}>
      <Button kind="tertiary" onClick={requestClose}>
        {t("close")}
      </Button>
      <div style={s.spacer}>
        {w.step > STEP_TARGET && (
          <Button kind="secondary" onClick={back}>
            {t("back")}
          </Button>
        )}
        {w.step < STEP_INSTALL ? (
          <Button kind="primary" disabled={continueDisabled} onClick={() => w.goTo(w.step + 1)}>
            {t("continue")}
          </Button>
        ) : (
          <Button kind="primary" disabled={installDisabled} loading={exportCi.isPending} onClick={install}>
            {exportCi.isPending ? t("installing") : t("install")}
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <Modal
      width={860}
      title={t("title")}
      subtitle={t("subtitle", { agentName: agent.name })}
      onClose={requestClose}
      footer={footer}
    >
      <div style={s.stepsBar}>
        <ExportWizardSteps step={w.step} labels={STEP_KEYS.map((k) => t(`steps.${k}`))} />
      </div>
      <div style={s.body}>
        {w.confirmingClose && (
          <div role="group" aria-label={t("confirmClose.title")} style={s.confirm}>
            <span style={s.confirmTitle}>{t("confirmClose.title")}</span>
            <span>{t("confirmClose.body")}</span>
            <div style={s.confirmActions}>
              <Button kind="secondary" onClick={() => w.setConfirmingClose(false)}>
                {t("confirmClose.stay")}
              </Button>
              <Button kind="danger" onClick={onClose}>
                {t("confirmClose.discard")}
              </Button>
            </div>
          </div>
        )}
        {w.step === STEP_TARGET && (
          <TargetStep
            targets={TARGETS}
            target={DEFAULT_TARGET}
            repo={w.repo}
            repoNames={repos.map((r) => r.full_name)}
            onRepo={w.pickRepo}
          />
        )}
        {w.step === STEP_PREVIEW && (
          <PreviewStep
            files={files}
            loading={preview.isLoading}
            error={preview.isError ? preview.error.message : null}
            selectedPath={w.selectedPath ?? (files ? defaultSelectedPath(files) : null)}
            edits={w.edits}
            secretPath={w.secretPath}
            onSelect={w.select}
            onEdit={w.edit}
            onRetry={() => preview.refetch()}
          />
        )}
        {w.step === STEP_CONFIGURE && (
          <ConfigureStep
            triggerOptions={TRIGGERS}
            triggers={w.triggers}
            postAsOptions={POST_AS_OPTIONS}
            postAs={w.postAs}
            onToggleTrigger={w.flipTrigger}
            onPostAs={w.setPostAs}
          />
        )}
        {w.step === STEP_INSTALL && (
          <InstallStep
            repo={w.repo}
            branch={CI_BRANCH}
            fileCount={fileCount(files)}
            docsUrl={SETUP_DOCS_URL}
            prUrl={exportCi.data?.pr_url ?? null}
            error={installError?.kind === "secret" ? null : installError}
            zipError={zip.error ? zip.error.message : null}
            zipPending={zip.isPending}
            regeneratePrompt={prompt}
            onZip={downloadZip}
            onKeepEdit={w.keepEdits}
            onRegenerate={w.dropEdits}
          />
        )}
      </div>
    </Modal>
  );
}
