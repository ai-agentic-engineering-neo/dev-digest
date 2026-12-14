import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { SkillEvalRunSummary } from "@devdigest/shared";
import messages from "../../../../../../../../../../../messages/en/eval.json";
import { SkillRunsList } from "./SkillRunsList";

afterEach(cleanup);

const run = (over: Partial<SkillEvalRunSummary> = {}): SkillEvalRunSummary =>
  ({
    id: "r1",
    agent_name: "Security Reviewer",
    status: "succeeded",
    reason: null,
    started_at: "2026-12-01T10:30:00.000Z",
    model: "haiku",
    case_count: 4,
    cost_usd: 0.5,
    cost_partial: false,
    metrics: { recall: 0.8, precision: 0.9, cases_passed: 3 },
    skill: { id: "s", name: "test-skill", version: 5 },
    host_deleted: false,
    ...over,
  }) as unknown as SkillEvalRunSummary;

const renderList = (runs: SkillEvalRunSummary[]) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <SkillRunsList runs={runs} />
    </NextIntlClientProvider>,
  );

describe("SkillRunsList", () => {
  it("shows the run's host, skill version, cases, metrics and cost", () => {
    renderList([run()]);
    const row = within(screen.getByTestId("skill-run-r1"));
    // frozen host and skill version
    expect(row.getByText("Security Reviewer")).toBeInTheDocument();
    expect(row.getByText("skill v5")).toBeInTheDocument();
    // cases passed and metrics
    expect(row.getByText("3/4 cases")).toBeInTheDocument();
    expect(row.getByText("80%")).toBeInTheDocument();
    // cost
    expect(row.getByText("$0.50")).toBeInTheDocument();
  });

  it("marks a deleted host and shows an empty hint without runs", () => {
    renderList([run({ host_deleted: true })]);
    // deleted marker
    expect(screen.getByText("(deleted)")).toBeInTheDocument();
    cleanup();
    renderList([]);
    // empty hint
    expect(screen.getByText("No runs yet")).toBeInTheDocument();
  });
});
