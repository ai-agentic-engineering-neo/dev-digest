import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunTrace } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/runs.json"; // apps/web/messages/en/runs.json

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

// Each test may swap the trace the hook returns.
let current: RunTrace = TRACE;
vi.mock("../../../../../../../lib/hooks/trace", () => ({
  useRunTrace: () => ({ data: current, isLoading: false }),
}));
vi.mock("../../../../../../../lib/hooks/reviews", () => ({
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

  it("switches to the live log tab", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    fireEvent.click(screen.getByText("log"));
    // LiveLogStream renders its filter input
    expect(screen.getByPlaceholderText("Filter log…")).toBeInTheDocument();
  });

  it("says no model calls were recorded for a trace saved before llm_calls existed", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" onClose={() => {}} />);
    expect(screen.getByText("Model calls")).toBeInTheDocument();
    expect(screen.getByText("No model calls recorded for this run.")).toBeInTheDocument();
  });
});

describe("Run Trace drawer — model calls and reasoning", () => {
  const base = { finish_reason: "stop", tokens_in: 1200, tokens_out: 300, reasoning_tokens: null, parsed: true };
  const withCalls: RunTrace = {
    ...TRACE,
    llm_calls: [
      {
        ...base,
        chunk: "all files",
        attempt: 1,
        generation_id: "gen-abc",
        reasoning_tokens: 42,
        reasoning: "Check the config file\nThe secret key looks hardcoded\nVerdict: request changes",
        reasoning_hidden: false,
      },
      { ...base, chunk: "src/a.ts", attempt: 2, generation_id: "gen-def", reasoning: null, reasoning_hidden: false },
      { ...base, chunk: "src/b.ts", attempt: 1, generation_id: null, reasoning: null, reasoning_hidden: true, parsed: false },
    ],
  };

  it("lists each call with its metadata and the no-reasoning states", () => {
    current = withCalls;
    renderWithIntl(<RunTraceDrawer runId="r1" onClose={() => {}} />);
    expect(screen.getByText("all files")).toBeInTheDocument();
    expect(screen.getByText(/finish: stop · 1200→300 tok · 42 reasoning tok · gen-abc/)).toBeInTheDocument();
    expect(screen.getByText(/failed schema/)).toBeInTheDocument();
    expect(screen.getByText("Reasoning")).toBeInTheDocument();
    expect(screen.getByText("The model returned no reasoning.")).toBeInTheDocument();
    expect(screen.getByText("Reasoning hidden by the provider.")).toBeInTheDocument();
  });

  it("copies the full reasoning with one click", () => {
    current = withCalls;
    const writeText = vi.fn();
    Object.assign(navigator, { clipboard: { writeText } });
    renderWithIntl(<RunTraceDrawer runId="r1" onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText("Copy"));
    expect(writeText).toHaveBeenCalledWith(withCalls.llm_calls![0]!.reasoning);
  });

  it("opens the reasoning in a modal and searches it line by line", () => {
    current = withCalls;
    renderWithIntl(<RunTraceDrawer runId="r1" onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText("Open fullscreen"));
    fireEvent.change(screen.getByPlaceholderText("Search in this block…"), { target: { value: "secret" } });
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
    expect(screen.getByText("secret")).toBeInTheDocument();
    expect(screen.queryByText(/Check the config file/)).not.toBeInTheDocument();
  });
});
