import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/skills.json";
import { StatsTab } from "./StatsTab";

const useSkillStats = vi.fn();
vi.mock("@/lib/hooks/skills", () => ({ useSkillStats: (id: string) => useSkillStats(id) }));

const SKILL: Skill = {
  id: "s1", name: "edge", description: "d", type: "rubric", source: "manual", body: "b", enabled: true, version: 1,
};

afterEach(() => {
  cleanup();
  useSkillStats.mockReset();
});

const renderTab = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <StatsTab skill={SKILL} />
    </NextIntlClientProvider>,
  );

describe("StatsTab", () => {
  it("shows tokens, linking agents with prompt position, and runs linked to their trace", () => {
    useSkillStats.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        skill_id: "s1",
        prompt_block: "x",
        tokens: 420,
        agents: [
          { agent_id: "a1", agent_name: "Test Quality Reviewer", agent_enabled: true, order: 1 },
          { agent_id: "a2", agent_name: "Old Agent", agent_enabled: false, order: 0 },
        ],
        runs_total: 3,
        last_used_at: "2026-11-29T10:00:00Z",
        recent_runs: [
          {
            run_id: "r1", ran_at: "2026-11-29T10:00:00Z", agent_name: "Test Quality Reviewer", pr_id: "p1",
            pr_number: 7, repo_id: "repo1", status: "done", findings: 2, skills_tokens: 1300,
          },
        ],
      },
    });
    renderTab();
    expect(screen.getByText("420")).toBeInTheDocument();
    expect(screen.getByText("1 enabled")).toBeInTheDocument();
    expect(screen.getByText("#2 in prompt")).toBeInTheDocument();
    expect(screen.getByText(messages.statsTab.agentDisabled)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Test Quality Reviewer/ })).toHaveAttribute("href", "/agents/a1?tab=skills");
    expect(screen.getByRole("link", { name: "#7" })).toHaveAttribute("href", "/repos/repo1/pulls/7?trace=r1");
    expect(screen.getByText("1.3K")).toBeInTheDocument();
  });

  it("explains empty usage", () => {
    useSkillStats.mockReturnValue({
      isLoading: false,
      isError: false,
      data: { skill_id: "s1", prompt_block: "x", tokens: 5, agents: [], runs_total: 0, last_used_at: null, recent_runs: [] },
    });
    renderTab();
    expect(screen.getByText(messages.statsTab.usedByEmpty)).toBeInTheDocument();
    expect(screen.getByText(messages.statsTab.recentRunsEmpty)).toBeInTheDocument();
    expect(screen.getByText(messages.statsTab.never)).toBeInTheDocument();
  });
});
