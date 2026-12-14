/* ExportCiWizard — "Export to CI" modal: Target → Preview → Configure → Install.
   One reducer owns the state; the preview is regenerated from explicit handlers
   (no effect-driven sync) and a hand-edited workflow is only overwritten after confirmation. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ExportWizardSteps, Modal } from "@devdigest/ui";
import type { Agent, CiPostAs, CiTrigger } from "@devdigest/shared";
import { useRepos } from "@/lib/hooks/core";
import { useCiInstall, useCiPreview } from "@/lib/hooks/ci";
import { STEP_KEYS } from "./constants";
import {
  canContinue,
  contentsOf,
  downloadZip,
  effectiveFiles,
  errorMessage,
  initialState,
  wizardReducer,
  type InstallAction,
  type WizardStep,
} from "./helpers";
import { ConfigureStep } from "./_components/ConfigureStep";
import { InstallStep } from "./_components/InstallStep";
import { InstallSuccess } from "./_components/InstallSuccess";
import { PreviewStep } from "./_components/PreviewStep";
import { TargetStep } from "./_components/TargetStep";

export function ExportCiWizard({ agent, onClose }: { agent: Agent; onClose: () => void }) {
  const t = useTranslations("ci.exportWizard");
  const { data: repos = [] } = useRepos();
  const preview = useCiPreview();
  const install = useCiInstall();
  const [state, dispatch] = React.useReducer(wizardReducer, initialState);
  const seq = React.useRef(0);

  const known = (code: string) => (code === "repo_has_other_agent" ? t("errors.repo_has_other_agent") : null);
  const error = install.error ?? preview.error;
  const errorText = error ? errorMessage(error, known) : null;

  const loadPreview = (repo: string, triggers: CiTrigger[], postAs: CiPostAs, then?: () => void) => {
    const mine = ++seq.current;
    preview.mutate(
      { agentId: agent.id, body: { repo, triggers, post_as: postAs } },
      {
        onSuccess: (res) => {
          if (mine !== seq.current) return; // a newer request superseded this one
          dispatch({ type: "previewLoaded", files: res.files });
          then?.();
        },
      },
    );
  };

  const onConfigChange = (patch: { triggers?: CiTrigger[]; postAs?: CiPostAs }) => {
    if (state.workflowEdited && !window.confirm(t("confirmOverwrite"))) return; // keep the edited workflow
    const triggers = patch.triggers ?? state.triggers;
    const postAs = patch.postAs ?? state.postAs;
    dispatch({ type: "config", ...patch });
    if (triggers.length > 0) loadPreview(state.repo, triggers, postAs);
  };

  const goTo = (step: WizardStep) => dispatch({ type: "step", step });

  const onContinue = () => {
    if (state.step === 0) loadPreview(state.repo, state.triggers, state.postAs, () => goTo(1));
    else if (state.step === 1) goTo(2);
    else if (state.step === 2) goTo(3);
  };

  const onInstall = () => {
    if (install.isPending) return;
    install.mutate(
      {
        agentId: agent.id,
        body: {
          repo: state.repo,
          triggers: state.triggers,
          post_as: state.postAs,
          action: state.action,
          ...(state.workflowEdited && state.workflowDraft !== null ? { workflow: state.workflowDraft } : {}),
        },
      },
      {
        onSuccess: (res) => {
          if (state.action === "files") downloadZip(res.files);
          dispatch({ type: "installed", result: res });
        },
      },
    );
  };

  const done = state.result !== null;
  const footer = done ? (
    <div style={{ display: "flex", justifyContent: "flex-end" }}>
      <Button kind="primary" onClick={onClose}>
        {t("close")}
      </Button>
    </div>
  ) : (
    <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
      {errorText && state.step !== 3 && (
        <div role="alert" style={{ flex: 1, fontSize: 12.5, color: "var(--danger, #e5484d)" }}>
          {errorText}
        </div>
      )}
      <div style={{ marginLeft: "auto", display: "flex", gap: 10 }}>
        {state.step > 0 && (
          <Button kind="secondary" onClick={() => goTo((state.step - 1) as WizardStep)} disabled={install.isPending}>
            {t("back")}
          </Button>
        )}
        {state.step < 3 ? (
          <Button
            kind="primary"
            disabled={!canContinue(state) || preview.isPending}
            loading={preview.isPending && state.step === 0}
            onClick={onContinue}
          >
            {t("continue")}
          </Button>
        ) : (
          <Button kind="primary" disabled={install.isPending} loading={install.isPending} onClick={onInstall}>
            {install.isPending ? t("installing") : t("install")}
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <Modal
      width={820}
      title={t("title")}
      subtitle={t("subtitle", { agentName: agent.name })}
      onClose={onClose}
      footer={footer}
    >
      <div style={{ padding: 24, display: "grid", gap: 20 }}>
        <ExportWizardSteps step={done ? 4 : state.step} labels={STEP_KEYS.map((k) => t(`steps.${k}`))} />
        {done ? (
          <InstallSuccess repo={state.repo} prUrl={state.result?.pr_url ?? null} />
        ) : state.step === 0 ? (
          <TargetStep repo={state.repo} repos={repos} onRepo={(repo) => dispatch({ type: "repo", repo })} />
        ) : state.step === 1 ? (
          <PreviewStep
            files={state.files}
            selectedPath={state.selectedPath}
            loading={preview.isPending}
            edited={state.workflowEdited}
            contentsOf={(f) => contentsOf(state, f)}
            onSelect={(path) => dispatch({ type: "select", path })}
            onEdit={(contents) => dispatch({ type: "editWorkflow", contents })}
          />
        ) : state.step === 2 ? (
          <ConfigureStep
            triggers={state.triggers}
            postAs={state.postAs}
            onTriggers={(triggers) => onConfigChange({ triggers })}
            onPostAs={(postAs) => onConfigChange({ postAs })}
          />
        ) : (
          <InstallStep
            repo={state.repo}
            count={effectiveFiles(state).length}
            action={state.action}
            error={errorText}
            onAction={(action: InstallAction) => dispatch({ type: "action", action })}
          />
        )}
      </div>
    </Modal>
  );
}
