import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { RunTrace } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { column, multiRun } from "../../test-fixtures";
import { MultiRunResults } from "./MultiRunResults";

const nav = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const TRACE: RunTrace = {
  config: { agent: "Agent a1", version: "1", provider: "openai", model: "gpt-4.1", pr: 7, source: "local" },
  stats: { duration_ms: 8200, tokens_in: 12000, tokens_out: 1500, cost_usd: 0.0142, findings: 2, grounding: "2/2 passed" },
  prompt_assembly: { system: "sys", skills: null, memory: null, specs: null, user: "usr" },
  tool_calls: [],
  raw_output: '{"verdict":"approve"}',
  memory_pulled: [],
  specs_read: [],
  log: [],
};

const sources: string[] = [];
class FakeEventSource {
  onmessage: unknown = null;
  onerror: unknown = null;
  constructor(url: string) {
    sources.push(url);
  }
  addEventListener() {}
  close() {}
}

let runs = multiRun([
  column({ agent_id: "a1", status: "done" }),
  column({ agent_id: "a2", status: "running", score: null, duration_ms: null }),
]);
function api() {
  return mockApi((_m, path) => (path.endsWith("/trace") ? TRACE : runs));
}

beforeEach(() => {
  nav.search = "";
  sources.length = 0;
  vi.stubGlobal("EventSource", FakeEventSource);
  runs = multiRun([
    column({ agent_id: "a1", status: "done" }),
    column({ agent_id: "a2", status: "running", score: null, duration_ms: null }),
  ]);
});
afterEach(() => vi.useRealTimers());

describe("MultiRunResults — View trace", () => {
  it("opens the stored trace of a finished column's run in the shared drawer", async () => {
    const calls = api();
    renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    const col = await screen.findByTestId("column-a1");
    fireEvent.click(within(col).getByRole("button", { name: "View trace" }));
    expect(await screen.findByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Stats")).toBeInTheDocument();
    expect(screen.getByText("2/2 passed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copy raw output/ })).toBeEnabled();
    expect(calls.some((c) => c.path === "/runs/run-a1/trace")).toBe(true);
    expect(screen.getByText(/Agent a1/, { selector: "h2, [role=dialog] *" })).toBeInTheDocument();
  });

  it("opens a running column's drawer on the live log, not the stored trace", async () => {
    api();
    renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    const col = await screen.findByTestId("column-a2");
    fireEvent.click(within(col).getByRole("button", { name: "View trace" }));
    expect(await screen.findByPlaceholderText("Filter log…")).toBeInTheDocument();
    expect(sources.some((u) => u.endsWith("/runs/run-a2/events"))).toBe(true);
    // The drawer shows the log, not the stored trace, while the run is live.
    expect(screen.queryByText("Configuration")).toBeNull();
  });

  it("opens the drawer of the selected agent from a tab", async () => {
    nav.search = "view=tabs&agent=a1";
    const calls = api();
    renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    fireEvent.click(await screen.findByRole("button", { name: "View trace" }));
    await waitFor(() => expect(calls.some((c) => c.path === "/runs/run-a1/trace")).toBe(true));
    expect(await screen.findByText("Configuration")).toBeInTheDocument();
  });

  it("closes on request and stays open while a poll updates the column", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api();
    renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    const col = await screen.findByTestId("column-a2");
    fireEvent.click(within(col).getByRole("button", { name: "View trace" }));
    expect(await screen.findByPlaceholderText("Filter log…")).toBeInTheDocument();
    runs = multiRun([
      column({ agent_id: "a1", status: "done" }),
      column({ agent_id: "a2", status: "running", score: null, duration_ms: null, cost_usd: 0.01 }),
    ]);
    await act(() => vi.advanceTimersByTimeAsync(4100));
    expect(screen.getByPlaceholderText("Filter log…")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    expect(screen.queryByPlaceholderText("Filter log…")).toBeNull();
  });

  it("offers no trace for a deleted column whose run is gone", async () => {
    runs = multiRun([column({ agent_id: "a1", status: "deleted", duration_ms: null, cost_usd: null, score: null })]);
    api();
    renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    await screen.findByTestId("column-a1");
    expect(screen.queryByRole("button", { name: "View trace" })).toBeNull();
  });
});
