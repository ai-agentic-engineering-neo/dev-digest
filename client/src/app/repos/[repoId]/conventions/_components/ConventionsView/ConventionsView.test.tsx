import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { ConventionCandidate, ConventionList } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiReply } from "@/test/render";
import { ConventionsView } from "./ConventionsView";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({
    repos: [{ id: "r1", full_name: "acme/api", default_branch: "main" }],
  }),
  useRepoNotFound: () => false,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const make = (patch: Partial<ConventionCandidate> = {}): ConventionCandidate => ({
  id: "c1",
  rule: "Use named exports",
  category: "modules",
  evidence_path: "src/a.ts",
  evidence_snippet: "export const a = 1;",
  start_line: 1,
  end_line: 1,
  evidence_sha: null,
  confidence: 0.6,
  status: "pending",
  accepted: false,
  ...patch,
});
const listOf = (...items: ConventionCandidate[]): ConventionList => ({
  items,
  scan: items.length ? { sample_count: 12, scanned_at: new Date().toISOString() } : null,
});
const button = (name: string) => screen.getByRole("button", { name });
const LIST = "GET /repos/r1/conventions";
const EXTRACT = "POST /repos/r1/conventions/extract";
const PATCH = "PATCH /repos/r1/conventions/c1";
const FAILURE: ApiReply = { status: 500, body: { error: { code: "internal", message: "boom" } } };

describe("ConventionsView", () => {
  it("runs the first extraction from the empty state, locked while scanning", async () => {
    let finish: (reply: ApiReply) => void = () => {};
    const http = mockApi({
      [LIST]: () => ({ body: listOf() }),
      [EXTRACT]: () => new Promise<ApiReply>((resolve) => (finish = resolve)),
    });
    renderWithProviders(<ConventionsView repoId="r1" />);
    expect(await screen.findByText("No conventions extracted yet")).toBeInTheDocument();
    expect(screen.getByRole("heading")).toHaveTextContent("Conventions in acme/api");

    fireEvent.click(button("Run extraction"));
    expect(await screen.findByRole("button", { name: "Scanning…" })).toBeDisabled();
    finish({ body: { ...listOf(make()), dropped: 0 } });

    expect(await screen.findByText("Use named exports")).toBeInTheDocument();
    expect(screen.getByText("Detected from 12 sample files · last scan just now")).toBeInTheDocument();
    expect(http.sent("POST", "/repos/r1/conventions/extract")).toHaveLength(1);
  });

  it("accepts a convention at once and enables Create skill", async () => {
    let current = make();
    const http = mockApi({
      [LIST]: () => ({ body: listOf(current) }),
      [PATCH]: () => {
        current = make({ status: "accepted", accepted: true });
        return { body: current };
      },
    });
    renderWithProviders(<ConventionsView repoId="r1" />);
    expect(await screen.findByText("0 of 1 accepted")).toBeInTheDocument();
    expect(button("Create skill")).toBeDisabled();

    fireEvent.click(button("Accept"));

    expect(await screen.findByText("1 of 1 accepted")).toBeInTheDocument();
    await waitFor(() => expect(button("Create skill")).toBeEnabled());
    expect(http.sent("PATCH", "/repos/r1/conventions/c1")[0]?.body).toEqual({
      status: "accepted",
    });

    fireEvent.click(button("Create skill"));
    const dialog = screen.getByRole("dialog", { name: "Create skill from conventions" });
    expect(dialog).toBeInTheDocument();
  });

  /** The list loads once and then fails, so only the cache decides what is shown; PATCHes are held. */
  function mockUnsaved() {
    const replies: ((reply: ApiReply) => void)[] = [];
    let loads = 0;
    const http = mockApi({
      [LIST]: () => (loads++ === 0 ? { body: listOf(make()) } : FAILURE),
      [PATCH]: () => new Promise<ApiReply>((resolve) => replies.push(resolve)),
    });
    const reply = async (index: number, value: ApiReply) => {
      await waitFor(() => expect(replies).toHaveLength(index + 1));
      replies[index]?.(value);
    };
    return { http, reply };
  }
  const pressed = (name: string) => button(name).getAttribute("aria-pressed");

  it("rolls a failed decision back", async () => {
    const { http, reply } = mockUnsaved();
    const { client } = renderWithProviders(<ConventionsView repoId="r1" />);
    await screen.findByText("0 of 1 accepted");
    fireEvent.click(button("Accept"));
    await screen.findByText("1 of 1 accepted");
    await reply(0, FAILURE);
    await waitFor(() => expect(client.isMutating() + client.isFetching()).toBe(0));
    expect(http.sent("GET", "/repos/r1/conventions")).toHaveLength(2);
    expect(await screen.findByText("0 of 1 accepted")).toBeInTheDocument();
  });

  it("shows the saved state after two decisions in a row both fail", async () => {
    const { reply } = mockUnsaved();
    const { client } = renderWithProviders(<ConventionsView repoId="r1" />);
    await screen.findByText("0 of 1 accepted");
    fireEvent.click(button("Accept"));
    await screen.findByText("1 of 1 accepted");
    fireEvent.click(button("Reject"));
    await waitFor(() => expect(pressed("Reject")).toBe("true"));

    await reply(0, FAILURE);
    await reply(1, FAILURE);
    await waitFor(() => expect(client.isMutating() + client.isFetching()).toBe(0));
    await waitFor(() => expect(pressed("Reject")).toBe("false"));
    expect(pressed("Accept")).toBe("false");
    expect(screen.getByText("0 of 1 accepted")).toBeInTheDocument();
  });

  it("keeps a waiting decision when the one before it fails", async () => {
    const { http, reply } = mockUnsaved();
    const { client } = renderWithProviders(<ConventionsView repoId="r1" />);
    await screen.findByText("0 of 1 accepted");
    fireEvent.click(button("Accept"));
    await screen.findByText("1 of 1 accepted");
    fireEvent.click(button("Reject"));
    await waitFor(() => expect(pressed("Reject")).toBe("true"));

    await reply(0, FAILURE);
    // The second request starts only after the first one has settled.
    await waitFor(() => expect(http.sent("PATCH", "/repos/r1/conventions/c1")).toHaveLength(2));
    // Let React render the rollback before looking at the card.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(pressed("Reject")).toBe("true");

    await reply(1, { body: make({ status: "rejected" }) });
    await waitFor(() => expect(client.isMutating() + client.isFetching()).toBe(0));
    expect(pressed("Reject")).toBe("true");
    expect(pressed("Accept")).toBe("false");
  });

  it("explains a failed re-scan by its code and keeps the old list", async () => {
    mockApi({
      [LIST]: () => ({ body: listOf(make()) }),
      [EXTRACT]: () => ({
        status: 422,
        body: { error: { code: "conventions_none_verified", message: "none" } },
      }),
    });
    renderWithProviders(<ConventionsView repoId="r1" />);
    await screen.findByText("Use named exports");
    fireEvent.click(button("Re-scan"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "None of the suggested conventions could be verified",
    );
    expect(screen.getByText("Use named exports")).toBeInTheDocument();
  });

  it("remembers a failed scan after leaving the page, until a newer scan", async () => {
    let finish: (reply: ApiReply) => void = () => {};
    let scans = 0;
    mockApi({
      [LIST]: () => ({ body: listOf(make()) }),
      [EXTRACT]: () =>
        scans++ === 0
          ? { status: 422, body: { error: { code: "conventions_none_verified", message: "none" } } }
          : new Promise<ApiReply>((resolve) => (finish = resolve)),
    });
    function Page() {
      const [open, setOpen] = React.useState(true);
      return (
        <>
          <button onClick={() => setOpen(!open)}>toggle page</button>
          {open && <ConventionsView repoId="r1" />}
        </>
      );
    }
    const reopen = () => {
      fireEvent.click(button("toggle page"));
      fireEvent.click(button("toggle page"));
    };
    const { client } = renderWithProviders(<Page />);
    await screen.findByText("Use named exports");
    fireEvent.click(button("Re-scan"));
    await screen.findByRole("alert");

    reopen();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "None of the suggested conventions could be verified",
    );

    fireEvent.click(button("Re-scan"));
    await screen.findByRole("button", { name: "Scanning…" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    finish({ body: { ...listOf(make()), dropped: 0 } });
    await waitFor(() => expect(client.isMutating()).toBe(0));

    reopen();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("offers a retry when the list cannot be loaded", async () => {
    let fail = true;
    mockApi({
      [LIST]: () =>
        fail
          ? { status: 500, body: { error: { code: "internal", message: "boom" } } }
          : { body: listOf(make()) },
    });
    renderWithProviders(<ConventionsView repoId="r1" />);
    expect(await screen.findByText("Could not load conventions.")).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("Use named exports")).toBeInTheDocument();
  });
});
