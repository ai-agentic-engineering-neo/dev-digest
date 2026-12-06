import { describe, it, expect, afterEach } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import type { DownstreamImpact } from "@devdigest/shared";
import { renderWithProviders } from "@/test/render";
import { SymbolSection } from "./SymbolSection";

afterEach(cleanup);

const IMPACT: DownstreamImpact = {
  symbol: "rateLimit",
  callers: [{ name: "start", file: "src/server.ts", line: 9 }],
  endpoints_affected: ["GET /x"],
  crons_affected: ["nightly"],
};

describe("SymbolSection", () => {
  it("links each caller to its line at the PR head and shows endpoint and cron chips", () => {
    renderWithProviders(<SymbolSection impact={IMPACT} repoFullName="acme/api" headSha="abc123" defaultOpen />);
    expect(screen.getByText("1 caller")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "src/server.ts:9" });
    expect(link).toHaveAttribute("href", "https://github.com/acme/api/blob/abc123/src/server.ts#L9");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(screen.getByText("GET /x")).toBeVisible();
    expect(screen.getByText("nightly")).toBeVisible();
  });

  it("shows callers as plain text when the repo name is unknown", () => {
    renderWithProviders(<SymbolSection impact={IMPACT} repoFullName={null} headSha="abc123" defaultOpen />);
    expect(screen.getByText("src/server.ts:9")).toBeVisible();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
