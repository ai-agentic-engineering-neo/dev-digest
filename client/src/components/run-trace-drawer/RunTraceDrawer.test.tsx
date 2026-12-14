import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunTrace } from "@devdigest/shared";
import messages from "../../../messages/en/runs.json"; // apps/web/messages/en/runs.json

// Mock the trace hooks so the drawer renders without a query client / SSE.
const TRACE: RunTrace = {
  config: { agent: "Security", version: "1", provider: "openai", model: "gpt-4.1", pr: 482, source: "local" },
  stats: { duration_ms: 8200, tokens_in: 12000, tokens_out: 1500, findings: 2, grounding: "2/2 passed" },
  prompt_assembly: { system: "You are a reviewer.", skills: "### skill", memory: null, specs: null, user: "Review PR #482" },
  tool_calls: [{ tool: "review_file", args: "src/config.ts", meta: "single-pass", ms: 1200 }],
  raw_output: '{"verdict":"request_changes"}',
  memory_pulled: [{ pr: 471, text: "rate-limit public endpoints" }],
  specs_read: [],
  log: [
    { t: "00.10", kind: "info", msg: "Starting review with agent Security" },
    { t: "00.90", kind: "result", msg: "Citation grounding: 2/2 passed" },
  ],
};

// Swappable per test (e.g. a priced trace vs an old trace with no cost_usd).
let current: RunTrace = TRACE;

vi.mock("@/lib/hooks/trace", () => ({
  useRunTrace: () => ({ data: current, isLoading: false }),
}));
vi.mock("@/lib/hooks/reviews", () => ({
  useRunEvents: () => ({ events: [], running: false }),
}));

import RunTraceDrawer from "./RunTraceDrawer";

afterEach(() => {
  cleanup();
  current = TRACE;
});

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <div data-theme="dark">{ui}</div>
    </NextIntlClientProvider>,
  );
}

describe("A5 Run Trace drawer (smoke)", () => {
  it("renders the trace tabs and stats", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Stats")).toBeInTheDocument();
    expect(screen.getByText("2/2 passed")).toBeInTheDocument();
    expect(screen.getByText("Tool calls")).toBeInTheDocument();
  });

  it("shows a COST stat tile with the run's cost", () => {
    current = { ...TRACE, stats: { ...TRACE.stats, cost_usd: 0.06 } };
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    expect(screen.getByText("COST")).toBeInTheDocument();
    expect(screen.getByText("$0.060")).toBeInTheDocument();
  });

  it("shows 'n/a' in the COST tile when the cost is unknown", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    // The cost of an old trace is unknown, so the tile says n/a rather than a dash.
    expect(screen.getByText("COST")).toBeInTheDocument();
    expect(screen.getByText("n/a")).toBeInTheDocument();
  });

  it("says 'not recorded' for a trace stored before the grounding gate was recorded", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    // No grounding_gate on the trace means the section reports it was not recorded.
    expect(screen.getByText("Grounding gate")).toBeInTheDocument();
    expect(screen.getByText("not recorded")).toBeInTheDocument();
  });

  it("lists kept and dropped findings with the gate's reason as plain text", () => {
    current = {
      ...TRACE,
      grounding_gate: {
        reached: true,
        decisions: [
          { title: "Kept one", file: "a.ts", start_line: 1, end_line: 1, status: "kept", reason: null },
          {
            title: "Dropped one",
            file: "b.ts",
            start_line: 4,
            end_line: 6,
            status: "dropped",
            reason: "<img src=x onerror=alert(1)> line not in diff",
          },
        ],
      },
    };
    const { container } = renderWithIntl(
      <RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />,
    );
    // Counts match the decisions and the reason shows as text, never as markup.
    expect(screen.getByText("1 kept · 1 dropped")).toBeInTheDocument();
    expect(screen.getByText("<img src=x onerror=alert(1)> line not in diff")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
  });

  it("says the gate was not reached when the run ended before it", () => {
    current = { ...TRACE, grounding_gate: { reached: false, decisions: [] } };
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    // A run that failed early reports that the gate never ran.
    expect(screen.getByText("The run ended before the grounding gate ran.")).toBeInTheDocument();
  });

  it("shows per-section token counts in the prompt assembly, tolerating absence", () => {
    current = { ...TRACE, prompt_assembly: { ...TRACE.prompt_assembly, prompt_tokens: { system: 12, skills: 340 } } };
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    fireEvent.click(screen.getByText("Prompt assembly"));
    expect(screen.getByText("340 tokens")).toBeInTheDocument();
    expect(screen.getByText("12 tokens")).toBeInTheDocument();
  });

  it("tags each spec read as attached or intent, each path once", () => {
    current = {
      ...TRACE,
      specs_read: ["specs/a.md", "specs/b.md"],
      project_context: {
        tokens: 300,
        clone_sha: "abc",
        docs: [
          { path: "specs/a.md", source: { kind: "agent", name: "Security" }, tokens: 200, status: "injected" },
          { path: "docs/c.md", source: { kind: "skill", name: "rubric" }, tokens: 100, status: "truncated" },
          { path: "docs/gone.md", source: { kind: "agent", name: "Security" }, tokens: 0, status: "missing" },
        ],
      },
    };
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    const tagOf = (path: string) => screen.getByText(path).parentElement!.textContent;
    expect(tagOf("specs/a.md")).toBe("specs/a.mdattached");
    expect(tagOf("specs/b.md")).toBe("specs/b.mdintent");
    expect(tagOf("docs/c.md")).toBe("docs/c.mdattached");
    expect(screen.getAllByText("specs/a.md")).toHaveLength(1);
    expect(screen.queryByText("docs/gone.md")).not.toBeInTheDocument();
  });

  it("shows the 'Project context — attached specs (untrusted)' row with the trace's project-context tokens", () => {
    current = {
      ...TRACE,
      prompt_assembly: { ...TRACE.prompt_assembly, specs: "<untrusted>path: specs/a.md</untrusted>", prompt_tokens: { specs: 999 } },
      project_context: { tokens: 321, clone_sha: null, docs: [] },
    };
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    fireEvent.click(screen.getByText("Prompt assembly"));
    expect(screen.getByText("Project context — attached specs (untrusted)")).toBeInTheDocument();
    expect(screen.getByText("321 tokens")).toBeInTheDocument();
    expect(screen.queryByText("999 tokens")).not.toBeInTheDocument();
    // expands to the full injected text
    fireEvent.click(screen.getByText("Project context — attached specs (untrusted)"));
    expect(screen.getByText("<untrusted>path: specs/a.md</untrusted>")).toBeInTheDocument();
  });

  it("omits the row for a trace without project context (stored before this feature)", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    fireEvent.click(screen.getByText("Prompt assembly"));
    expect(screen.queryByText("Project context — attached specs (untrusted)")).not.toBeInTheDocument();
  });

  it("switches to the live log tab", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    fireEvent.click(screen.getByText("log"));
    // LiveLogStream renders its filter input
    expect(screen.getByPlaceholderText("Filter log…")).toBeInTheDocument();
  });
});
