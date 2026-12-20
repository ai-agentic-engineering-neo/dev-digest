import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { mockApi, renderWithProviders } from "@/test/render";
import { queryKeys } from "@/lib/hooks/query-keys";
import { column, findingRecord, multiRun } from "../../test-fixtures";
import { MultiRunResults } from "../MultiRunResults";

const nav = vi.hoisted(() => ({ replace: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

beforeEach(() => {
  nav.replace.mockReset();
  nav.search = "view=tabs&agent=a1";
});

function data(accepted = false) {
  const f = { ...findingRecord("f1", "CRITICAL"), accepted_at: accepted ? "2026-12-20T10:00:00Z" : null };
  return multiRun([
    column({ agent_id: "a1", score: 85, summary: "Looks **fine**", findings: [f] }),
    column({ agent_id: "a2", status: "running", score: null, duration_ms: null, cost_usd: null }),
  ]);
}

describe("TabsView", () => {
  it("shows a tab per agent with score or status, and switches tabs through the URL", async () => {
    mockApi(() => data());
    renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    const tab1 = await screen.findByRole("tab", { name: /Agent a1/ });
    expect(tab1).toHaveTextContent("85");
    expect(tab1).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /Agent a2/ })).toHaveTextContent("running");
    fireEvent.click(screen.getByRole("tab", { name: /Agent a2/ }));
    expect(nav.replace).toHaveBeenCalledWith("/repos/r1/multi-agent/m1?view=tabs&agent=a2");
  });

  it("shows the agent card and an expandable finding with its actions, Learn disabled", async () => {
    mockApi(() => data());
    renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    const panel = await screen.findByRole("tabpanel");
    expect(panel).toHaveTextContent("8.2s · $0.06");
    expect(screen.getByText("fine")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View trace" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Finding f1/ }));
    expect(await screen.findByText("because")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accept" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Turn into eval case/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Learn" })).toBeDisabled();
    expect(screen.queryByText("Reply to author")).toBeNull();
  });

  it("opens the finding named in the URL and posts accept, then refreshes the reads", async () => {
    nav.search = "view=tabs&agent=a1&finding=f1";
    let accepted = false;
    const calls = mockApi((method, path) => {
      if (method === "POST" && path === "/findings/f1/accept") {
        accepted = true;
        return { ok: true };
      }
      return data(accepted);
    });
    const { qc } = renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    fireEvent.click(await screen.findByRole("button", { name: "Accept" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === "/findings/f1/accept")).toBe(true));
    await waitFor(() => expect(screen.getByText("accepted")).toBeInTheDocument());
    const keys = invalidate.mock.calls.map(([f]) => f?.queryKey);
    expect(keys).toEqual(expect.arrayContaining([queryKeys.reviews("pr1"), queryKeys.multiAgentRunAll()]));
  });
});
