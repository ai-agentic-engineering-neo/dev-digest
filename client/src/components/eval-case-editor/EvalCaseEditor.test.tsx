import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, fireEvent, waitFor, act } from "@testing-library/react";
import type { EvalCase, EvalCaseDraft } from "@devdigest/shared";
import { ApiErrorReply, mockApi, renderWithProviders } from "@/test/render";
import { EvalCaseEditor } from "./EvalCaseEditor";

const DIFF = "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,1 +1,2 @@\n keep\n+secret";

const DRAFT: EvalCaseDraft = {
  name: "Hardcoded key",
  kind: "must_not_flag",
  status: "draft",
  input_diff: DIFF,
  input_meta: { title: "Add config", body: "body text" },
  expected_output: [{ file: "src/a.ts", start_line: 2 }],
  notes: null,
  source_finding_id: "00000000-0000-4000-8000-000000000001",
  owner_id: "ag1",
};

const SAVED: EvalCase = {
  id: "c1",
  owner_id: "ag1",
  name: "Saved case",
  kind: "must_find",
  status: "active",
  version: 1,
  input_diff: DIFF,
  input_meta: { title: "", body: "" },
  expected_output: [{ file: "src/a.ts", start_line: 2 }],
  notes: null,
  source_finding_id: null,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  last_result: {
    run_id: "r0",
    run_scope: "suite",
    status: "fail",
    expected_count: 2,
    predicted_count: 0,
    ran_at: "2026-12-01T00:00:00Z",
    duration_ms: 1500,
    cost_usd: 0.002,
  },
};

const RUN = { id: "r1", agent_id: "ag1", status: "running", cases: [] };

afterEach(() => vi.useRealTimers());

describe("EvalCaseEditor", () => {
  it("opens a finding draft prefilled, saves nothing until Save draft, then closes with a toast", async () => {
    const onClose = vi.fn();
    const calls = mockApi((method) => (method === "POST" ? { ...SAVED, status: "draft" } : undefined));
    renderWithProviders(<EvalCaseEditor agentId="ag1" initial={DRAFT} onClose={onClose} />);

    expect(screen.getByLabelText(/^name/i)).toHaveValue("Hardcoded key");
    expect(screen.getByText("MUST NOT FLAG")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Diff" })).toHaveValue(DIFF);
    expect(screen.getByText("valid JSON")).toBeInTheDocument();
    expect(screen.getByText("Draft — not used in runs until confirmed")).toBeInTheDocument();
    expect(calls).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const post = calls.find((c) => c.method === "POST");
    expect(post?.path).toBe("/agents/ag1/eval-cases");
    expect(post?.body).toMatchObject({ status: "draft", source_finding_id: DRAFT.source_finding_id });
    expect(await screen.findByText("Eval case saved")).toBeInTheDocument();
  });

  it("builds a manual case: kind selector, files tab, skeleton, invalid JSON blocks Save, 422 stays open", async () => {
    const onClose = vi.fn();
    mockApi((method) =>
      method === "POST"
        ? new ApiErrorReply(422, { error: { code: "invalid_diff", message: "Diff has no files" } })
        : undefined,
    );
    renderWithProviders(<EvalCaseEditor agentId="ag1" initial={null} onClose={onClose} />);

    expect(screen.getByRole("combobox", { name: "Kind" })).toHaveValue("must_find");
    const skeletonBtn = screen.getByRole("button", { name: "Finding skeleton" });
    expect(skeletonBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/^name/i), { target: { value: "manual" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Diff" }), { target: { value: DIFF } });
    fireEvent.click(screen.getByRole("button", { name: "Files" }));
    expect(screen.getByText("src/a.ts")).toBeInTheDocument();
    expect(screen.getByText("+1 −0")).toBeInTheDocument();

    // "[]" is not a valid expectation list yet.
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.click(skeletonBtn);
    expect(screen.getByText("valid JSON")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Expected output" }), { target: { value: "[" } });
    expect(screen.getByText("Invalid JSON")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Finding skeleton" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Expected output" }), {
      target: { value: '[{"file":"src/a.ts","start_line":2}]' },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    // Diff errors show next to the diff, back on the Diff tab.
    expect(await screen.findByText("Diff has no files")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Diff" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("edits PR meta on its own tab and sends it with the save", async () => {
    const calls = mockApi((method) => (method === "PATCH" ? SAVED : undefined));
    renderWithProviders(<EvalCaseEditor agentId="ag1" initial={SAVED} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "PR meta" }));
    fireEvent.change(screen.getByLabelText("PR title"), { target: { value: "New title" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PATCH")).toBe(true));
    const patch = calls.find((c) => c.method === "PATCH");
    expect(patch?.path).toBe("/eval-cases/c1");
    expect(patch?.body).toMatchObject({ input_meta: { title: "New title", body: "" } });
  });

  it("shows the last result of a saved case; Run case is disabled with 'Save first' while dirty", () => {
    mockApi(() => undefined);
    renderWithProviders(<EvalCaseEditor agentId="ag1" initial={SAVED} onClose={() => {}} />);
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getByText("expected 2, got 0")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run case" })).toBeEnabled();
    expect(screen.queryByText("Save first")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^name/i), { target: { value: "renamed" } });
    expect(screen.getByRole("button", { name: "Run case" })).toBeDisabled();
    expect(screen.getByText("Save first")).toBeInTheDocument();
  });

  it("runs a saved case: Running… then the result", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let polls = 0;
    mockApi((method, path) => {
      if (method === "POST" && path === "/eval-cases/c1/run") return { id: "r1", agent_id: "ag1" };
      if (path === "/eval-runs/r1") {
        polls++;
        return polls === 1
          ? RUN
          : {
              ...RUN,
              status: "done",
              cases: [{ status: "pass", expected_count: 1, predicted_count: 1, duration_ms: 2000, cost_usd: 0.01 }],
            };
      }
      return undefined;
    });
    renderWithProviders(<EvalCaseEditor agentId="ag1" initial={SAVED} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Run case" }));
    expect(await screen.findByRole("button", { name: "Running…" })).toBeDisabled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(await screen.findByText("Passed")).toBeInTheDocument();
    expect(screen.getByText("expected 1, got 1")).toBeInTheDocument();
  });

  it("with Run on save: saves, stays open and starts the run", async () => {
    const onClose = vi.fn();
    const calls = mockApi((method, path) => {
      if (method === "POST" && path === "/agents/ag1/eval-cases") return SAVED;
      if (method === "POST" && path === "/eval-cases/c1/run") return { id: "r1", agent_id: "ag1" };
      if (path === "/eval-runs/r1") return RUN;
      return undefined;
    });
    renderWithProviders(<EvalCaseEditor agentId="ag1" initial={{ ...DRAFT, kind: "must_find", status: "active" }} onClose={onClose} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Run on save" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.some((c) => c.path === "/eval-cases/c1/run")).toBe(true));
    expect(onClose).not.toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Running…" })).toBeInTheDocument();
  });
});
