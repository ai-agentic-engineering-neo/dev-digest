import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ConventionCandidate, ConventionList, ExtractConventionsResult } from "@devdigest/shared";
import conventions from "../../../../../../../messages/en/conventions.json";
import skills from "../../../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";
import { mockFetch } from "@/test/fetch-mock";

// The shell needs the router, repo context and theme; the view is what is under test.
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("next/navigation", () => ({ useParams: () => ({ repoId: "r1" }) }));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ activeRepo: { id: "r1", full_name: "acme/payments-api" } }),
  useRepoNotFound: () => false,
}));

import { ConventionsView } from "./ConventionsView";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const candidate = (over: Partial<ConventionCandidate>): ConventionCandidate => ({
  id: "c1",
  rule: "Route handlers throw AppError.",
  evidence_path: "src/errors.ts",
  evidence_snippet: "throw new AppError('not_found', 404);",
  confidence: 0.9,
  accepted: false,
  status: "pending",
  category: "error-handling",
  evidence_start_line: 3,
  evidence_end_line: 3,
  evidence_url: null,
  created_at: "2026-11-29T10:00:00.000Z",
  ...over,
});

const LIST: ConventionList = {
  items: [candidate({}), candidate({ id: "c2", rule: "Use named exports.", category: "structure" })],
  scanned_at: new Date(Date.now() - 5 * 60_000).toISOString(),
};

function renderView() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ conventions, skills }}>
        <ToastProvider>
          <ConventionsView />
        </ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const createSkillButton = () => screen.getByRole("button", { name: "Create skill" });

describe("ConventionsView", () => {
  it("shows the empty state before the first scan and runs an extraction from it", async () => {
    const result: ExtractConventionsResult = {
      ...LIST,
      stats: { sampled_files: 12, proposed: 4, dropped_no_evidence: 2, skipped_duplicates: 0 },
    };
    const api = mockFetch({
      "GET /repos/r1/conventions": () => ({ body: { items: [], scanned_at: null } }),
      "POST /repos/r1/conventions/extract": () => ({ body: result }),
    });
    renderView();
    expect(await screen.findByText("No conventions extracted yet")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Conventions in acme/payments-api");

    fireEvent.click(screen.getByRole("button", { name: "Run extraction" }));
    expect(await screen.findAllByTestId("convention-card")).toHaveLength(2);
    expect(api.writes()).toEqual([{ method: "POST", path: "/repos/r1/conventions/extract", body: undefined }]);
    expect(screen.queryByText("No conventions extracted yet")).not.toBeInTheDocument();
  });

  it("lists candidates with the scan summary; Create skill is disabled with 0 accepted", async () => {
    mockFetch({ "GET /repos/r1/conventions": () => ({ body: LIST }) });
    renderView();
    expect(await screen.findAllByTestId("convention-card")).toHaveLength(2);
    expect(screen.getByText(/2 candidates · last scan 5 minutes ago/)).toBeInTheDocument();
    expect(screen.getByTestId("conventions-accepted-count")).toHaveTextContent("0 of 2 accepted");
    expect(createSkillButton()).toBeDisabled();
  });

  it("enables Create skill once a candidate is accepted (optimistically) and sends the PATCH", async () => {
    const api = mockFetch({
      "GET /repos/r1/conventions": () => ({ body: LIST }),
      "PATCH /conventions/c2": () => ({ body: candidate({ id: "c2", rule: "Use named exports.", status: "accepted", accepted: true }) }),
    });
    renderView();
    const cards = await screen.findAllByTestId("convention-card");
    fireEvent.click(within(cards[1]!).getByRole("button", { name: "Accept" }));

    await waitFor(() => expect(screen.getByTestId("conventions-accepted-count")).toHaveTextContent("1 of 2 accepted"));
    expect(createSkillButton()).toBeEnabled();
    expect(api.writes()).toEqual([{ method: "PATCH", path: "/conventions/c2", body: { status: "accepted" } }]);
  });

  it("rolls back the optimistic status when the PATCH fails", async () => {
    mockFetch({
      "GET /repos/r1/conventions": () => ({ body: LIST }),
      "PATCH /conventions/c1": () => ({ status: 500, body: { error: { code: "internal", message: "db down" } } }),
    });
    renderView();
    const cards = await screen.findAllByTestId("convention-card");
    fireEvent.click(within(cards[0]!).getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(screen.getAllByTestId("convention-card")[0]).toHaveAttribute("data-status", "pending"));
    expect(screen.getByTestId("conventions-accepted-count")).toHaveTextContent("0 of 2 accepted");
  });

  it("shows the server message inline when a re-scan fails and keeps the list", async () => {
    mockFetch({
      "GET /repos/r1/conventions": () => ({ body: LIST }),
      "POST /repos/r1/conventions/extract": () => ({
        status: 422,
        body: { error: { code: "repo_not_indexed", message: "Index the repository first" } },
      }),
    });
    renderView();
    await screen.findAllByTestId("convention-card");
    fireEvent.click(screen.getByRole("button", { name: "Re-scan" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Extraction failed");
    expect(alert).toHaveTextContent("Index the repository first");
    expect(screen.getAllByTestId("convention-card")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Re-scan" })).toBeEnabled();
  });

  it("shows Scanning… and keeps the list visible while a re-scan runs", async () => {
    let finish: () => void = () => {};
    mockFetch({
      "GET /repos/r1/conventions": () => ({ body: LIST }),
      "POST /repos/r1/conventions/extract": () =>
        new Promise((resolve) => {
          finish = () => resolve({ body: { ...LIST, stats: { sampled_files: 1, proposed: 0, dropped_no_evidence: 0, skipped_duplicates: 0 } } });
        }),
    });
    renderView();
    await screen.findAllByTestId("convention-card");
    fireEvent.click(screen.getByRole("button", { name: "Re-scan" }));

    const running = await screen.findByRole("button", { name: "Scanning…" });
    expect(running).toBeDisabled();
    expect(screen.getAllByTestId("convention-card")).toHaveLength(2);
    finish();
    expect(await screen.findByRole("button", { name: "Re-scan" })).toBeEnabled();
  });

  it("shows a load error with the server message", async () => {
    mockFetch({
      "GET /repos/r1/conventions": () => ({ status: 404, body: { error: { code: "not_found", message: "Repo not found" } } }),
    });
    renderView();
    expect(await screen.findByText("Repo not found")).toBeInTheDocument();
  });
});
