import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen as rtlScreen, cleanup, fireEvent, within as rtlWithin } from "@testing-library/react";
import type { BriefFileRef, BriefFocusItem } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";
import { ReviewFocus } from "./ReviewFocus";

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
const within = (el: HTMLElement) => guard(rtlWithin(el));


// Translations resolve to their full key (+ params as JSON) so the test pins which key is used, not the English copy.
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  const make = (ns?: string) => {
    const t = (key: string, values?: Record<string, unknown>) =>
      `${ns ? `${ns}.` : ""}${key}${values ? ` ${JSON.stringify(values)}` : ""}`;
    return Object.assign(t, { rich: t, raw: t, has: () => true });
  };
  return { ...actual, useTranslations: make };
});

const key = (k: string) => new RegExp(`brief\\.${k.replace(/\./g, "\\.")}(?![\\w.])`);

const REPO = "acme/payments-api";
const SHA = "abcdef1234567";

const ref = (over: Partial<BriefFileRef> = {}): BriefFileRef => ({
  path: "src/auth/login.ts",
  start_line: 12,
  end_line: 20,
  location: "diff",
  sha: SHA,
  ...over,
});

const item = (over: Partial<BriefFocusItem> = {}): BriefFocusItem => ({
  ref: ref(),
  reason: "Session handling changed",
  basis: "model",
  ...over,
});

afterEach(cleanup);

function renderFocus(items: BriefFocusItem[], over: { repoFullName?: string | null; onNavigateRef?: unknown } = {}) {
  const onNavigateRef = over.onNavigateRef ?? vi.fn();
  const repoFullName = (over.repoFullName === undefined ? REPO : over.repoFullName) as string;
  return render(<ReviewFocus items={items} repoFullName={repoFullName} onNavigateRef={onNavigateRef as never} />);
}

describe("ReviewFocus", () => {
  it("AC-53 shows the heading, a count badge and an ordered list in the given order as `ref — reason`", () => {
    renderFocus([
      item({ ref: ref({ path: "src/a.ts", start_line: 1, end_line: 2 }), reason: "First reason" }),
      item({ ref: ref({ path: "src/b.ts", start_line: 5, end_line: null }), reason: "Second reason" }),
      item({ ref: ref({ path: "src/c.ts", start_line: null, end_line: null }), reason: "Third reason" }),
    ]);
    expect(screen.getByText(key("reviewFocus"))).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    const list = screen.getByRole("list");
    expect(list.tagName).toBe("OL");
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("src/a.ts:1-2");
    expect(rows[0]).toHaveTextContent("First reason");
    expect(rows[1]).toHaveTextContent("src/b.ts:5");
    expect(rows[1]).toHaveTextContent("Second reason");
    expect(rows[2]).toHaveTextContent("src/c.ts");
    expect(rows[2]).toHaveTextContent("Third reason");
  });

  it("AC-53 shows brief.basis.<basis> for finding and core_change items but no label for model items", () => {
    renderFocus([
      item({ basis: "finding", reason: "r1" }),
      item({ basis: "core_change", reason: "r2" }),
      item({ basis: "model", reason: "r3" }),
    ]);
    expect(screen.getByText(key("basis.finding"))).toBeInTheDocument();
    expect(screen.getByText(key("basis.core_change"))).toBeInTheDocument();
    expect(screen.queryByText(key("basis.model"))).not.toBeInTheDocument();
  });

  it("AC-53 a null reason shows the ref only", () => {
    renderFocus([item({ ref: ref({ path: "src/only.ts", start_line: 3, end_line: null }), reason: null })]);
    const row = within(screen.getByRole("list")).getByRole("listitem");
    expect(row).toHaveTextContent("src/only.ts:3");
    expect(row).not.toHaveTextContent("—");
  });

  it("AC-54 activating a diff ref calls onNavigateRef with ?tab=diff&file=<encoded>&line=<start>&sha=<sha>", () => {
    const onNavigateRef = vi.fn();
    renderFocus([item({ ref: ref({ path: "src/auth/login.ts", start_line: 12, end_line: 20, sha: SHA }) })], { onNavigateRef });
    fireEvent.click(screen.getByRole("button", { name: /src\/auth\/login\.ts:12-20/ }));
    expect(onNavigateRef).toHaveBeenCalledTimes(1);
    const href = String(onNavigateRef.mock.calls[0]![0]);
    expect(href).toMatch(new RegExp(`\\?tab=diff&file=src%2Fauth%2Flogin\\.ts&line=12&sha=${SHA}$`));
  });

  it("AC-54 omits line and sha from the href when start_line is null", () => {
    const onNavigateRef = vi.fn();
    renderFocus([item({ ref: ref({ path: "src/auth/login.ts", start_line: null, end_line: null, sha: SHA }) })], { onNavigateRef });
    fireEvent.click(screen.getByRole("button", { name: /src\/auth\/login\.ts/ }));
    expect(onNavigateRef).toHaveBeenCalledTimes(1);
    const href = String(onNavigateRef.mock.calls[0]![0]);
    expect(href).toMatch(/\?tab=diff&file=src%2Fauth%2Flogin\.ts$/);
    expect(href).not.toMatch(/line=|sha=/);
  });

  it("AC-57 an outside_diff ref with sha and repo is a new-tab GitHub blob link labelled brief.outsideDiff", () => {
    const onNavigateRef = vi.fn();
    const outside = ref({ path: "src/legacy/old.ts", start_line: 30, end_line: null, location: "outside_diff", sha: "1234567abcdef" });
    renderFocus([item({ ref: outside })], { onNavigateRef });
    const link = screen.getAllByRole("link").find((a) => a.getAttribute("href")?.includes("github.com"));
    expect(link).toBeDefined();
    expect(link).toHaveAttribute("href", githubBlobUrl(REPO, "1234567abcdef", "src/legacy/old.ts", 30));
    expect(link).toHaveAttribute("target", "_blank");
    expect(link!.getAttribute("rel")).toMatch(/noopener/);
    expect(link!.getAttribute("rel")).toMatch(/noreferrer/);
    expect(screen.getByText(key("outsideDiff"))).toBeInTheDocument();
    fireEvent.click(link!);
    expect(onNavigateRef).not.toHaveBeenCalled();
  });

  it.each([
    ["sha is null", { sha: null }, REPO],
    ["repoFullName is null", { sha: "1234567abcdef" }, null],
  ])("AC-57 an outside_diff ref renders as plain text with the label and no link when %s", (_name, over, repo) => {
    const outside = ref({ path: "src/legacy/old.ts", start_line: 30, end_line: null, location: "outside_diff", ...over });
    renderFocus([item({ ref: outside })], { repoFullName: repo });
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText(/src\/legacy\/old\.ts:30/)).toBeInTheDocument();
    expect(screen.getByText(key("outsideDiff"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /old\.ts/ })).not.toBeInTheDocument();
  });

  it("AC-63 renders untrusted reason and path as literal text, never as HTML or Markdown", () => {
    const { container } = renderFocus([
      item({ reason: "<img src=x onerror=alert(1)> and **bold**", ref: ref({ path: "src/<b>x</b>.ts", start_line: null, end_line: null }) }),
    ]);
    expect(screen.getByText(/<img src=x onerror=alert\(1\)> and \*\*bold\*\*/)).toBeInTheDocument();
    expect(screen.getByText(/src\/<b>x<\/b>\.ts/)).toBeInTheDocument();
    expect(container.querySelector("img, b, strong")).toBeNull();
  });

  it("AC-63 puts the full path:line in the title attribute of a long path", () => {
    const longPath = `src/${"very-long-directory-name/".repeat(8)}file.ts`;
    renderFocus([item({ ref: ref({ path: longPath, start_line: 5, end_line: 9 }) })]);
    expect(screen.getByTitle(`${longPath}:5-9`)).toBeInTheDocument();
  });

  it("AC-65 an in-diff ref navigates only through the onNavigateRef callback (a button, never an anchor or new tab), so the parent's router.push gives Back a history entry", () => {
    const onNavigateRef = vi.fn();
    renderFocus([item()], { onNavigateRef });
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    const btn = screen.getByRole("button", { name: /src\/auth\/login\.ts:12-20/ });
    expect(btn.tagName).toBe("BUTTON");
    fireEvent.click(btn);
    expect(onNavigateRef).toHaveBeenCalledTimes(1);
    expect(typeof onNavigateRef.mock.calls[0]![0]).toBe("string");
  });
});
