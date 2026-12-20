import { describe, it, expect } from "vitest";
import type { CiFile } from "@devdigest/shared";
import {
  applyEdit,
  defaultSelectedPath,
  errorView,
  needsRegeneratePrompt,
  toggleTrigger,
} from "./helpers";

const file = (path: string, editable = true): CiFile => ({ path, contents: `gen:${path}`, editable });

describe("ExportWizard helpers", () => {
  it("toggleTrigger refuses to turn off the last active trigger and keeps display order", () => {
    expect(toggleTrigger(["opened"], "opened")).toEqual(["opened"]);
    expect(toggleTrigger(["opened", "synchronize"], "opened")).toEqual(["synchronize"]);
    expect(toggleTrigger(["synchronize"], "opened")).toEqual(["opened", "synchronize"]);
  });

  it("applyEdit records a change and drops it when the generated text is typed back", () => {
    const edits = applyEdit({}, "a.yml", "mine", "gen");
    expect(edits).toEqual({ "a.yml": "mine" });
    expect(applyEdit(edits, "a.yml", "gen", "gen")).toEqual({});
  });

  it("needsRegeneratePrompt needs an edit made under different options", () => {
    expect(needsRegeneratePrompt({}, null, "k2")).toBe(false);
    expect(needsRegeneratePrompt({ a: "x" }, "k1", "k1")).toBe(false);
    expect(needsRegeneratePrompt({ a: "x" }, "k1", "k2")).toBe(true);
  });

  it("errorView names the other agent or the secret file, else passes the message", () => {
    expect(errorView("repo_has_other_agent", { agent_id: "1", agent_name: "Sec" }, "m")).toEqual({
      kind: "otherAgent",
      agent: "Sec",
    });
    expect(errorView("secret_in_bundle", { path: "a.yml" }, "m")).toEqual({ kind: "secret", path: "a.yml" });
    expect(errorView("github_refused", undefined, "denied")).toEqual({ kind: "failed", message: "denied" });
  });

  it("defaultSelectedPath prefers the workflow", () => {
    expect(defaultSelectedPath([file("x.md"), file(".github/workflows/devdigest.yml")])).toBe(
      ".github/workflows/devdigest.yml",
    );
    expect(defaultSelectedPath([])).toBeNull();
  });
});
