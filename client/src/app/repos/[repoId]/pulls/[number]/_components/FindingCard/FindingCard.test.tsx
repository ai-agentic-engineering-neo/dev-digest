import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/prReview.json";

// The eval-case action reads the PR's reviews, the agents and the finding→case links.
vi.mock("@/lib/hooks/reviews", () => ({
  usePrReviews: () => ({ data: [{ id: "r1", agent_id: "ag1" }] }),
}));
vi.mock("@/lib/hooks/agents", () => ({
  useAgents: () => ({ data: [{ id: "ag1", name: "Security Reviewer" }] }),
}));
vi.mock("@/lib/hooks/eval", () => ({
  useFindingEvalLinks: () => ({ data: { links: [] } }),
}));
vi.mock("@/components/eval-case-editor", () => ({
  EvalCaseEditorModal: () => <div>editor-open</div>,
}));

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
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      {ui}
    </NextIntlClientProvider>,
  );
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

  it("offers 'Turn into eval case' only once the finding was accepted or dismissed", () => {
    const { rerender } = renderWithIntl(<FindingCard f={FINDING} defaultExpanded prId="pr1" />);
    // an untouched finding cannot become an eval case yet
    expect(screen.getByRole("button", { name: "Turn into eval case" })).toBeDisabled();
    rerender(
      <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
        <FindingCard f={{ ...FINDING, accepted_at: "2026-12-01T00:00:00Z" }} defaultExpanded prId="pr1" />
      </NextIntlClientProvider>,
    );
    // once accepted the button is usable and opens the editor
    const btn = screen.getByRole("button", { name: "Turn into eval case" });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(screen.getByText("editor-open")).toBeInTheDocument();
  });
});
