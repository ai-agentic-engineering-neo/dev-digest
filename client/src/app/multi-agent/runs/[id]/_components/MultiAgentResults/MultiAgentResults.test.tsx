import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { MultiAgentRun } from "@devdigest/shared";
import runsMessages from "../../../../../../../messages/en/runs.json";
import prMessages from "../../../../../../../messages/en/prReview.json";
import { column, finding, multiRun } from "./testFixtures";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/finding-card/_components/EvalCaseAction", () => ({ EvalCaseAction: () => null }));
vi.mock("@/components/run-trace-drawer", () => ({
  default: (p: { runId: string; running?: boolean }) => (
    <div data-testid="drawer">{`trace ${p.runId} ${p.running ? "live" : "ended"}`}</div>
  ),
}));

let run: MultiAgentRun | undefined;
let isError = false;
const refetch = vi.fn();
let streams: Record<string, { lastLine: string | null; ended: boolean }> = {};
let onEnded: (id: string) => void = () => {};
vi.mock("@/lib/hooks/multi-agent", () => ({
  useMultiAgentRun: () => ({ data: run, isLoading: false, isError, refetch }),
  usePrMultiAgentRuns: () => ({
    data: { runs: [{ id: "ma1", ran_at: "2026-01-01T00:00:00.000Z", status: "done", agent_count: 2 }, { id: "ma0", ran_at: "2025-12-31T00:00:00.000Z", status: "partial", agent_count: 3 }] },
  }),
  useRunStreams: (_ids: string[], cb: (id: string) => void) => {
    onEnded = cb;
    return streams;
  },
}));
const cancelMutate = vi.fn();
const findingMutate = vi.fn();
vi.mock("@/lib/hooks/reviews", () => ({
  useCancelRun: () => ({ mutate: cancelMutate }),
  useFindingAction: () => ({ mutate: findingMutate, isPending: false, variables: undefined }),
}));

import { MultiAgentResults } from "./MultiAgentResults";

beforeEach(() => {
  run = multiRun();
  isError = false;
  streams = {};
  localStorage.clear();
  push.mockReset();
  refetch.mockReset();
  cancelMutate.mockReset();
  findingMutate.mockReset();
});
afterEach(cleanup);

function renderPage() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ runs: runsMessages, prReview: prMessages }}>
      <MultiAgentResults id="ma1" />
    </NextIntlClientProvider>,
  );
}

describe("MultiAgentResults — header", () => {
  it("shows the PR, the parallel agent count, totals and duplicates, never 'worktrees'", () => {
    const { container } = renderPage();
    // Header facts come from the run; the old "worktrees" wording is gone.
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("#42Add caching");
    expect(screen.getByText("2 selected agents · parallel")).toBeInTheDocument();
    expect(screen.getByText("14.0s total")).toBeInTheDocument();
    expect(screen.getByText("$0.100")).toBeInTheDocument();
    expect(screen.getByText("1 duplicate finding grouped")).toBeInTheDocument();
    expect(container.textContent?.toLowerCase()).not.toContain("worktree");
  });

  it("shows the diff-only badge when the repo was not indexed", () => {
    run = multiRun({ diff_only: true });
    renderPage();
    // The run used the diff only, and says so.
    expect(screen.getByText("diff-only (repo not indexed)")).toBeInTheDocument();
  });

  it("renders a PR title with markup as plain text", () => {
    run = multiRun({ pr_title: "<img src=x onerror=alert(1)> fix" });
    const { container } = renderPage();
    // The title is text, not an element.
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("<img src=x onerror=alert(1)> fix");
    expect(container.querySelector("img")).toBeNull();
  });

  it("offers Configure run for this PR and this run's agents, and earlier runs", () => {
    renderPage();
    // The link prefills the PR and the agents; the select lists both runs and switches on change.
    expect(screen.getByRole("link", { name: "Configure run" })).toHaveAttribute(
      "href",
      "/multi-agent?pr=pr1&agents=r1%2Cr2",
    );
    fireEvent.change(screen.getByLabelText("Earlier runs"), { target: { value: "ma0" } });
    expect(push).toHaveBeenCalledWith("/multi-agent/runs/ma0");
  });
});

describe("MultiAgentResults — columns", () => {
  it("shows each agent's column with score, cost, duration and finding cards", () => {
    renderPage();
    const col = screen.getByRole("region", { name: "Security" });
    // Name, numbers, count and the finding with its severity, title and file:line.
    expect(within(col).getByText("12.3s")).toBeInTheDocument();
    expect(within(col).getByText("$0.050")).toBeInTheDocument();
    expect(within(col).getByText("80")).toBeInTheDocument();
    expect(within(col).getByText("1 finding")).toBeInTheDocument();
    expect(within(col).getByText("Null deref")).toBeInTheDocument();
    expect(within(col).getByText("src/a.ts:10-12")).toBeInTheDocument();
    expect(within(col).getByRole("button", { name: "View trace" })).toBeInTheDocument();
  });

  it("keeps normal column width and scrolls sideways with many agents", () => {
    run = multiRun({
      agent_count: 6,
      columns: ["a", "b", "c", "d", "e", "f"].map((n) => column({ run_id: n, agent_name: `Agent ${n}` })),
    });
    renderPage();
    // The row scrolls horizontally and no column shrinks below the fixed width.
    const region = screen.getByRole("region", { name: "Agent columns" });
    expect(region).toHaveStyle({ overflowX: "auto" });
    expect(screen.getByRole("region", { name: "Agent a" })).toHaveStyle({ minWidth: "300px" });
  });

  it("shows queued, running (with newest log line and Cancel) and failed columns", () => {
    run = multiRun({
      status: "running",
      columns: [
        column({ run_id: "q", agent_name: "Queued one", status: "queued", started_at: null, duration_ms: null, score: null }),
        column({ run_id: "u", agent_name: "Running one", status: "running", duration_ms: null, score: null }),
        column({ run_id: "x", agent_name: "Failed one", status: "failed", error: "provider exploded", score: null }),
      ],
    });
    streams = { u: { lastLine: "reading src/a.ts", ended: false } };
    renderPage();
    // Queued waits, running shows its last line and can be cancelled, failed shows the stored error.
    expect(within(screen.getByRole("region", { name: "Queued one" })).getByText("Waiting for a free slot…")).toBeInTheDocument();
    const running = screen.getByRole("region", { name: "Running one" });
    expect(within(running).getByText("reading src/a.ts")).toBeInTheDocument();
    fireEvent.click(within(running).getByRole("button", { name: "Cancel" }));
    expect(cancelMutate).toHaveBeenCalledWith("u", expect.anything());
    expect(within(screen.getByRole("region", { name: "Failed one" })).getByText("provider exploded")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Failed one" })).getByRole("button", { name: "View trace" })).toBeInTheDocument();
  });

  it("shows a cancelled column with its trace link", () => {
    run = multiRun({
      columns: [column({ run_id: "c", agent_name: "Cancelled one", status: "cancelled", score: null })],
      agent_count: 1,
    });
    renderPage();
    // Cancelled is labelled and still offers the trace.
    const col = screen.getByRole("region", { name: "Cancelled one" });
    expect(within(col).getByText("cancelled")).toBeInTheDocument();
    expect(within(col).getByRole("button", { name: "View trace" })).toBeInTheDocument();
  });

  it("re-reads the run when a stream ends", () => {
    run = multiRun({
      status: "running",
      columns: [column({ run_id: "u", agent_name: "Running one", status: "running", score: null })],
      agent_count: 1,
    });
    renderPage();
    onEnded("u");
    // The ended stream triggers a refetch, so the finished state appears without a reload.
    expect(refetch).toHaveBeenCalled();
  });

  it("opens the live trace for a running agent and the stored trace for a finished one", () => {
    run = multiRun({
      columns: [
        column({ run_id: "u", agent_name: "Running one", status: "running", score: null }),
        column({ run_id: "d", agent_name: "Done one" }),
      ],
    });
    renderPage();
    fireEvent.click(within(screen.getByRole("region", { name: "Running one" })).getByRole("button", { name: "View trace" }));
    // A running agent opens the live log.
    expect(screen.getByTestId("drawer")).toHaveTextContent("trace u live");
    fireEvent.click(within(screen.getByRole("region", { name: "Done one" })).getByRole("button", { name: "View trace" }));
    // A finished agent opens the stored trace.
    expect(screen.getByTestId("drawer")).toHaveTextContent("trace d ended");
  });

  it("shows 'also found by' on grouped findings", () => {
    run = multiRun({
      groups: [
        {
          key: "g",
          representative_finding_id: "f1",
          file: "src/a.ts",
          start_line: 10,
          end_line: 12,
          title: "Null deref",
          severity: "WARNING",
          members: ["f1", "f2"].map((id, i) => ({
            finding_id: id,
            agent_id: `r${i + 1}`,
            agent_name: i === 0 ? "Security" : "Style",
            run_id: `r${i + 1}`,
            severity: "WARNING" as const,
            confidence: 0.8,
            title: "Null deref",
            rationale: "r",
            suggestion: null,
          })),
        },
      ],
    });
    renderPage();
    // Each column names the other agent that found the same thing.
    expect(within(screen.getByRole("region", { name: "Security" })).getByText("also found by: Style")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Style" })).getByText("also found by: Security")).toBeInTheDocument();
  });

  it("announces statuses through a polite live region", () => {
    renderPage();
    // Status changes are readable by assistive tech without moving focus.
    const live = screen.getAllByRole("status").find((el) => el.getAttribute("aria-live") === "polite")!;
    expect(live).toHaveTextContent("Security: done");
  });
});

describe("MultiAgentResults — tabs", () => {
  it("remembers the chosen mode in this browser", () => {
    const first = renderPage();
    fireEvent.click(screen.getByRole("radio", { name: "Tabs" }));
    // The choice is stored and applied on the next visit.
    expect(localStorage.getItem("dd-multi-agent-view")).toBe("tabs");
    first.unmount();
    renderPage();
    expect(screen.getByRole("radio", { name: "Tabs" })).toHaveAttribute("aria-checked", "true");
  });

  it("shows one tab per agent with score, summary card and expandable findings", () => {
    localStorage.setItem("dd-multi-agent-view", "tabs");
    renderPage();
    // The tab carries the score; the summary card shows the summary; the finding expands with its details.
    expect(screen.getByRole("button", { name: "Security · 80" })).toBeInTheDocument();
    expect(screen.getByText("Looks mostly fine.")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Null deref"));
    expect(screen.getByText("Check for null")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accept" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeInTheDocument();
  });

  it("disables Learn with an explanation and offers no Reply to author", () => {
    localStorage.setItem("dd-multi-agent-view", "tabs");
    renderPage();
    fireEvent.click(screen.getByText("Null deref"));
    // Learn is disabled and explained; there is no reply action.
    expect(screen.getByRole("button", { name: "Learn" })).toBeDisabled();
    expect(screen.getByText("Learn is not available yet")).toBeInTheDocument();
    expect(screen.queryByText("Reply to author")).not.toBeInTheDocument();
  });

  it("accepts exactly the one finding that was clicked", () => {
    localStorage.setItem("dd-multi-agent-view", "tabs");
    renderPage();
    fireEvent.click(screen.getByText("Null deref"));
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    // One mutation, for the original finding's id, on this PR.
    expect(findingMutate).toHaveBeenCalledTimes(1);
    expect(findingMutate).toHaveBeenCalledWith({ findingId: "f1", action: "accept", reply: undefined, prId: "pr1" });
  });

  it("renders model-written finding text without raw HTML", () => {
    localStorage.setItem("dd-multi-agent-view", "tabs");
    run = multiRun({
      columns: [
        column({
          run_id: "r1",
          agent_name: "Security",
          findings: [finding({ id: "f1", title: "<img src=x onerror=alert(1)>" })],
        }),
      ],
      agent_count: 1,
    });
    const { container } = renderPage();
    // The title shows as text and no image element is created.
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
  });
});

describe("MultiAgentResults — load states", () => {
  it("shows an error state with retry", () => {
    isError = true;
    run = undefined;
    renderPage();
    // Failure offers a retry that reloads the results.
    fireEvent.click(screen.getByRole("button", { name: /retry|try again/i }));
    expect(refetch).toHaveBeenCalled();
  });
});
