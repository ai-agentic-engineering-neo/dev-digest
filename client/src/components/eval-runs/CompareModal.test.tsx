import { describe, it, expect } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { mockApi, renderWithProviders } from "@/test/render";
import { CompareModal } from "./CompareModal";
import { RunsTable } from "./RunsTable";
import { runDetail, runSummary } from "./fixtures";

const OLD = runSummary({ id: "old", started_at: "2026-12-01T10:00:00Z", agent_version: 1 });
const NEW = runSummary({
  id: "new",
  started_at: "2026-12-03T10:00:00Z",
  agent_version: 2,
  dataset_version: "bbbb2222",
  cost_usd: 0.02,
  metrics: { ...runSummary().metrics!, recall: 0.8, invalid_citations: 3 },
});

const DETAILS: Record<string, unknown> = {
  "/eval-runs/old": runDetail(OLD, "Be strict.\nCheck secrets.", [{ id: "c1", name: "leak", status: "pass" }]),
  "/eval-runs/new": runDetail(NEW, "Be strict.\nCheck secrets.\nCheck SQL.", [{ id: "c1", name: "leak", status: "fail" }]),
};

function api(promoted = { id: "ag1", version: 4 }) {
  return mockApi((method, path) => {
    if (method === "POST") return promoted;
    return DETAILS[path];
  });
}

describe("CompareModal", () => {
  it("shows the older run first, metric changes in words, flips, prompt diff and the dataset warning", async () => {
    api();
    renderWithProviders(<CompareModal agentId="ag1" currentVersion={2} runs={[NEW, OLD]} onClose={() => {}} />);
    expect(screen.getByText("Compare runs · v1 → v2")).toBeInTheDocument();
    const cite = screen.getByRole("group", { name: "Recall" });
    expect(within(cite).getByText("70%")).toBeInTheDocument();
    expect(within(cite).getByText("80%")).toBeInTheDocument();
    expect(within(cite).getByText(/↑ 10pt/)).toHaveTextContent("· better");
    expect(screen.getByText(/Invalid citations \+2 · worse/)).toBeInTheDocument();
    expect(screen.getByText("Different case sets — metrics are not directly comparable")).toBeInTheDocument();
    expect(await screen.findByText("leak: pass → fail")).toBeInTheDocument();
    expect(await screen.findByText("Check SQL.")).toBeInTheDocument();
    // v2 is the active version here: nothing to promote.
    expect(screen.queryByRole("button", { name: /^Promote v/ })).not.toBeInTheDocument();
  });

  it("promotes the newer version after a confirmation, with one POST and a toast", async () => {
    const calls = api();
    renderWithProviders(<CompareModal agentId="ag1" currentVersion={3} runs={[OLD, NEW]} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Promote v2" }));
    const dialog = screen.getByRole("dialog", { name: "Promote v2?" });
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Promote" }));
    expect(await screen.findByText("v2 is now active (saved as v4)")).toBeInTheDocument();
    const posts = calls.filter((c) => c.method === "POST");
    expect(posts.map((c) => c.path)).toEqual(["/agents/ag1/versions/2/promote"]);
  });

  it("does not offer Promote for a sensitivity run", () => {
    api();
    renderWithProviders(
      <CompareModal agentId="ag1" currentVersion={3} runs={[OLD, { ...NEW, scope: "sensitivity" }]} onClose={() => {}} />,
    );
    expect(screen.queryByRole("button", { name: /^Promote v/ })).not.toBeInTheDocument();
  });

  it("closes on Escape and returns focus to Compare", async () => {
    api();
    renderWithProviders(<RunsTable agentId="ag1" currentVersion={2} runs={[OLD, NEW]} />);
    fireEvent.click(screen.getAllByRole("checkbox")[0]!);
    fireEvent.click(screen.getAllByRole("checkbox")[1]!);
    const compare = screen.getByRole("button", { name: "Compare" });
    compare.focus();
    fireEvent.click(compare);
    const dialog = await screen.findByRole("dialog", { name: /^Compare runs/ });
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(compare).toHaveFocus();
  });
});
