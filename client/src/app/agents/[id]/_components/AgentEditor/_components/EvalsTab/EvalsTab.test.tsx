import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent, EvalCase, EvalRunSummary } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/eval.json";

const startMutate = vi.fn();
const updateMutate = vi.fn();
const replace = vi.fn();
let cases: EvalCase[] = [];
let runs: EvalRunSummary[] = [];
let caseParam: string | null = null;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/agents/ag1",
  useSearchParams: () => new URLSearchParams(caseParam ? `tab=evals&case=${caseParam}` : "tab=evals"),
}));
vi.mock("@/lib/hooks/eval", () => ({
  useEvalCases: () => ({ data: cases, isLoading: false }),
  useEvalRuns: () => ({ data: { runs, next_cursor: null, trend: [] } }),
  useStartEvalRun: () => ({ mutate: startMutate, isPending: false }),
  useCancelEvalRun: () => ({ mutate: vi.fn() }),
  useUpdateEvalCase: () => ({ mutate: updateMutate, isPending: false }),
  useDeleteEvalCase: () => ({ mutate: vi.fn(), isPending: false }),
  useRefreshWhenRunEnds: () => {},
}));
vi.mock("@/components/eval-case-editor", () => ({
  EvalCaseEditorModal: ({ caseId, onClose }: { caseId?: string; onClose: () => void }) => (
    <div>
      editor:{caseId ?? "new"}
      <button onClick={onClose}>close-editor</button>
    </div>
  ),
}));

import { EvalsTab } from "./EvalsTab";

const AGENT = { id: "ag1", name: "Security Reviewer" } as Agent;

const kase = (id: string, over: Partial<EvalCase> = {}): EvalCase => ({
  id,
  agent_id: "ag1",
  skill_id: null,
  name: `case-${id}`,
  status: "confirmed",
  input_diff: "d",
  input_files: [],
  pr_meta: { title: "t", description: null },
  expectations: [{ kind: "must_find", file: "a.ts", start_line: 1, end_line: 1, severity: "CRITICAL", category: "security" }],
  source_finding_id: null,
  notes: null,
  created_at: "",
  updated_at: "",
  last_result: null,
  ...over,
});

const finishedRun = {
  id: "r1",
  agent_id: "ag1",
  agent_name: "Security Reviewer",
  status: "succeeded",
  started_at: "2026-12-01T00:00:00.000Z",
  metrics: { recall: 0.8, precision: 0.9, grounding_pass_rate: 1, cases_passed: 1, cases_scored: 2, invalid_citations: 0, unlabelled_findings: 0 },
  progress: { completed: 2, total: 2 },
} as unknown as EvalRunSummary;

function renderTab() {
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <EvalsTab agent={AGENT} />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  cases = [];
  runs = [];
  caseParam = null;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("EvalsTab", () => {
  it("shows the empty state and disables 'Run all evals' with no cases", () => {
    renderTab();
    // empty state
    expect(screen.getByText("No eval cases yet")).toBeInTheDocument();
    // nothing to run
    expect(screen.getByRole("button", { name: /Run all evals/ })).toBeDisabled();
  });

  it("lists cases with result, tag and draft badge, and confirms a draft", () => {
    cases = [
      kase("a", { last_result: { run_id: "r1", status: "failed", trials_passed: 0, trials_total: 1, expected_count: 1, found_count: 0 } }),
      kase("b", { status: "draft", expectations: [{ kind: "must_not_flag", scope: "whole_diff" }] }),
    ];
    runs = [finishedRun];
    renderTab();
    // headline: 0 of 2 passing, tiles from the latest finished run
    expect(screen.getByText("0 / 2 passing")).toBeInTheDocument();
    expect(screen.getByTestId("tile-recall")).toHaveTextContent("80%");
    // result text and tag
    expect(screen.getByText("expected 1 finding, got 0")).toBeInTheDocument();
    expect(screen.getByText("CRITICAL · security")).toBeInTheDocument();
    expect(screen.getByText("empty []")).toBeInTheDocument();
    // draft gets a Confirm button that patches the status
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(updateMutate).toHaveBeenCalledWith({ id: "b", patch: { status: "confirmed" } });
  });

  it("asks for trials before starting a run", () => {
    cases = [kase("a"), kase("b")];
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: /Run all evals/ }));
    // the confirmation states the case count; nothing started yet
    expect(screen.getByText("2 eval cases will run.")).toBeInTheDocument();
    expect(startMutate).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Start run" }));
    // the chosen trials go to the API
    expect(startMutate).toHaveBeenCalledWith({ trials: 3 }, expect.anything());
  });

  it("shows k/N progress instead of the run button while a run is in flight", () => {
    cases = [kase("a")];
    runs = [{ ...finishedRun, id: "r2", status: "running", progress: { completed: 3, total: 10 } } as EvalRunSummary];
    renderTab();
    // progress replaces the trigger
    expect(screen.getByRole("button", { name: "3/10 cases" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Run all evals/ })).toBeNull();
  });

  it("opens the case from ?case= and clears the param when the editor closes", () => {
    cases = [kase("c9")];
    caseParam = "c9";
    renderTab();
    // deep link from "Eval case exists"
    expect(screen.getByText("editor:c9")).toBeInTheDocument();
    fireEvent.click(screen.getByText("close-editor"));
    // the param is removed from the URL
    expect(replace).toHaveBeenCalledWith("/agents/ag1?tab=evals");
  });
});
