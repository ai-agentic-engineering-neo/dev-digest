import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunTrace } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/runs.json"; // apps/web/messages/en/runs.json

// Mock the trace hooks so the drawer renders without a query client / SSE.
const TRACE: RunTrace = {
  config: { agent: "Security", version: "1", provider: "openai", model: "gpt-4.1", pr: 482, source: "local" },
  stats: { duration_ms: 8200, tokens_in: 12000, tokens_out: 1500, cost_usd: 0.0142, findings: 2, grounding: "2/2 passed" },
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

const traceRef = vi.hoisted(() => ({ current: null as RunTrace | null }));
vi.mock("../../../../../../../lib/hooks/trace", () => ({
  useRunTrace: () => ({ data: traceRef.current ?? TRACE, isLoading: false }),
}));
vi.mock("../../../../../../../lib/hooks/reviews", () => ({
  useRunEvents: () => ({ events: [], running: false }),
}));

import RunTraceDrawer from "./RunTraceDrawer";

afterEach(() => {
  cleanup();
  traceRef.current = null;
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
    expect(screen.getByText("COST")).toBeInTheDocument();
    expect(screen.getByText("$0.014")).toBeInTheDocument();
    expect(screen.getByText("Tool calls")).toBeInTheDocument();
  });

  it("switches to the live log tab", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    fireEvent.click(screen.getByText("log"));
    // LiveLogStream renders its filter input
    expect(screen.getByPlaceholderText("Filter log…")).toBeInTheDocument();
  });
});

describe("Run Trace drawer — skills (M2)", () => {
  it("shows the skills tokens and one chip per loaded skill, in order", () => {
    traceRef.current = {
      ...TRACE,
      prompt_assembly: {
        ...TRACE.prompt_assembly,
        skills_tokens: 412,
        skills_used: [
          { id: "s1", name: "pr-quality-rubric", version: 5 },
          { id: "s2", name: "secret-leakage-gate", version: 1 },
        ],
      },
    };
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    fireEvent.click(screen.getByText("Prompt assembly"));
    expect(screen.getByText("+412 tokens")).toBeInTheDocument();
    const chips = screen.getAllByText(/ v\d+$/).map((el) => el.textContent);
    expect(chips).toEqual(["pr-quality-rubric v5", "secret-leakage-gate v1"]);
  });

  it("renders a pre-M2 trace's skills block without the token chip", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    fireEvent.click(screen.getByText("Prompt assembly"));
    expect(screen.getByText("Skills (dynamic)")).toBeInTheDocument();
    expect(screen.queryByText(/tokens$/)).not.toBeInTheDocument();
  });
});

describe("Run Trace drawer — intent (M3)", () => {
  it("shows the Intent prompt block and the Configuration row", () => {
    traceRef.current = {
      ...TRACE,
      prompt_assembly: { ...TRACE.prompt_assembly, intent: "## PR intent (derived, unverified)\nType: feature" },
      intent: {
        status: "used",
        confidence: "explicit",
        change_type: "feature",
        cached: true,
        tokens_in: 1200,
        tokens_out: 180,
        sources_used: ["doc"],
      },
    };
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    expect(screen.getByText("linked docs · cached")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Prompt assembly"));
    expect(screen.getByText("PR intent (dynamic)")).toBeInTheDocument();
  });

  it("renders a trace stored before M3 without an intent row or block", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    fireEvent.click(screen.getByText("Prompt assembly"));
    expect(screen.queryByText("PR intent (dynamic)")).not.toBeInTheDocument();
    expect(screen.queryByText("Intent")).not.toBeInTheDocument();
  });
});

describe("Run Trace drawer — project context (M5)", () => {
  const read = (path: string, status: "read" | "missing" | "no_clone" | "over_budget", tokens: number) => ({
    path,
    source: "agent",
    tokens,
    status,
  });

  it("shows each document with its tokens and status in text, and the short commit", () => {
    traceRef.current = {
      ...TRACE,
      specs_read: [
        read("docs/a.md", "read", 120),
        read("docs/b.md", "missing", 0),
        read("docs/c.md", "no_clone", 0),
        read("docs/d.md", "over_budget", 9000),
      ],
      context_commit: "abc1234def",
    };
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    expect(screen.getByText("docs/a.md").textContent).toContain("120 tokens");
    expect(screen.getByText("docs/a.md").textContent).toContain("read");
    expect(screen.getByText("docs/b.md").textContent).toContain("missing");
    expect(screen.getByText("docs/c.md").textContent).toContain("no clone");
    expect(screen.getByText("docs/d.md").textContent).toContain("over budget");
    expect(screen.getByText("commit abc1234")).toBeInTheDocument();
  });

  it("renders legacy string entries as bare paths", () => {
    traceRef.current = { ...TRACE, specs_read: ["docs/old.md"] };
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    expect(screen.getByText("docs/old.md").textContent).toBe("docs/old.md");
  });

  it("labels the prompt block as untrusted", () => {
    traceRef.current = { ...TRACE, prompt_assembly: { ...TRACE.prompt_assembly, specs: "## Project context" } };
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    fireEvent.click(screen.getByText("Prompt assembly"));
    expect(screen.getByText("Project context (untrusted)")).toBeInTheDocument();
  });
});
