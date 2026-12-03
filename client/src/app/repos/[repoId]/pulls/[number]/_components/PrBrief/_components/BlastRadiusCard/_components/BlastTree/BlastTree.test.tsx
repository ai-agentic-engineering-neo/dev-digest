import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup, within, fireEvent } from "@testing-library/react";
// @testing-library/user-event is not installed in client/: a click is all these flows need.
const userEvent = { setup: () => ({ click: async (el: Element) => void fireEvent.click(el) }) };
import { renderWithProviders, blastFixture, caller } from "@/test/blast-harness";
import { BlastTree } from "./BlastTree";

afterEach(cleanup);

const linkFor = (file: string, line: number) => `https://gh.test/${file}#L${line}`;

function renderTree(over = {}) {
  const data = blastFixture({
    downstream: [
      {
        symbol: "charge",
        rank: 0.9,
        callers: [caller("checkout", "src/checkout.ts", 10), caller("route", "src/routes.ts", 33, 2, "checkout")],
        endpoints_affected: ["POST /pay"],
        crons_affected: ["0 3 * * *"],
      },
      { symbol: "refund", rank: 0.1, callers: [caller("undo", "src/undo.ts", 5, 1, "refund")], endpoints_affected: [], crons_affected: [] },
    ],
    ...over,
  });
  return renderWithProviders(
    <BlastTree
      downstream={data.downstream}
      changedSymbols={[...data.changed_symbols, { name: "orphan", file: "src/pay.ts", kind: "function" }]}
      maxCallers={data.max_callers_per_symbol}
      linkFor={linkFor}
    />,
  );
}

describe("BlastTree", () => {
  it("opens only the first symbol, toggles others, nests the indirect caller with 'via', separates endpoints and crons", async () => {
    const user = userEvent.setup();
    renderTree();
    const charge = screen.getByRole("button", { name: /charge\(\)/ });
    const refund = screen.getByRole("button", { name: /refund\(\)/ });
    expect(charge).toHaveAttribute("aria-expanded", "true");
    expect(refund).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("src/undo.ts:5")).not.toBeInTheDocument();

    expect(charge).toHaveTextContent("2 callers · 1 indirect");
    const direct = screen.getByRole("link", { name: "src/checkout.ts:10" });
    expect(direct).toHaveAttribute("href", "https://gh.test/src/checkout.ts#L10");
    const indirectItem = screen.getByRole("link", { name: "src/routes.ts:33" }).closest("li")!;
    expect(indirectItem).toHaveTextContent("via checkout");
    expect(within(screen.getByLabelText("Endpoints")).getByText("POST /pay")).toBeInTheDocument();
    expect(within(screen.getByLabelText("Cron jobs")).getByText("0 3 * * *")).toBeInTheDocument();
    expect(screen.getByLabelText("Endpoints")).not.toBe(screen.getByLabelText("Cron jobs"));

    await user.click(refund);
    expect(refund).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "src/undo.ts:5" })).toBeInTheDocument();
    await user.click(charge);
    expect(screen.queryByRole("link", { name: "src/checkout.ts:10" })).not.toBeInTheDocument();

    expect(screen.getByText("1 more changed symbol(s) without callers")).toBeInTheDocument();
  });

  it("tells the reader when a symbol hit the server's caller cap", () => {
    renderTree({ max_callers_per_symbol: 2 });
    expect(screen.getByText("Showing the top 2 callers by rank.")).toBeInTheDocument();
  });
});
