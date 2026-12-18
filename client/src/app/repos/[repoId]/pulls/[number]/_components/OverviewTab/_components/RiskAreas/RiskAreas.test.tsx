import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen as rtlScreen, cleanup, fireEvent, within as rtlWithin } from "@testing-library/react";
import type { BriefFileRef, BriefRisk } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";
import { RiskAreas } from "./RiskAreas";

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

/** Matches the key `brief.<key>` as a whole (not a prefix of a longer key). */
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

const risk = (over: Partial<BriefRisk> = {}): BriefRisk => ({
  title: "Session fixation",
  severity: "high",
  kind: "auth",
  basis: "finding",
  explanation: "The session id is reused after login.",
  refs: [ref()],
  evidence: ["finding:f1"],
  ...over,
});

afterEach(cleanup);

function renderRisks(risks: BriefRisk[], over: { repoFullName?: string | null; onNavigateRef?: (h: never) => void } = {}) {
  const onNavigateRef = over.onNavigateRef ?? vi.fn();
  // `null` is a documented input (repo not loaded yet); the prop type is stricter than the plan's contract.
  const repoFullName = (over.repoFullName === undefined ? REPO : over.repoFullName) as string;
  return render(<RiskAreas risks={risks} repoFullName={repoFullName} onNavigateRef={onNavigateRef as never} />);
}

describe("RiskAreas", () => {
  it("AC-52 shows title, severity text, basis label and the first ref in each documented format", () => {
    renderRisks([
      risk({ title: "Range risk", severity: "high", basis: "finding", refs: [ref({ start_line: 12, end_line: 20 })] }),
      risk({ title: "Line risk", severity: "medium", basis: "inferred", refs: [ref({ path: "src/b.ts", start_line: 7, end_line: null })] }),
      risk({ title: "File risk", severity: "low", basis: "signal", refs: [ref({ path: "src/c.ts", start_line: null, end_line: null })] }),
    ]);
    expect(screen.getByText("Range risk")).toBeInTheDocument();
    expect(screen.getByText("Line risk")).toBeInTheDocument();
    expect(screen.getByText("File risk")).toBeInTheDocument();
    // severity as text, not colour alone
    for (const sev of ["high", "medium", "low"]) expect(screen.getByText(key(`severity.${sev}`))).toBeInTheDocument();
    // basis as text, one per basis
    for (const basis of ["finding", "inferred", "signal"]) expect(screen.getByText(key(`riskBasis.${basis}`))).toBeInTheDocument();
    // first ref: path:start-end / path:line / path
    expect(screen.getByText("src/auth/login.ts:12-20")).toBeInTheDocument();
    expect(screen.getByText("src/b.ts:7")).toBeInTheDocument();
    expect(screen.getByText("src/c.ts")).toBeInTheDocument();
  });

  it("AC-52 the expand button toggles aria-expanded and reveals the explanation and every ref", () => {
    renderRisks([
      risk({
        explanation: "The session id is reused after login.",
        refs: [ref(), ref({ path: "src/auth/session.ts", start_line: 3, end_line: 4 })],
      }),
    ]);
    expect(screen.queryByText("The session id is reused after login.")).not.toBeInTheDocument();
    expect(screen.queryByText("src/auth/session.ts:3-4")).not.toBeInTheDocument();

    const toggle = screen.getByRole("button", { expanded: false });
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { expanded: true })).toBeInTheDocument();
    expect(screen.getByText("The session id is reused after login.")).toBeInTheDocument();
    expect(screen.getByText("src/auth/session.ts:3-4")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { expanded: true }));
    expect(screen.queryByText("The session id is reused after login.")).not.toBeInTheDocument();
  });

  it("AC-52 shows brief.noRisks and no list when there are no risks", () => {
    renderRisks([]);
    expect(screen.getByText(key("noRisks"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { expanded: false })).not.toBeInTheDocument();
  });

  it("AC-57 an outside_diff ref with sha and repo is a new-tab GitHub blob link labelled brief.outsideDiff", () => {
    const outside = ref({ path: "src/legacy/old.ts", start_line: 30, end_line: null, location: "outside_diff", sha: "1234567abcdef" });
    renderRisks([risk({ refs: [outside] })]);
    const link = screen.getAllByRole("link").find((a) => a.getAttribute("href")?.includes("github.com"));
    expect(link).toBeDefined();
    expect(link).toHaveAttribute("href", githubBlobUrl(REPO, "1234567abcdef", "src/legacy/old.ts", 30));
    expect(link).toHaveAttribute("target", "_blank");
    expect(link!.getAttribute("rel")).toMatch(/noopener/);
    expect(link!.getAttribute("rel")).toMatch(/noreferrer/);
    expect(screen.getByText(key("outsideDiff"))).toBeInTheDocument();
  });

  it.each([
    ["sha is null", { sha: null }, REPO],
    ["repoFullName is null", { sha: "1234567abcdef" }, null],
  ])("AC-57 an outside_diff ref renders as plain text with the label and no link when %s", (_name, over, repo) => {
    const outside = ref({ path: "src/legacy/old.ts", start_line: 30, end_line: null, location: "outside_diff", ...over });
    renderRisks([risk({ refs: [outside] })], { repoFullName: repo });
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText(/src\/legacy\/old\.ts:30/)).toBeInTheDocument();
    expect(screen.getByText(key("outsideDiff"))).toBeInTheDocument();
    // not a navigation control either
    expect(screen.queryByRole("button", { name: /old\.ts/ })).not.toBeInTheDocument();
  });

  it("AC-63 renders untrusted title and explanation as literal text, never as HTML or Markdown", () => {
    const { container } = renderRisks([
      risk({ title: "<img src=x onerror=alert(1)>", explanation: "**bold** and <b>tag</b>" }),
    ]);
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    expect(screen.getByText("**bold** and <b>tag</b>")).toBeInTheDocument();
    expect(container.querySelector("img, b, strong")).toBeNull();
  });

  it("AC-63 puts the full path:line in the title attribute of a long path", () => {
    const longPath = `src/${"very-long-directory-name/".repeat(8)}file.ts`;
    renderRisks([risk({ refs: [ref({ path: longPath, start_line: 5, end_line: 9 })] })]);
    expect(screen.getByTitle(`${longPath}:5-9`)).toBeInTheDocument();
  });

  it("AC-64 every control is a native button or link with an accessible name", () => {
    renderRisks([
      risk(),
      risk({ title: "Outside", refs: [ref({ location: "outside_diff", sha: "1234567abcdef" })] }),
    ]);
    const controls = [...screen.getAllByRole("button"), ...screen.queryAllByRole("link")];
    expect(controls.length).toBeGreaterThan(0);
    for (const el of controls) {
      expect(["BUTTON", "A"]).toContain(el.tagName);
      expect(within(el).queryByRole("button")).toBeNull();
      expect((el.textContent ?? "").trim() || el.getAttribute("aria-label") || el.getAttribute("title")).toBeTruthy();
    }
  });
});
