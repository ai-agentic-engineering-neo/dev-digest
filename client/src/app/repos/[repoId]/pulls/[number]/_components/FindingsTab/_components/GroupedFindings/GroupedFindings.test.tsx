import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../../../messages/en/prReview.json";
import { finding, review } from "./testFixtures";

vi.mock("@/components/finding-card/_components/EvalCaseAction", () => ({ EvalCaseAction: () => null }));
const mutate = vi.fn();
vi.mock("@/lib/hooks/reviews", () => ({
  useFindingAction: () => ({ mutate, isPending: false, variables: undefined }),
}));

import { GroupedFindings } from "./GroupedFindings";

afterEach(() => {
  cleanup();
  mutate.mockReset();
});

function renderIt(reviews: Parameters<typeof GroupedFindings>[0]["reviews"]) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <GroupedFindings prId="pr1" reviews={reviews} />
    </NextIntlClientProvider>,
  );
}

const SEC = review({ id: "r1", agent_name: "Security", findings: [finding({ id: "f1", severity: "CRITICAL", title: "SQL injection" })] });
const STY = review({ id: "r2", agent_name: "Style", findings: [finding({ id: "f2", title: "SQL injection risk" })] });
const LONE = review({ id: "r3", agent_name: "Docs", findings: [finding({ id: "f3", file: "README.md", title: "Typo", category: "style" })] });

describe("GroupedFindings", () => {
  it("shows a group as one card with the representative and one chip per author", () => {
    renderIt([SEC, STY]);
    // Title, severity location of the strongest finding and both authors appear once.
    const card = screen.getByRole("button", { name: "SQL injection" });
    expect(within(card).getByText("src/a.ts:10-12")).toBeInTheDocument();
    expect(within(card).getByText("Security")).toBeInTheDocument();
    expect(within(card).getByText("Style")).toBeInTheDocument();
    expect(screen.queryByText("SQL injection risk")).not.toBeInTheDocument();
  });

  it("expands a group to every original finding with its own actions", () => {
    renderIt([SEC, STY]);
    fireEvent.click(screen.getByRole("button", { name: "SQL injection" }));
    // Both originals are listed; accepting one finding changes only that finding.
    expect(screen.getByText("SQL injection risk")).toBeInTheDocument();
    fireEvent.click(screen.getByText("SQL injection risk"));
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate).toHaveBeenCalledWith({ findingId: "f2", action: "accept", prId: "pr1" });
  });

  it("shows a finding with no similar one as a normal single card", () => {
    renderIt([SEC, STY, LONE]);
    // The unrelated finding is its own card, not part of a group.
    expect(screen.getByText("Typo")).toBeInTheDocument();
    expect(screen.queryByText("2 findings from different agents", { exact: false })).toBeInTheDocument();
  });

  it("renders nothing when there are no findings", () => {
    const { container } = renderIt([review({ id: "r9", agent_name: "Empty" })]);
    // No findings, no Findings section.
    expect(container).toBeEmptyDOMElement();
  });
});
