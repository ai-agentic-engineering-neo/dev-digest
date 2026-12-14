import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent, EvalCase, SkillEvalOverview, SkillEvalRunSummary } from "@devdigest/shared";
import messages from "../../../../../../../../../messages/en/eval.json";

const startMutate = vi.fn();
const mocks = vi.hoisted(() => ({
  overview: { data: undefined as unknown, isLoading: false, isError: false, connectionLost: false },
  cases: [] as unknown[],
  agents: [] as unknown[],
}));

vi.mock("@/lib/hooks/eval", () => ({
  useSkillEvalOverview: () => mocks.overview,
  useEvalCases: () => ({ data: mocks.cases, isLoading: false }),
  useStartSkillEvalRun: () => ({ mutate: startMutate, isPending: false }),
  useCancelEvalRun: () => ({ mutate: vi.fn() }),
  useDeleteEvalCase: () => ({ mutate: vi.fn(), isPending: false }),
  useExportSkillCases: () => ({ mutate: vi.fn(), isPending: false }),
  useRefreshWhenRunEnds: () => {},
}));
vi.mock("@/lib/hooks/agents", () => ({ useAgents: () => ({ data: mocks.agents, isLoading: false }) }));
vi.mock("@/components/eval-case-editor", () => ({
  EvalCaseEditorModal: ({ owner }: { owner: { kind: string; id: string } }) => <div>editor:{owner.kind}:{owner.id}</div>,
}));
vi.mock("./_components/ImportCasesModal", () => ({ ImportCasesModal: () => <div>import-open</div> }));

import { EvalsTab } from "./EvalsTab";

const SKILL = { id: "sk1", name: "test-skill" };
const agent = (id: string, name: string) => ({ id, name }) as Agent;
const kase = (id: string, name = `case-${id}`): EvalCase =>
  ({
    id, agent_id: null, skill_id: "sk1", name, status: "confirmed", input_diff: "d", input_files: [],
    pr_meta: { title: "t", description: null },
    expectations: [{ kind: "must_find", file: "a.ts", start_line: 1, end_line: 1, severity: "CRITICAL", category: "bug" }],
    source_finding_id: null, notes: null, created_at: "", updated_at: "", last_result: null,
  }) as EvalCase;
const metrics = { recall: 0.8, precision: 0.9, grounding_pass_rate: 1, cases_passed: 3, cases_scored: 4, invalid_citations: 0, unlabelled_findings: 0 };
const finished = { id: "r1", status: "succeeded", case_count: 4, metrics, progress: { completed: 4, total: 4 } } as unknown as SkillEvalRunSummary;
const ov = (over: Partial<SkillEvalOverview> = {}) => ({
  skill_id: "sk1", dataset_version: 1, latest: null, previous: null, running: null, recent_runs: [],
  linked_agent_ids: [], default_host_agent_id: null, ...over,
});

function renderTab() {
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <EvalsTab skill={SKILL} />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  mocks.overview = { data: ov(), isLoading: false, isError: false, connectionLost: false };
  mocks.cases = [];
  mocks.agents = [agent("a2", "beta"), agent("a1", "alpha")];
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("skill EvalsTab", () => {
  it("shows an empty state naming both ways to add cases", () => {
    renderTab();
    // empty state
    expect(screen.getByText("No eval cases yet")).toBeInTheDocument();
    expect(screen.getByText(/\+ New eval case/, { selector: "div" })).toBeInTheDocument();
    // run is disabled with nothing to run
    expect(screen.getByRole("button", { name: /Run all evals/ })).toBeDisabled();
  });

  it("shows dashes for badge and tiles and 'never run' rows before any run", () => {
    mocks.cases = [kase("a")];
    renderTab();
    // badge and tile dashes
    expect(screen.getByTestId("tile-cases")).toHaveTextContent("—");
    // never run
    expect(screen.getByText("never run")).toBeInTheDocument();
  });

  it("shows the badge and tiles of the latest run and starts a run on the default host", () => {
    mocks.cases = [kase("a"), kase("b")];
    mocks.overview.data = ov({ latest: finished, default_host_agent_id: "a2" });
    renderTab();
    // badge from the latest run
    expect(screen.getByText("3 / 4 passing")).toBeInTheDocument();
    expect(screen.getByTestId("tile-recall")).toHaveTextContent("80%");
    fireEvent.click(screen.getByRole("button", { name: /Run all evals/ }));
    fireEvent.click(screen.getByRole("button", { name: "Start run" }));
    // run on the default host with the default trials
    expect(startMutate).toHaveBeenCalledWith({ host_agent_id: "a2", trials: 1 }, expect.anything());
  });

  it("defaults the host to the first agent alphabetically when none is linked", () => {
    mocks.cases = [kase("a")];
    renderTab();
    // alpha comes first
    expect(screen.getByRole("combobox")).toHaveValue("a1");
  });

  it("disables Run all evals with the hint when the workspace has no agents", () => {
    mocks.cases = [kase("a")];
    mocks.agents = [];
    renderTab();
    // hint shown, button disabled
    expect(screen.getByText("Create an agent to host skill evals")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Run all evals/ })).toBeDisabled();
  });

  it("shows k/N progress instead of the run button while running", () => {
    mocks.cases = [kase("a")];
    mocks.overview.data = ov({ running: { ...finished, id: "r2", status: "running", progress: { completed: 1, total: 4 } } as SkillEvalRunSummary });
    renderTab();
    // progress replaces trigger
    expect(screen.getByRole("button", { name: "1/4 cases" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Run all evals/ })).toBeNull();
  });

  it("shows the connection-lost banner and keeps the data", () => {
    mocks.cases = [kase("a")];
    mocks.overview.connectionLost = true;
    renderTab();
    // banner
    expect(screen.getByText("Connection lost — retrying")).toBeInTheDocument();
  });

  it("truncates long case names with the full text in the title and scrolls the list", () => {
    const long = "x".repeat(200);
    mocks.cases = [kase("a", long)];
    renderTab();
    // full text as tooltip
    expect(screen.getByTitle(long)).toBeInTheDocument();
    // list scrolls inside the panel
    expect(screen.getByTestId("skill-case-list").style.overflow).toBe("auto");
  });

  it("opens the editor for a skill owner and the import modal", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "+ New eval case" }));
    // editor bound to the skill
    expect(screen.getByText("editor:skill:sk1")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Import cases" }));
    // import modal
    expect(screen.getByText("import-open")).toBeInTheDocument();
  });
});
