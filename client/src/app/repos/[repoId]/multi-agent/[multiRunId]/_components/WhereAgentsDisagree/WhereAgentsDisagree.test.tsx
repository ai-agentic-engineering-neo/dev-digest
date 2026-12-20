import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import type { Conflict, ConflictTake } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { column, findingRecord, multiRun } from "../../test-fixtures";
import { MultiRunResults } from "../MultiRunResults";
import { WhereAgentsDisagree } from "./WhereAgentsDisagree";

const nav = vi.hoisted(() => ({ replace: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

beforeEach(() => {
  nav.replace.mockReset();
  nav.search = "";
});

const take = (agent: string, over: Partial<ConflictTake> = {}): ConflictTake => ({
  agent_id: agent,
  agent_name: `Agent ${agent}`,
  kind: "not_flagged",
  severity: null,
  title: null,
  findings: [],
  ...over,
});
const flagged = (agent: string, over: Partial<ConflictTake> = {}) =>
  take(agent, {
    kind: "flagged",
    severity: "CRITICAL",
    title: "SQL injection",
    findings: [{ id: "f1", title: "SQL injection", severity: "CRITICAL", dismissed: false }],
    ...over,
  });
const group = (line: number, conflict: boolean, takes: ConflictTake[]): Conflict => ({
  file: "src/db.ts",
  line,
  title: `Group ${line}`,
  severity: "CRITICAL",
  conflict,
  takes,
});

const GROUPS = [
  group(10, true, [flagged("a1"), take("a2"), take("a3", { kind: "failed" })]),
  group(20, false, [flagged("a1", { severity: "WARNING" }), flagged("a2", { severity: "WARNING" }), take("a3", { kind: "deleted" })]),
  group(30, true, [flagged("a1", { findings: [{ id: "f9", title: "SQL injection", severity: "CRITICAL", dismissed: true }] }), take("a2")]),
];

describe("WhereAgentsDisagree", () => {
  it("renders a card per group with a cell per agent, labels only for 'did not flag', and the dismissed mark", () => {
    renderWithProviders(<WhereAgentsDisagree groups={GROUPS} anyRunning={false} onOpenFinding={() => {}} />);
    const cards = screen.getAllByTestId("disagree-group");
    expect(cards).toHaveLength(3);
    expect(cards[0]).toHaveTextContent("src/db.ts:10");
    const cells = within(cards[0]!);
    expect(cells.getByText("Critical")).toBeInTheDocument();
    expect(cells.getByText("did not flag")).toBeInTheDocument();
    expect(cells.getByText("failed")).toBeInTheDocument();
    expect(cells.getByText("Agent a1")).toBeInTheDocument();
    expect(within(cards[1]!).getByText("run deleted")).toBeInTheDocument();
    expect(within(cards[2]!).getByText("dismissed")).toBeInTheDocument();
  });

  it("shows exactly one cell per agent for a two-agent run", () => {
    renderWithProviders(<WhereAgentsDisagree groups={[group(10, true, [flagged("a1"), take("a2")])]} anyRunning={false} onOpenFinding={() => {}} />);
    const card = screen.getByTestId("disagree-group");
    expect(within(card).getAllByText(/^Agent a\d$/)).toHaveLength(2);
  });

  it("filters to conflicts with the switch and shows both empty texts", () => {
    const { rerender } = renderWithProviders(<WhereAgentsDisagree groups={GROUPS} anyRunning={false} onOpenFinding={() => {}} />);
    fireEvent.click(screen.getByRole("switch", { name: "Show only conflicts" }));
    expect(screen.getAllByTestId("disagree-group")).toHaveLength(2);
    rerender(<WhereAgentsDisagree groups={[GROUPS[1]!]} anyRunning={false} onOpenFinding={() => {}} />);
    expect(screen.getByText("Agents agree on every location")).toBeInTheDocument();
    rerender(<WhereAgentsDisagree groups={[]} anyRunning onOpenFinding={() => {}} />);
    expect(screen.getByText("No findings to compare")).toBeInTheDocument();
    expect(screen.getByText("Comparison updates as agents finish")).toBeInTheDocument();
  });
});

describe("WhereAgentsDisagree inside MultiRunResults", () => {
  const f1 = findingRecord("f1", "CRITICAL");
  const run = () =>
    multiRun([column({ agent_id: "a1", findings: [f1] }), column({ agent_id: "a2" })], { groups: [GROUPS[0]!] });

  it("opens the clicked finding in Tabs through the URL, with its card expanded", async () => {
    mockApi(() => run());
    const first = renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    const card = await screen.findByTestId("disagree-group");
    fireEvent.click(within(card).getByRole("button", { name: /Agent a1/ }));
    expect(nav.replace).toHaveBeenCalledWith("/repos/r1/multi-agent/m1?view=tabs&agent=a1&finding=f1");
    first.unmount();

    nav.search = "view=tabs&agent=a1&finding=f1";
    renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    expect(await screen.findByText("because")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Show only conflicts" })).toBeInTheDocument();
  });

  it("shows no block for a one-agent run", async () => {
    mockApi(() => multiRun([column({ agent_id: "a1" })], { groups: [GROUPS[0]!] }));
    renderWithProviders(<MultiRunResults repoId="r1" multiRunId="m1" />);
    await screen.findByTestId("column-a1");
    expect(screen.queryByText("Where agents disagree")).toBeNull();
  });
});
