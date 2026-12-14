import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import messages from "../../../../../../../../../../messages/en/prReview.json";

let reviews: { id: string; agent_id: string | null }[] = [{ id: "r1", agent_id: "ag1" }];
let agents: { id: string; name: string }[] = [{ id: "ag1", name: "Security Reviewer" }];
let links: { finding_id: string; case_id: string }[] = [];

vi.mock("@/lib/hooks/reviews", () => ({ usePrReviews: () => ({ data: reviews }) }));
vi.mock("@/lib/hooks/agents", () => ({ useAgents: () => ({ data: agents }) }));
vi.mock("@/lib/hooks/eval", () => ({ useFindingEvalLinks: () => ({ data: { links } }) }));
vi.mock("@/components/eval-case-editor", () => ({ EvalCaseEditorModal: () => null }));

import { EvalCaseAction } from "./EvalCaseAction";
import { evalDisabledReason } from "./helpers";

afterEach(() => {
  cleanup();
  reviews = [{ id: "r1", agent_id: "ag1" }];
  agents = [{ id: "ag1", name: "Security Reviewer" }];
  links = [];
});

const F = { id: "f1", review_id: "r1", accepted_at: "2026-12-01T00:00:00Z", dismissed_at: null } as FindingRecord;

function renderAction(f: FindingRecord = F) {
  render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <EvalCaseAction finding={f} prId="pr1" />
    </NextIntlClientProvider>,
  );
}

describe("EvalCaseAction", () => {
  it("explains why the button is disabled when the review has no agent", () => {
    reviews = [{ id: "r1", agent_id: null }];
    renderAction();
    const btn = screen.getByRole("button", { name: "Turn into eval case" });
    // disabled, with the reason in the tooltip
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("title", messages.evalCase.noAgent);
  });

  it("becomes a link to the existing case in the agent's Evals tab", () => {
    links = [{ finding_id: "f1", case_id: "c9" }];
    renderAction();
    // no button any more, a link to ?tab=evals&case=<id>
    expect(screen.getByRole("link", { name: "Eval case exists" })).toHaveAttribute(
      "href",
      "/agents/ag1?tab=evals&case=c9",
    );
  });

  it("ranks reasons: not acted on first, then no agent, then a missing agent", () => {
    // not reviewed yet wins
    expect(evalDisabledReason({ finding: { accepted_at: null, dismissed_at: null }, agentId: null, agentFound: false })).toBe("notActedOn");
    // dismissed counts as acted on
    expect(evalDisabledReason({ finding: { accepted_at: null, dismissed_at: "x" }, agentId: null, agentFound: false })).toBe("noAgent");
    // agent id present but the agent was deleted
    expect(evalDisabledReason({ finding: { accepted_at: "x", dismissed_at: null }, agentId: "a", agentFound: false })).toBe("agentMissing");
    // all good
    expect(evalDisabledReason({ finding: { accepted_at: "x", dismissed_at: null }, agentId: "a", agentFound: true })).toBeNull();
  });
});
