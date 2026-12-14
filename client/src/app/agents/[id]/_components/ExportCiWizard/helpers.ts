import { strToU8, zipSync } from "fflate";
import type { Agent, CiExport, CiFile, CiPostAs, CiTrigger } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { DEFAULT_TRIGGERS, WORKFLOW_PATH } from "./constants";

export type WizardStep = 0 | 1 | 2 | 3;
export type InstallAction = "open_pr" | "files";

export interface WizardState {
  step: WizardStep;
  repo: string;
  triggers: CiTrigger[];
  postAs: CiPostAs;
  files: CiFile[];
  selectedPath: string | null;
  /** Hand-edited workflow contents; null until the user edits. */
  workflowDraft: string | null;
  workflowEdited: boolean;
  action: InstallAction;
  result: CiExport | null;
}

export type WizardAction =
  | { type: "repo"; repo: string }
  | { type: "step"; step: WizardStep }
  | { type: "previewLoaded"; files: CiFile[] }
  | { type: "select"; path: string }
  | { type: "editWorkflow"; contents: string }
  | { type: "config"; triggers?: CiTrigger[]; postAs?: CiPostAs }
  | { type: "action"; action: InstallAction }
  | { type: "installed"; result: CiExport };

export const initialState: WizardState = {
  step: 0,
  repo: "",
  triggers: [...DEFAULT_TRIGGERS],
  postAs: "github_review",
  files: [],
  selectedPath: null,
  workflowDraft: null,
  workflowEdited: false,
  action: "open_pr",
  result: null,
};

export function wizardReducer(state: WizardState, a: WizardAction): WizardState {
  switch (a.type) {
    case "repo":
      return { ...state, repo: a.repo };
    case "step":
      return { ...state, step: a.step };
    case "previewLoaded": {
      const keep = state.selectedPath && a.files.some((f) => f.path === state.selectedPath);
      return { ...state, files: a.files, selectedPath: keep ? state.selectedPath : (a.files[0]?.path ?? null) };
    }
    case "select":
      return { ...state, selectedPath: a.path };
    case "editWorkflow":
      return { ...state, workflowDraft: a.contents, workflowEdited: true };
    case "config":
      // a config change regenerates the workflow, so a (confirmed) hand edit is dropped
      return {
        ...state,
        triggers: a.triggers ?? state.triggers,
        postAs: a.postAs ?? state.postAs,
        workflowDraft: null,
        workflowEdited: false,
      };
    case "action":
      return { ...state, action: a.action };
    case "installed":
      return { ...state, result: a.result };
  }
}

/** Derived, never stored: can the user leave the current step? */
export function canContinue(state: WizardState): boolean {
  if (state.step === 0) return state.repo !== "";
  if (state.step === 1) return state.files.length > 0;
  if (state.step === 2) return state.triggers.length > 0;
  return false;
}

/** Contents shown/installed for a file (the workflow may be hand-edited). */
export function contentsOf(state: WizardState, file: CiFile): string {
  if (file.path === WORKFLOW_PATH && state.workflowEdited && state.workflowDraft !== null) {
    return state.workflowDraft;
  }
  return file.contents;
}

/** The previewed file set with the edited workflow applied. */
export function effectiveFiles(state: WizardState): CiFile[] {
  return state.files.map((f) => ({ ...f, contents: contentsOf(state, f) }));
}

/** Zip with the files at their repository-relative paths. */
export function buildZip(files: Pick<CiFile, "path" | "contents">[]): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const f of files) entries[f.path] = strToU8(f.contents);
  return zipSync(entries);
}

/** Browser download of the zip (Blob + object URL). */
export function downloadZip(files: Pick<CiFile, "path" | "contents">[], name = "devdigest-ci.zip"): void {
  const bytes = buildZip(files);
  const blob = new Blob([bytes as BlobPart], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Why "Add to CI" is unavailable for this agent (REQ-06, REQ-68), or null. */
export function ciBlockReason(agent: Pick<Agent, "enabled" | "provider">): "disabled" | "provider" | null {
  if (!agent.enabled) return "disabled";
  if (agent.provider !== "openrouter") return "provider";
  return null;
}

/** Server message for the error; known codes get a friendlier prefix. */
export function errorMessage(err: unknown, known: (code: string) => string | null): string {
  if (err instanceof ApiError) {
    const friendly = err.code ? known(err.code) : null;
    return friendly ? `${friendly} ${err.message}` : err.message;
  }
  return err instanceof Error ? err.message : String(err);
}
