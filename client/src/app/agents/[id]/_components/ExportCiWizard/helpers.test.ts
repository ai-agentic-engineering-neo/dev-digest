import { describe, it, expect } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import type { CiFile } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { WORKFLOW_PATH } from "./constants";
import {
  buildZip,
  canContinue,
  ciBlockReason,
  effectiveFiles,
  errorMessage,
  initialState,
  wizardReducer,
  type WizardState,
} from "./helpers";

const FILES: CiFile[] = [
  { path: ".devdigest/agents/a.yaml", contents: "name: A", editable: false },
  { path: WORKFLOW_PATH, contents: "name: DevDigest Review", editable: true },
];

describe("wizard reducer", () => {
  it("continues from Target only with a repository", () => {
    // no repo → disabled
    expect(canContinue(initialState)).toBe(false);
    // repo chosen → enabled
    expect(canContinue(wizardReducer(initialState, { type: "repo", repo: "a/b" }))).toBe(true);
  });

  it("blocks Configure when no trigger is selected", () => {
    const s: WizardState = { ...initialState, step: 2, triggers: [] };
    // zero triggers → cannot continue
    expect(canContinue(s)).toBe(false);
    // one trigger → can
    expect(canContinue({ ...s, triggers: ["opened"] })).toBe(true);
  });

  it("applies the hand-edited workflow to the effective files", () => {
    let s = wizardReducer(initialState, { type: "previewLoaded", files: FILES });
    s = wizardReducer(s, { type: "editWorkflow", contents: "name: mine" });
    // only the workflow changes
    const eff = effectiveFiles(s);
    expect(eff.find((f) => f.path === WORKFLOW_PATH)?.contents).toBe("name: mine");
    expect(eff[0]?.contents).toBe("name: A");
  });

  it("drops the edit when the config changes", () => {
    let s = wizardReducer(initialState, { type: "previewLoaded", files: FILES });
    s = wizardReducer(s, { type: "editWorkflow", contents: "x" });
    s = wizardReducer(s, { type: "config", postAs: "none" });
    // edit flag and draft are cleared, the config is applied
    expect(s.workflowEdited).toBe(false);
    expect(s.workflowDraft).toBeNull();
    expect(s.postAs).toBe("none");
  });

  it("keeps the selected file across a regenerated preview", () => {
    let s = wizardReducer(initialState, { type: "previewLoaded", files: FILES });
    s = wizardReducer(s, { type: "select", path: WORKFLOW_PATH });
    s = wizardReducer(s, { type: "previewLoaded", files: FILES });
    // still the workflow
    expect(s.selectedPath).toBe(WORKFLOW_PATH);
  });
});

describe("buildZip", () => {
  it("round-trips paths and contents", () => {
    const out = unzipSync(buildZip(FILES));
    // exact path set
    expect(Object.keys(out).sort()).toEqual(FILES.map((f) => f.path).sort());
    // contents survive
    expect(strFromU8(out[WORKFLOW_PATH]!)).toBe("name: DevDigest Review");
  });
});

describe("ciBlockReason / errorMessage", () => {
  it("explains why Add to CI is unavailable", () => {
    // disabled wins, then provider, else null
    expect(ciBlockReason({ enabled: false, provider: "openrouter" })).toBe("disabled");
    expect(ciBlockReason({ enabled: true, provider: "openai" })).toBe("provider");
    expect(ciBlockReason({ enabled: true, provider: "openrouter" })).toBeNull();
  });

  it("prefixes a friendly text for known codes only", () => {
    const known = (c: string) => (c === "k" ? "Friendly." : null);
    // known code
    expect(errorMessage(new ApiError("server msg", 409, "k"), known)).toBe("Friendly. server msg");
    // unknown code → the server message alone
    expect(errorMessage(new ApiError("server msg", 409, "z"), known)).toBe("server msg");
  });
});
