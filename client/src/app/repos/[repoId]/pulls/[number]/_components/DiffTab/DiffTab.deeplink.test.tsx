import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen as rtlScreen, cleanup, waitFor, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { SmartDiff } from "@devdigest/shared";
import type { PrFile } from "@/lib/types";
import prReview from "../../../../../../../../messages/en/prReview.json";
import shell from "../../../../../../../../messages/en/shell.json";
import { ToastProvider } from "@/lib/toast";
import { mockFetch } from "@/app/skills/_components/test-utils";
import { DiffTab } from "./DiffTab";
import { parseBriefDeepLink } from "./helpers";

/** Missing elements fail as plain assertion errors (not TestingLibraryElementError), so an unimplemented behaviour reads as an assertion failure. */
function guard<T extends object>(queries: T): T {
  return new Proxy(queries, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof prop !== "string" || typeof value !== "function" || !/^(get|find)(All)?By/.test(prop)) return value;
      const fail = (e: unknown): never => {
        if (e instanceof Error && e.name === "TestingLibraryElementError") expect.fail(e.message.split("\n")[0]);
        throw e;
      };
      return (...args: unknown[]) => {
        try {
          const out = (value as (...a: unknown[]) => unknown).apply(target, args);
          return out instanceof Promise ? out.catch(fail) : out;
        } catch (e) {
          return fail(e);
        }
      };
    },
  });
}
const screen = guard(rtlScreen);


// Real English copy everywhere except the brief namespace, which resolves to its full key (+ params as JSON):
// the strings are added by a later task, so the test pins the key, not the copy.
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  return {
    ...actual,
    useTranslations: (ns?: string) => {
      const real = actual.useTranslations(ns as never) as unknown as ((k: string, v?: Record<string, unknown>) => string) & {
        rich: unknown;
      };
      const t = (k: string, v?: Record<string, unknown>) =>
        `${ns ? `${ns}.` : ""}${k}`.includes("overview.brief")
          ? `${ns ? `${ns}.` : ""}${k}${v ? ` ${JSON.stringify(v)}` : ""}`
          : real(k, v);
      return Object.assign(t, { rich: real.rich, raw: real, has: () => true });
    },
  };
});

const h = vi.hoisted(() => ({
  search: new URLSearchParams(),
  push: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, replace: h.replace }),
  useSearchParams: () => h.search,
  useParams: () => ({ repoId: "r1", number: "482" }),
  usePathname: () => "/repos/r1/pulls/482",
}));

const HEAD = "abcdef1234567";
const OTHER = "1234567abcdef0";
const PR_ID = "p1";
const PATCH = ["@@ -10,3 +10,3 @@", " keep", "-removed", "+added line", " tail"].join("\n");

const FILES: PrFile[] = [
  { path: "README.md", additions: 1, deletions: 0, patch: "@@ -1,1 +1,2 @@\n title\n+docs line" },
  { path: "src/a.test.ts", additions: 1, deletions: 1, patch: PATCH },
  { path: "src/a.ts", additions: 1, deletions: 1, patch: PATCH },
];

const sf = (path: string) => ({ path, additions: 1, deletions: 1, finding_lines: [] });
function smartDiff(headSha: string | null): SmartDiff {
  return {
    head_sha: headSha,
    groups: [
      { role: "core", files: [sf("src/a.ts")] },
      { role: "tests", files: [sf("src/a.test.ts")] },
      { role: "wiring", files: [] },
      { role: "docs", files: [sf("README.md")] },
      { role: "boilerplate", files: [] },
    ],
    split_suggestion: { too_big: false, total_lines: 6, proposed_splits: [] },
  };
}

function params(file: string | null, line: string | null, sha: string | null) {
  const p = new URLSearchParams({ tab: "diff" });
  if (file !== null) p.set("file", file);
  if (line !== null) p.set("line", line);
  if (sha !== null) p.set("sha", sha);
  return p;
}

function tree(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ prReview, shell }}>
        <ToastProvider>{ui}</ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const diffTab = <DiffTab prId={PR_ID} filesCount={3} files={FILES} runs={[]} headSha={HEAD} repoFullName="acme/x" />;

function stubApi(diffSha: string | null) {
  return mockFetch({ [`GET /pulls/${PR_ID}/smart-diff`]: smartDiff(diffSha), [`GET /pulls/${PR_ID}/comments`]: [] });
}

const marked = () => document.querySelectorAll('[aria-current="location"]');
const header = (path: string) => document.querySelector(`[data-file-path="${path}"]`);
const noBriefNotice = () => expect(screen.queryByText(/overview\.brief\.nav\.(lineStale|lineNotShown|fileNotInDiff)/)).not.toBeInTheDocument();

let scroll: ReturnType<typeof vi.fn>;

beforeEach(() => {
  h.search = new URLSearchParams();
  h.push.mockReset();
  h.replace.mockReset();
  scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll as never;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("parseBriefDeepLink", () => {
  const paths = new Set(["src/a.ts", "README.md"]);
  const parse = (p: URLSearchParams, head: string | null = HEAD, diff: string | null = HEAD) =>
    parseBriefDeepLink(p, paths, head, diff);

  it("AC-54 honours the line only when sha is valid and equals both the PR head and the loaded diff revision", () => {
    expect(parse(params("src/a.ts", "11", HEAD))).toEqual({ file: "src/a.ts", line: 11, lineHonoured: true, notice: null });
  });

  it("AC-54 accepts the 1 and 1,000,000 line boundaries", () => {
    expect(parse(params("src/a.ts", "1", HEAD)).lineHonoured).toBe(true);
    expect(parse(params("src/a.ts", "1000000", HEAD)).line).toBe(1_000_000);
  });

  it.each([
    ["the loaded diff is another revision", HEAD, OTHER, HEAD],
    ["the loaded diff revision is unknown (null)", HEAD, null, HEAD],
    ["sha differs from the PR head (EC-48)", HEAD, HEAD, OTHER],
    ["sha is absent", HEAD, HEAD, null],
    ["sha is too short", HEAD, HEAD, "abc12"],
    ["sha is uppercase", "ABCDEF1234567", "ABCDEF1234567", "ABCDEF1234567"],
    ["sha is not hex", HEAD, HEAD, "zzzzzzzzzz"],
  ])("AC-54 treats the link as file-level with lineStale when %s", (_name, head, diff, sha) => {
    const r = parseBriefDeepLink(params("src/a.ts", "11", sha), paths, head, diff);
    expect(r.file).toBe("src/a.ts");
    expect(r.lineHonoured).toBe(false);
    expect(r.notice).toBe("lineStale");
  });

  it("AC-56 reports fileNotInDiff for a file outside the PR (also a path traversal) and honours no line", () => {
    for (const file of ["docs/missing.md", "../../x"]) {
      const r = parse(params(file, "11", HEAD));
      expect(r.notice).toBe("fileNotInDiff");
      expect(r.lineHonoured).toBe(false);
    }
  });

  it.each(["-5", "abc", "0", "1.5", "1000001", ""])("AC-56 ignores line=%s but keeps the file", (line) => {
    const r = parse(params("src/a.ts", line, HEAD));
    expect(r.file).toBe("src/a.ts");
    expect(r.line).toBeNull();
    expect(r.lineHonoured).toBe(false);
    expect(r.notice).not.toBe("fileNotInDiff");
  });

  it("AC-54 returns nothing to do when there is no file param", () => {
    expect(parse(new URLSearchParams({ tab: "diff" }))).toEqual({ file: null, line: null, lineHonoured: false, notice: null });
  });
});

describe("DiffTab brief deep link", () => {
  it("AC-54 a valid file+line+sha equal to the PR head and the loaded diff marks the line row, focuses the file header and scrolls", async () => {
    stubApi(HEAD);
    h.search = params("src/a.ts", "11", HEAD);
    render(tree(diffTab));

    await waitFor(() => expect(header("src/a.ts")?.parentElement?.querySelector('[data-new-line="11"]')?.getAttribute("aria-current")).toBe("location"));
    expect(marked()).toHaveLength(1);
    await waitFor(() => expect(document.activeElement).toBe(header("src/a.ts")));
    expect(scroll).toHaveBeenCalled();
    noBriefNotice();
  });

  it("AC-54 in Smart order the closed Docs group and the file open, and the line is marked", async () => {
    stubApi(HEAD);
    const view = render(tree(diffTab));
    const smart = screen.getByRole("button", { name: "Smart order" });
    await waitFor(() => expect(smart).toBeEnabled());
    fireEvent.click(smart);
    await screen.findByRole("region", { name: "Docs" });
    expect(screen.queryByText("README.md")).not.toBeInTheDocument();

    h.search = params("README.md", "2", HEAD);
    view.rerender(tree(diffTab));

    await waitFor(() => expect(header("README.md")).not.toBeNull());
    await waitFor(() => expect(document.querySelector('[data-new-line="2"]')?.getAttribute("aria-current")).toBe("location"));
    await waitFor(() => expect(document.activeElement).toBe(header("README.md")));
  });

  it.each([
    ["the loaded diff is a different revision than the PR head", OTHER, HEAD],
    ["the loaded diff revision is unproven (null)", null, HEAD],
    ["sha is malformed", HEAD, "not-a-sha"],
    ["sha is absent", HEAD, null],
    ["sha is another revision (EC-48)", HEAD, OTHER],
  ])("AC-54 file-level only with brief.nav.lineStale and no marked row when %s (R12)", async (_name, diffSha, sha) => {
    stubApi(diffSha);
    h.search = params("src/a.ts", "11", sha);
    render(tree(diffTab));

    expect(await screen.findByText(/overview\.brief\.nav\.lineStale/)).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(header("src/a.ts")));
    expect(marked()).toHaveLength(0);
  });

  it("AC-55 an honoured line that is not rendered scrolls to the file header and shows brief.nav.lineNotShown with the line number", async () => {
    stubApi(HEAD);
    h.search = params("src/a.ts", "500", HEAD);
    render(tree(diffTab));

    const notice = await screen.findByText(/overview\.brief\.nav\.lineNotShown/);
    expect(notice).toHaveTextContent("500");
    await waitFor(() => expect(document.activeElement).toBe(header("src/a.ts")));
    expect(marked()).toHaveLength(0);
    expect(scroll).toHaveBeenCalled();
  });

  it.each(["docs/missing.md", "../../x"])("AC-56 an unknown file (%s) shows brief.nav.fileNotInDiff and does not scroll", async (file) => {
    stubApi(HEAD);
    h.search = params(file, "11", HEAD);
    render(tree(diffTab));

    expect(await screen.findByText(/overview\.brief\.nav\.fileNotInDiff/)).toBeInTheDocument();
    expect(scroll).not.toHaveBeenCalled();
    expect(marked()).toHaveLength(0);
  });

  it.each(["-5", "abc"])("AC-56 line=%s is ignored: the file header gets focus, no row is marked and the file is not reported missing", async (line) => {
    stubApi(HEAD);
    h.search = params("src/a.ts", line, HEAD);
    render(tree(diffTab));

    await waitFor(() => expect(document.activeElement).toBe(header("src/a.ts")));
    expect(marked()).toHaveLength(0);
    expect(screen.queryByText(/overview\.brief\.nav\.fileNotInDiff/)).not.toBeInTheDocument();
  });

  it("AC-66 shows brief.nav.back when the file param is present and Back returns to the Overview tab", async () => {
    stubApi(HEAD);
    h.search = params("src/a.ts", "11", HEAD);
    render(tree(diffTab));

    fireEvent.click(await screen.findByRole("button", { name: /overview\.brief\.nav\.back/ }));
    expect(h.push).toHaveBeenCalledTimes(1);
    expect(String(h.push.mock.calls[0]![0])).toMatch(/tab=overview/);
  });

  it("AC-66 shows no back button until Files changed is opened from a brief ref (file param present)", async () => {
    stubApi(HEAD);
    const view = render(tree(diffTab));
    await screen.findByText("src/a.ts");
    expect(screen.queryByRole("button", { name: /overview\.brief\.nav\.back/ })).not.toBeInTheDocument();

    h.search = params("src/a.ts", "11", HEAD);
    view.rerender(tree(diffTab));
    expect(await screen.findByRole("button", { name: /overview\.brief\.nav\.back/ })).toBeInTheDocument();
  });
});
