import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import type { ContextDocument, ContextListing, Repo } from "@devdigest/shared";
import { ApiErrorReply, mockApi, renderWithProviders } from "@/test/render";
import { RepoProvider, useActiveRepo } from "@/lib/repo-context";
import { ContextDocsPanel } from "./ContextDocsPanel";

vi.mock("next/navigation", () => ({ usePathname: () => "/agents/ag1" }));

const repo = (id: string) => ({ id, full_name: `o/${id}` }) as Repo;
const doc = (
  path: string,
  tokens: number,
  type: ContextDocument["type"] = "doc",
): ContextDocument => ({
  path,
  type,
  title: path,
  size_bytes: tokens * 4,
  tokens,
  used_by: [],
  used_by_count: 0,
});
const SEC = "specs/security-baseline.md";
const PERF = "docs/perf-guide.md";
const INS = "INSIGHTS.md";
const LISTING: ContextListing = {
  documents: [doc(SEC, 300, "spec"), doc(PERF, 100), doc(INS, 20, "insight")],
  truncated: false,
  reason: null,
  globs: ["**/docs/**/*.md"],
};

interface Scenario {
  repos?: Repo[];
  listing?: ContextListing | ApiErrorReply;
  attached?: string[];
  inherited?: { path: string; skill_id: string; skill_name: string }[];
  put?: unknown;
  files?: Record<string, string>;
}

function setup(sc: Scenario = {}) {
  const attached = { value: sc.attached ?? [PERF] };
  const calls = mockApi((method, path, body) => {
    if (path === "/repos") return sc.repos ?? [repo("r1"), repo("r2")];
    if (path.endsWith("/context/file"))
      return { path: "x", content: sc.files?.x ?? "" };
    if (/^\/repos\/[^/]+\/context$/.test(path)) return sc.listing ?? LISTING;
    if (method === "PUT") {
      if (sc.put) return sc.put;
      attached.value = (body as { paths: string[] }).paths;
      return {
        repo_id: "r1",
        paths: attached.value,
        inherited: sc.inherited ?? [],
      };
    }
    return {
      repo_id: "r1",
      paths: attached.value,
      inherited: sc.inherited ?? [],
    };
  });
  return calls;
}

const urls = () => vi.mocked(fetch).mock.calls.map((c) => String(c[0]));
const puts = (calls: ReturnType<typeof setup>) =>
  calls.filter((c) => c.method === "PUT");
const agent = <ContextDocsPanel owner={{ kind: "agent", id: "ag1" }} />;
const renderPanel = (ui = agent) =>
  renderWithProviders(<RepoProvider>{ui}</RepoProvider>);

beforeEach(() => localStorage.clear());

describe("ContextDocsPanel — list", () => {
  it("names the repo, counts attached, and gives each control an accessible name with the path", async () => {
    setup();
    renderPanel();
    expect(
      await screen.findByText("Project context from o/r1"),
    ).toBeInTheDocument();
    expect(screen.getByText("1 of 3 attached")).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: /security-baseline\.md/ }),
    ).toHaveAttribute("aria-checked", "false");
    expect(
      screen.getByRole("checkbox", { name: /perf-guide\.md/ }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("button", { name: `Preview ${SEC}` }),
    ).toBeInTheDocument();
    expect(screen.getByText("300 tokens")).toBeInTheDocument();
    expect(screen.getByText("spec")).toBeInTheDocument();
    expect(screen.getByTitle(SEC)).toBeInTheDocument();
    expect(
      screen.getByText(/untrusted ## Project context block/),
    ).toBeInTheDocument();
  });

  it("long path title: the full path is in the title attribute of the path label", async () => {
    const LONG = `docs/${"very-long-directory-name/".repeat(6)}deep-guide.md`;
    setup({
      listing: { ...LISTING, documents: [doc(LONG, 50), doc(PERF, 100)] },
    });
    renderPanel();
    await screen.findByText("Project context from o/r1");
    const label = screen.getByTitle(LONG);
    expect(label).toHaveAttribute("title", LONG);
    expect(within(label).getByText("deep-guide.md")).toBeInTheDocument();
  });

  it("filters rows by path or title, ignoring case", async () => {
    setup();
    renderPanel();
    await screen.findByText("Project context from o/r1");
    fireEvent.change(
      screen.getByLabelText("Filter documents by path or title"),
      { target: { value: "PERF" } },
    );
    expect(
      screen.getByRole("checkbox", { name: /perf-guide\.md/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("checkbox", { name: /security-baseline\.md/ }),
    ).not.toBeInTheDocument();
  });

  it("warns when the total is over the 8,000-token run budget, and not under it", async () => {
    const BIG = "docs/big.md";
    setup({
      attached: [BIG, PERF],
      listing: { ...LISTING, documents: [...LISTING.documents, doc(BIG, 8000)] },
    });
    renderPanel();
    expect(
      await screen.findByText("Total: 8100 estimated tokens"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^Over the 8,000 token budget/),
    ).toHaveAttribute("role", "status");
  });

  it("shows no budget warning under the budget", async () => {
    setup();
    renderPanel();
    await screen.findByText("Total: 100 estimated tokens");
    expect(screen.queryByText(/token budget/)).not.toBeInTheDocument();
  });

  it("totals the effective documents once, inherited included", async () => {
    setup({
      attached: [PERF],
      inherited: [
        { path: PERF, skill_id: "s1", skill_name: "rubric" },
        { path: SEC, skill_id: "s1", skill_name: "rubric" },
      ],
    });
    renderPanel();
    expect(
      await screen.findByText("Total: 400 estimated tokens"),
    ).toBeInTheDocument();
    const rows = screen.getAllByText("inherited from rubric");
    expect(rows).toHaveLength(2);
    expect(
      screen
        .getAllByRole("checkbox")
        .filter((c) => (c as HTMLInputElement).disabled),
    ).toHaveLength(2);
  });

  it("shows an attached path the listing lost as missing, with Detach", async () => {
    const calls = setup({ attached: ["gone.md"] });
    renderPanel();
    expect(
      await screen.findByText("missing from the repository"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Detach gone.md" }));
    await waitFor(() => expect(puts(calls)[0]?.body).toEqual({ paths: [] }));
  });

  it("previews a document as Markdown without rendering raw HTML", async () => {
    mockApi((_m, path) => {
      if (path === "/repos") return [repo("r1")];
      if (path.endsWith("/context/file"))
        return {
          path: SEC,
          content: "# Baseline\n\n<img src=x onerror=alert(1)>",
        };
      if (path.endsWith("/context")) return LISTING;
      return { repo_id: "r1", paths: [], inherited: [] };
    });
    renderPanel();
    fireEvent.click(
      await screen.findByRole("button", { name: `Preview ${SEC}` }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      await within(dialog).findByRole("heading", { name: "Baseline" }),
    ).toBeInTheDocument();
    expect(dialog.querySelector("img")).toBeNull();
    expect(
      urls().some((u) =>
        u.includes(`/context/file?path=${encodeURIComponent(SEC)}`),
      ),
    ).toBe(true);
  });
});

describe("ContextDocsPanel — saving", () => {
  it("saves the ordered list for the active repo when a checkbox is toggled", async () => {
    const calls = setup();
    renderPanel();
    fireEvent.click(
      await screen.findByRole("checkbox", { name: /security-baseline\.md/ }),
    );
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0]!.path).toBe("/agents/ag1/context");
    expect(puts(calls)[0]!.body).toEqual({ paths: [PERF, SEC] });
    expect(
      urls().some((u) => u.includes("/agents/ag1/context?repoId=r1")),
    ).toBe(true);
  });

  it("Move down swaps the saved order", async () => {
    const calls = setup({ attached: [PERF, SEC] });
    renderPanel();
    fireEvent.click(
      await screen.findByRole("button", { name: `Move down ${PERF}` }),
    );
    await waitFor(() =>
      expect(puts(calls)[0]?.body).toEqual({ paths: [SEC, PERF] }),
    );
  });

  it("reverts the checkbox and shows the error when the save fails", async () => {
    setup({ put: new ApiErrorReply(500, { error: "boom" }) });
    renderPanel();
    const box = await screen.findByRole("checkbox", {
      name: /security-baseline\.md/,
    });
    fireEvent.click(box);
    expect(
      await screen.findByText(/Couldn’t save the attached documents/),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole("checkbox", { name: /security-baseline\.md/ }),
      ).toHaveAttribute("aria-checked", "false"),
    );
  });

  it("keeps one request in flight and sends the last click's list", async () => {
    const calls = setup();
    renderPanel();
    fireEvent.click(
      await screen.findByRole("checkbox", { name: /security-baseline\.md/ }),
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /INSIGHTS\.md/ }));
    await waitFor(() => expect(puts(calls)).toHaveLength(2));
    expect(puts(calls)[0]!.body).toEqual({ paths: [PERF, SEC] });
    expect(puts(calls)[1]!.body).toEqual({ paths: [PERF, SEC, INS] });
  });
});

describe("ContextDocsPanel — states", () => {
  it("shows loading while repos load, without the no-repository text", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
    renderPanel();
    expect(screen.queryByText("No repository yet")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Project context from o/r1"),
    ).not.toBeInTheDocument();
  });

  it("links to import when there is no repository", async () => {
    setup({ repos: [] });
    renderPanel();
    expect(await screen.findByText("No repository yet")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Import a repository" }),
    ).toHaveAttribute("href", "/onboarding");
  });

  it("shows a load error and Retry refetches", async () => {
    setup({ listing: new ApiErrorReply(500, { error: "down" }) });
    renderPanel();
    await screen.findByText("Couldn’t load project documents");
    const before = urls().filter((u) => u.endsWith("/repos/r1/context")).length;
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() =>
      expect(
        urls().filter((u) => u.endsWith("/repos/r1/context")).length,
      ).toBeGreaterThan(before),
    );
  });

  it("names the missing clone", async () => {
    setup({ listing: { ...LISTING, documents: [], reason: "no_clone" } });
    renderPanel();
    expect(
      await screen.findByText("Repository not cloned"),
    ).toBeInTheDocument();
  });

  it("names the searched roots when there are no documents", async () => {
    setup({ listing: { ...LISTING, documents: [] }, attached: [] });
    renderPanel();
    expect(
      await screen.findByText("Nothing matched under **/docs/**/*.md."),
    ).toBeInTheDocument();
  });

  it("notes a truncated listing", async () => {
    setup({ listing: { ...LISTING, truncated: true } });
    renderPanel();
    expect(
      await screen.findByText("Showing only the first 1,000 documents."),
    ).toBeInTheDocument();
  });

  it("requests the new repository's documents after a switch", async () => {
    setup();
    function Switch() {
      const { setRepoId } = useActiveRepo();
      return <button onClick={() => setRepoId("r2")}>switch</button>;
    }
    renderPanel(
      <>
        <Switch />
        {agent}
      </>,
    );
    await screen.findByText("Project context from o/r1");
    fireEvent.click(screen.getByText("switch"));
    expect(
      await screen.findByText("Project context from o/r2"),
    ).toBeInTheDocument();
    expect(
      urls().some((u) => u.includes("/agents/ag1/context?repoId=r2")),
    ).toBe(true);
  });
});

describe("ContextDocsPanel — skill owner", () => {
  it("heads the list with the count, notes inheritance and shows how it serializes", async () => {
    setup({ attached: [SEC, PERF] });
    renderPanel(<ContextDocsPanel owner={{ kind: "skill", id: "sk1" }} />);
    expect(
      await screen.findByText("Project context to use — 2 attached"),
    ).toBeInTheDocument();
    expect(screen.getByText(/inherits these documents/)).toBeInTheDocument();
    expect(screen.getByText("Serializes as")).toBeInTheDocument();
    const pre = document.querySelector("pre")!;
    expect(pre.textContent).toBe(`## Project context\n- ${SEC}\n- ${PERF}`);
    expect(
      urls().some((u) => u.includes("/skills/sk1/context?repoId=r1")),
    ).toBe(true);
  });
});
