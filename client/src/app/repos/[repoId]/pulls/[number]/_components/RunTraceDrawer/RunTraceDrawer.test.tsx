import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunTrace } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import messages from "../../../../../../../../messages/en/runs.json"; // apps/web/messages/en/runs.json

/** A fresh trace per test; `null` skills is a trace recorded without them. */
function makeTrace(skills: string[] | null = ["secret-gate", "pr-rubric"]): RunTrace {
  return {
    config: {
      agent: "Security",
      version: "1",
      provider: "openai",
      model: "gpt-4.1",
      pr: 482,
      source: "local",
      ...(skills && { skills }),
    },
    stats: { duration_ms: 8200, tokens_in: 12000, tokens_out: 1500, cost_usd: 0.06, findings: 2, grounding: "2/2 passed" },
    prompt_assembly: { system: "You are a reviewer.", skills: "### skill", skills_tokens: 1234, memory: null, specs: null, user: "Review PR #482" },
    tool_calls: [{ tool: "review_file", args: "src/config.ts", meta: "single-pass", ms: 1200 }],
    raw_output: '{"verdict":"request_changes"}',
    memory_pulled: [{ pr: 471, text: "rate-limit public endpoints" }],
    specs_read: [],
    log: [
      { t: "00.10", kind: "info", msg: "Starting review with agent Security" },
      { t: "00.90", kind: "result", msg: "Citation grounding: 2/2 passed" },
    ],
  };
}

// Only the SSE stream is stubbed (jsdom has no EventSource); the trace comes through the real hook.
vi.mock("@/lib/hooks/reviews", () => ({
  useRunEvents: () => ({ events: [], running: false }),
}));

import { RunTraceDrawer } from "./RunTraceDrawer";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Render the drawer and wait until the trace has loaded. */
async function renderDrawer(trace: RunTrace = makeTrace()) {
  const http = mockApi({ "GET /runs/r1/trace": () => ({ body: trace }) });
  renderWithProviders(
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <div data-theme="dark">
        <RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />
      </div>
    </NextIntlClientProvider>,
  );
  await screen.findByText("Configuration");
  return http;
}

describe("A5 Run Trace drawer (smoke)", async () => {
  it("renders the trace tabs and stats", async () => {
    await renderDrawer();
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Stats")).toBeInTheDocument();
    expect(screen.getByText("2/2 passed")).toBeInTheDocument();
    expect(screen.getByText("Tool calls")).toBeInTheDocument();
    // M1: COST tile next to DURATION / TOKENS / FINDINGS
    expect(screen.getByText("COST")).toBeInTheDocument();
    expect(screen.getByText("$0.060")).toBeInTheDocument();
    expect(screen.getByText("12K→1.5K")).toBeInTheDocument();
  });

  it("lists the loaded skills, in prompt order", async () => {
    await renderDrawer();
    expect(screen.getByText("Skills loaded")).toBeInTheDocument();
    expect(screen.getAllByText(/^(secret-gate|pr-rubric)$/).map((el) => el.textContent)).toEqual([
      "secret-gate",
      "pr-rubric",
    ]);
  });

  it("omits the skills row for a trace recorded without it", async () => {
    await renderDrawer(makeTrace(null));
    expect(screen.queryByText("Skills loaded")).not.toBeInTheDocument();
  });

  it("opens a searchable dialog from a prompt block and copies the block", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { userAgent: navigator.userAgent, clipboard: { writeText } });
    await renderDrawer();

    const systemRow = screen.getByText("System").closest("div")!;
    fireEvent.click(within(systemRow).getByRole("button", { name: "Copy block" }));
    expect(writeText).toHaveBeenCalledWith("You are a reviewer.");
    // Copying does not open the dialog (the drawer is the only dialog).
    expect(screen.getAllByRole("dialog")).toHaveLength(1);

    fireEvent.click(screen.getByText("Skills (dynamic)"));
    expect(screen.getAllByRole("dialog")).toHaveLength(2);
    const search = screen.getByPlaceholderText("Search in this block…");
    fireEvent.change(search, { target: { value: "skill" } });
    expect(screen.getByText("1 line")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.getByText("No lines match “zzz”")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(search).toHaveValue("");

    const blockDialog = search.closest<HTMLElement>('[role="dialog"]')!;
    fireEvent.click(within(blockDialog).getByRole("button", { name: "Close" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("opens the dialog from «expand»", async () => {
    await renderDrawer();
    fireEvent.click(screen.getByRole("button", { name: "Expand System" }));
    expect(screen.getByPlaceholderText("Search in this block…")).toBeInTheDocument();
  });

  it("shows the token count next to the skills block", async () => {
    await renderDrawer();
    expect(screen.getByText("Skills (dynamic)")).toBeInTheDocument();
    expect(screen.getByText("~1,234 tokens")).toBeInTheDocument();
  });

  it("shows the derived intent slot of the prompt and copies it", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { userAgent: navigator.userAgent, clipboard: { writeText } });
    const trace = makeTrace();
    trace.prompt_assembly.intent = "Intent: rate limit the API";
    await renderDrawer(trace);

    const row = screen.getByText("Stated intent — derived (dynamic)").closest("div")!;
    fireEvent.click(within(row).getByRole("button", { name: "Copy block" }));

    expect(writeText).toHaveBeenCalledWith("Intent: rate limit the API");
  });

  it("omits the intent block for a run without an intent", async () => {
    await renderDrawer();
    expect(screen.getByText("System")).toBeInTheDocument();
    expect(screen.queryByText("Stated intent — derived (dynamic)")).not.toBeInTheDocument();
  });

  it("switches to the live log tab", async () => {
    await renderDrawer();
    fireEvent.click(screen.getByText("log"));
    // LiveLogStream renders its filter input
    expect(screen.getByPlaceholderText("Filter log…")).toBeInTheDocument();
  });
});
