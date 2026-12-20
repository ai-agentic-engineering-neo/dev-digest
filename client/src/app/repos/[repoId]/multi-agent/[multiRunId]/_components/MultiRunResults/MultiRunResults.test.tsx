import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { ApiErrorReply, mockApi, renderWithProviders } from "@/test/render";
import { column, findingRecord, multiRun } from "../../test-fixtures";
import { MultiRunResults } from "./MultiRunResults";

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: nav.push }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

beforeEach(() => {
  nav.replace.mockReset();
  nav.push.mockReset();
  nav.search = "";
});
afterEach(() => vi.useRealTimers());

const TWO = [
  column({ agent_id: "a1", score: 85, findings: [findingRecord("f1", "WARNING")] }),
  column({ agent_id: "a2", score: 45 }),
];

describe("MultiRunResults", () => {
  it("renders the header, the columns in order and the Configure link", async () => {
    mockApi(() => multiRun(TWO));
    renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    expect(await screen.findByText("Fix the thing")).toBeInTheDocument();
    expect(screen.getByText("#7")).toBeInTheDocument();
    expect(screen.getByText("2 selected agents · parallel")).toBeInTheDocument();
    expect(screen.getByText("2 agents · parallel · 9.0s total · $0.20")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Configure run" })).toHaveAttribute(
      "href",
      "/repos/r1/multi-agent?pr=pr1&agents=a1%2Ca2",
    );
    const cols = screen.getAllByTestId(/^column-/);
    expect(cols.map((c) => c.getAttribute("data-testid"))).toEqual(["column-a1", "column-a2"]);
    expect(within(cols[0]!).getByText("Agent a1")).toBeInTheDocument();
    expect(within(cols[0]!).getByText("8.2s · $0.06")).toBeInTheDocument();
    expect(within(cols[0]!).getByText("85")).toBeInTheDocument();
    expect(within(cols[0]!).getByText("1 finding")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "View trace" })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "columns" })).toHaveAttribute("aria-pressed", "true");
  });

  it("writes the view to the URL and reads it back", async () => {
    mockApi(() => multiRun(TWO));
    const { unmount } = renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    fireEvent.click(await screen.findByRole("button", { name: "tabs" }));
    expect(nav.replace).toHaveBeenCalledWith("/repos/r1/multi-agent/m1?view=tabs");
    unmount();
    nav.search = "view=tabs&agent=a2";
    renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    expect(await screen.findByRole("button", { name: "tabs" })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows 5 findings and '+2 more', which opens that agent in Tabs", async () => {
    const seven = Array.from({ length: 7 }, (_, i) => findingRecord(`f${i}`, "SUGGESTION", i + 1));
    mockApi(() => multiRun([column({ agent_id: "a1", findings: seven })]));
    renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    expect(await screen.findByText("Finding f4")).toBeInTheDocument();
    expect(screen.queryByText("Finding f5")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "+2 more" }));
    expect(nav.replace).toHaveBeenCalledWith("/repos/r1/multi-agent/m1?view=tabs&agent=a1");
  });

  it("switches a running column to its result when the poll sees it done", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let status: "running" | "done" = "running";
    mockApi(() => multiRun([column({ agent_id: "a1", status, score: status === "done" ? 90 : null, duration_ms: status === "done" ? 3000 : null })]));
    renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    const col = await screen.findByTestId("column-a1");
    expect(within(col).getAllByText("running").length).toBeGreaterThan(0);
    status = "done";
    await act(() => vi.advanceTimersByTimeAsync(4100));
    await waitFor(() => expect(within(screen.getByTestId("column-a1")).getByText("90")).toBeInTheDocument());
  });

  it("shows not-found for a 404 and an error with retry for a 500", async () => {
    mockApi(() => new ApiErrorReply(404, { error: { code: "not_found", message: "gone" } }));
    const first = renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    expect(await screen.findByText("Multi-agent run not found")).toBeInTheDocument();
    first.unmount();

    let fail = true;
    mockApi(() => (fail ? new ApiErrorReply(500, { error: { code: "boom", message: "kaput" } }) : multiRun(TWO)));
    renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("kaput");
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("Fix the thing")).toBeInTheDocument();
  });

  it("shows a loading state while the read is pending", () => {
    mockApi(() => multiRun(TWO));
    renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });
});
