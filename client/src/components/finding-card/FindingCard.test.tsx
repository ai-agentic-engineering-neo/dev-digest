import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, fireEvent, cleanup } from "@testing-library/react";
import type { FindingRecord } from "@devdigest/shared";
import { renderWithProviders } from "@/test/render";
import { ApiErrorReply, mockApi } from "@/test/render";
import { FindingCard } from "./FindingCard";

afterEach(cleanup);

const FINDING: FindingRecord = {
  id: "f1",
  severity: "CRITICAL",
  category: "security",
  title: "Hardcoded Stripe secret key",
  file: "src/config.ts",
  start_line: 11,
  end_line: 11,
  rationale: "A **live** Stripe key is committed in source.",
  suggestion: "Move the key to an environment variable.",
  confidence: 0.95,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
};

function renderWithIntl(ui: React.ReactElement) {
  return renderWithProviders(ui);
}

describe("FindingCard (smoke, both themes)", () => {
  (["dark", "light"] as const).forEach((theme) => {
    it(`renders severity + file:line + rationale in ${theme}`, () => {
      renderWithIntl(
        <div data-theme={theme}>
          <FindingCard f={FINDING} defaultExpanded onAction={() => {}} />
        </div>,
      );
      expect(screen.getByText("Hardcoded Stripe secret key")).toBeInTheDocument();
      expect(screen.getByText("src/config.ts:11")).toBeInTheDocument();
      // category label is shown alongside the severity badge
      expect(screen.getByText("security")).toBeInTheDocument();
    });
  });

  it("fires accept/dismiss actions", () => {
    const onAction = vi.fn();
    renderWithIntl(<FindingCard f={FINDING} defaultExpanded onAction={onAction} />);
    fireEvent.click(screen.getByText("Accept"));
    expect(onAction).toHaveBeenCalledWith("accept");
    fireEvent.click(screen.getByText("Dismiss"));
    expect(onAction).toHaveBeenCalledWith("dismiss");
  });

  it("toggles through a title button that exposes aria-expanded", () => {
    renderWithIntl(<FindingCard f={FINDING} onAction={() => {}} />);
    const toggle = screen.getByRole("button", { name: "Hardcoded Stripe secret key" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Accept")).toBeInTheDocument();
  });

  describe("Turn into eval case", () => {
    const ACCEPTED = { ...FINDING, accepted_at: "2026-12-01T00:00:00Z" };
    const DRAFT = {
      name: "Hardcoded Stripe secret key",
      kind: "must_find",
      status: "active",
      input_diff: "diff --git a/src/config.ts b/src/config.ts\n@@ -1 +1 @@\n+key",
      input_meta: { title: "t", body: "b" },
      expected_output: [{ file: "src/config.ts", start_line: 11 }],
      source_finding_id: "00000000-0000-4000-8000-000000000001",
      owner_id: "ag9",
    };

    it("is disabled with a hint for an untriaged finding", () => {
      renderWithIntl(<FindingCard f={FINDING} defaultExpanded onAction={() => {}} />);
      expect(screen.getByRole("button", { name: "Turn into eval case" })).toBeDisabled();
      expect(screen.getByText("Accept or dismiss first")).toBeInTheDocument();
    });

    it("opens the editor prefilled from the draft and saves nothing", async () => {
      const calls = mockApi((_m, path) => (path === "/findings/f1/eval-case-draft" ? DRAFT : undefined));
      renderWithIntl(<FindingCard f={ACCEPTED} defaultExpanded onAction={() => {}} />);
      fireEvent.click(screen.getByRole("button", { name: "Turn into eval case" }));
      expect(await screen.findByLabelText(/^name/i)).toHaveValue("Hardcoded Stripe secret key");
      expect(screen.getByRole("textbox", { name: "Diff" })).toHaveValue(DRAFT.input_diff);
      expect(screen.getByRole("textbox", { name: "Expected output" })).toHaveValue(
        JSON.stringify(DRAFT.expected_output, null, 2),
      );
      expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(["POST /findings/f1/eval-case-draft"]);
    });

    it("links to the owning agent when the finding already is a case", async () => {
      mockApi(
        () =>
          new ApiErrorReply(409, {
            error: { code: "eval_case_exists", message: "exists", details: { case_id: "c1", owner_id: "ag9" } },
          }),
      );
      renderWithIntl(<FindingCard f={ACCEPTED} defaultExpanded onAction={() => {}} />);
      fireEvent.click(screen.getByRole("button", { name: "Turn into eval case" }));
      expect(await screen.findByText(/Already an eval case/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Open eval cases" })).toHaveAttribute("href", "/agents/ag9?tab=evals");
    });

    it("shows another error inline and keeps the button enabled", async () => {
      mockApi(() => new ApiErrorReply(409, { error: { code: "diff_unavailable", message: "Diff is not stored" } }));
      renderWithIntl(<FindingCard f={ACCEPTED} defaultExpanded onAction={() => {}} />);
      fireEvent.click(screen.getByRole("button", { name: "Turn into eval case" }));
      expect(await screen.findByText("Diff is not stored")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Turn into eval case" })).toBeEnabled();
    });
  });
});

describe("FindingCard Learn button", () => {
  it("is absent by default and a disabled 'Coming soon' button when asked for", () => {
    const { rerender } = renderWithIntl(<FindingCard f={FINDING} defaultExpanded onAction={() => {}} />);
    expect(screen.queryByRole("button", { name: "Learn" })).toBeNull();
    rerender(<FindingCard f={FINDING} defaultExpanded onAction={() => {}} showLearn />);
    const learn = screen.getByRole("button", { name: "Learn" });
    expect(learn).toBeDisabled();
    expect(learn).toHaveAttribute("title", "Coming soon");
    expect(screen.queryByText("Reply to author")).toBeNull();
  });
});
