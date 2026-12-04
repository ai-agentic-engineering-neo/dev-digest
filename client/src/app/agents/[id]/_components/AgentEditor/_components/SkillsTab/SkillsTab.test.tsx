import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent, AgentSkillLink } from "@devdigest/shared";
import agentsMessages from "../../../../../../../../messages/en/agents.json";
import skillsMessages from "../../../../../../../../messages/en/skills.json";

const mutate = vi.fn();
let links: AgentSkillLink[] = [];

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("../../../../../../../lib/hooks/skills", () => ({
  useAgentSkills: () => ({ data: links, isLoading: false, isError: false, refetch: vi.fn() }),
  useSkills: () => ({ data: [] }),
  useSetAgentSkills: () => ({ mutate, isPending: false }),
}));

import { SkillsTab } from "./SkillsTab";

afterEach(cleanup);

const AGENT = { id: "ag1", name: "Test Quality Reviewer" } as Agent;

function link(name: string, order: number, enabled = true, skillEnabled = true): AgentSkillLink {
  return {
    agent_id: "ag1",
    skill_id: `id-${name}`,
    order,
    enabled,
    skill: { id: `id-${name}`, name, description: "", type: "rubric", source: "manual", enabled: skillEnabled, version: 1 },
  };
}

function renderTab() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ agents: agentsMessages, skills: skillsMessages }}>
      <SkillsTab agent={AGENT} />
    </NextIntlClientProvider>,
  );
}

describe("Agent editor — Skills tab", () => {
  beforeEach(() => {
    mutate.mockReset();
    links = [link("uncovered-branches", 0), link("edge-cases", 1, false), link("flaky-tests", 2, true, false)];
  });

  it("counts only skills that reach the prompt (link AND skill enabled)", () => {
    renderTab();
    expect(screen.getByText("1 of 3 enabled")).toBeInTheDocument();
    expect(screen.getByText(/disabled globally/)).toBeInTheDocument();
  });

  it("moves a skill down and saves the full ordered list", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Move uncovered-branches down" }));
    expect(mutate).toHaveBeenCalledWith({
      agentId: "ag1",
      links: [
        { skill_id: "id-edge-cases", enabled: false },
        { skill_id: "id-uncovered-branches", enabled: true },
        { skill_id: "id-flaky-tests", enabled: true },
      ],
    });
  });

  it("toggles a skill for this agent and unlinks one", () => {
    renderTab();
    const row = screen.getByTestId("skill-row-edge-cases");
    fireEvent.click(within(row).getByRole("checkbox"));
    expect(mutate).toHaveBeenLastCalledWith({
      agentId: "ag1",
      links: [
        { skill_id: "id-uncovered-branches", enabled: true },
        { skill_id: "id-edge-cases", enabled: true },
        { skill_id: "id-flaky-tests", enabled: true },
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: "Unlink flaky-tests" }));
    expect(mutate).toHaveBeenLastCalledWith({
      agentId: "ag1",
      links: [
        { skill_id: "id-uncovered-branches", enabled: true },
        { skill_id: "id-edge-cases", enabled: false },
      ],
    });
  });

  it("reorders by drag and drop", () => {
    renderTab();
    const from = screen.getByTestId("skill-row-flaky-tests");
    const to = screen.getByTestId("skill-row-uncovered-branches");
    const dataTransfer = { effectAllowed: "" };
    fireEvent.dragStart(from, { dataTransfer });
    fireEvent.dragOver(to, { dataTransfer });
    fireEvent.drop(to, { dataTransfer });
    expect(mutate).toHaveBeenCalledWith({
      agentId: "ag1",
      links: [
        { skill_id: "id-flaky-tests", enabled: true },
        { skill_id: "id-uncovered-branches", enabled: true },
        { skill_id: "id-edge-cases", enabled: false },
      ],
    });
  });
});
