import { describe, it, expect, afterEach } from "vitest";
import { cleanup, screen, fireEvent, waitFor } from "@testing-library/react";
import type { BlastRadius } from "@devdigest/shared";
import { renderWithProviders, mockApi, ApiErrorReply } from "@/test/render";
import { BlastRadiusCard } from "./BlastRadiusCard";

afterEach(cleanup);

const BLAST: BlastRadius = {
  changed_symbols: [{ name: "rateLimit", file: "src/rl.ts", kind: "function" }],
  downstream: [
    {
      symbol: "rateLimit",
      callers: [{ name: "start", file: "src/server.ts", line: 9 }],
      endpoints_affected: ["GET /x"],
      crons_affected: ["nightly"],
    },
  ],
  summary: "1 symbols · 1 callers · 1 endpoints · 1 crons",
};

function renderCard() {
  return renderWithProviders(<BlastRadiusCard prId="pr1" repoId="r1" repoFullName="acme/api" headSha="abc123" />);
}

describe("BlastRadiusCard", () => {
  it("shows stats, the symbol section with a safe GitHub link, and endpoint and cron chips", async () => {
    mockApi(() => BLAST);
    renderCard();
    expect(await screen.findByText("rateLimit")).toBeInTheDocument();
    expect(screen.getByText("1 caller")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "src/server.ts:9" });
    expect(link).toHaveAttribute("href", "https://github.com/acme/api/blob/abc123/src/server.ts#L9");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(screen.getByText("GET /x")).toBeInTheDocument();
    expect(screen.getByText("nightly")).toBeInTheDocument();
    expect(screen.queryByText(/incomplete/)).not.toBeInTheDocument();
  });

  it("says there is no downstream when no symbol has callers", async () => {
    mockApi(() => ({ ...BLAST, downstream: [] }));
    renderCard();
    expect(await screen.findByText(/no downstream callers found/)).toBeInTheDocument();
  });

  it("shows the degraded reason in a status banner", async () => {
    mockApi(() => ({ changed_symbols: [], downstream: [], summary: "s", degraded: true, reason: "no_data" }));
    renderCard();
    expect(await screen.findByText(/Blast radius is incomplete/)).toHaveAttribute("role", "status");
    expect(screen.getByText(/not indexed yet/)).toBeInTheDocument();
  });

  it("shows the capped note from caller_limit", async () => {
    mockApi(() => ({ ...BLAST, caller_limit: 20 }));
    renderCard();
    expect(await screen.findByText("Showing the first 20 callers")).toBeInTheDocument();
  });

  it("offers Retry after an error and asks again", async () => {
    let n = 0;
    const calls = mockApi(() => (n++ === 0 ? new ApiErrorReply(500, { error: { code: "x", message: "boom" } }) : BLAST));
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: /retry/i }));
    expect(await screen.findByText("rateLimit")).toBeInTheDocument();
    expect(calls.filter((c) => c.path.endsWith("/blast"))).toHaveLength(2);
  });

  it("opens only the first section and switches to the graph", async () => {
    const caller = { name: "start", file: "src/server.ts", line: 9 };
    const first = { symbol: "rateLimit", callers: [caller], endpoints_affected: [], crons_affected: [] };
    const quiet = { symbol: "unused", callers: [], endpoints_affected: [], crons_affected: [] };
    const second = { ...first, symbol: "other", callers: [{ name: "boot", file: "src/other.ts", line: 3 }] };
    const two: BlastRadius = { ...BLAST, downstream: [first, second, quiet] };
    mockApi(() => two);
    renderCard();
    expect(await screen.findByRole("link", { name: "src/server.ts:9" })).toBeVisible();
    expect(screen.getByRole("link", { name: "src/other.ts:3", hidden: true })).not.toBeVisible();
    expect(screen.queryByText("unused")).not.toBeInTheDocument();
    expect(screen.getByText("1 more changed symbol has no downstream callers.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "graph" }));
    expect(screen.getByRole("img", { name: /blast radius graph/i })).toBeInTheDocument();
  });

  it("resyncs a degraded map and loads it again", async () => {
    const degraded = { changed_symbols: [], downstream: [], summary: "s", degraded: true, reason: "no_data" };
    const calls = mockApi((_m, path) => (path.endsWith("/resync") ? { status: "queued" } : degraded));
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "Resync" }));
    expect(await screen.findByText(/Resync started/)).toBeInTheDocument();
    await waitFor(() => expect(calls.filter((c) => c.path.endsWith("/blast"))).toHaveLength(2));
    expect(calls.some((c) => c.method === "POST" && c.path === "/repos/r1/resync")).toBe(true);
  });
});
