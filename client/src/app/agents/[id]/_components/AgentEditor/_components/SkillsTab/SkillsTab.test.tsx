import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, within, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent, AgentSkillLink, Skill } from "@devdigest/shared";
import agentsMessages from "../../../../../../../../messages/en/agents.json";
import skillsMessages from "../../../../../../../../messages/en/skills.json";

const mutate = vi.fn();
let links: AgentSkillLink[] = [];
let skills: Skill[] = [];

vi.mock("@/lib/hooks/agents", () => ({
  useAgentSkills: () => ({ data: links, isLoading: false, isError: false, refetch: vi.fn() }),
  useSetAgentSkills: () => ({ mutate, isPending: false, isError: false, variables: undefined }),
}));
vi.mock("@/lib/hooks/skills", () => ({
  useSkills: () => ({ data: skills, isLoading: false, isError: false, refetch: vi.fn() }),
}));

import { SkillsTab } from "./SkillsTab";

afterEach(cleanup);

const AGENT = { id: "ag1", name: "Test Quality Reviewer" } as Agent;

const sk = (id: string, name: string, enabled = true): Skill => ({
  id,
  name,
  description: `${name} description`,
  type: "rubric",
  source: "manual",
  body: "b",
  enabled,
  version: 1,
});

function renderTab() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ agents: agentsMessages, skills: skillsMessages }}>
      <SkillsTab agent={AGENT} />
    </NextIntlClientProvider>,
  );
}

describe("Agent editor SkillsTab", () => {
  beforeEach(() => {
    mutate.mockReset();
    skills = [sk("s1", "branch-coverage"), sk("s2", "edge-cases"), sk("s3", "alpha-off", false)];
    links = [
      { agent_id: "ag1", skill_id: "s2", order: 0 },
      { agent_id: "ag1", skill_id: "s1", order: 1 },
    ];
  });

  it("lists linked skills first in link order, then unlinked, with the linked count", () => {
    renderTab();
    expect(screen.getByText("2 of 3 linked")).toBeInTheDocument();
    const rows = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(rows.map((r) => r.getAttribute("data-testid"))).toEqual(["skill-row-s2", "skill-row-s1", "skill-row-s3"]);
    expect(within(rows[2]!).getByText("disabled")).toBeInTheDocument();
  });

  it("linking appends; unlinking removes — each sends the full ordered id list", () => {
    renderTab();
    fireEvent.click(within(screen.getByTestId("skill-row-s3")).getByRole("checkbox"));
    expect(mutate).toHaveBeenLastCalledWith(["s2", "s1", "s3"]);
    fireEvent.click(within(screen.getByTestId("skill-row-s2")).getByRole("checkbox"));
    expect(mutate).toHaveBeenLastCalledWith(["s1"]);
  });

  it("moves a linked skill up and down", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Move branch-coverage up" }));
    expect(mutate).toHaveBeenLastCalledWith(["s1", "s2"]);
    fireEvent.click(screen.getByRole("button", { name: "Move edge-cases down" }));
    expect(mutate).toHaveBeenLastCalledWith(["s1", "s2"]);
    expect(screen.queryByRole("button", { name: "Move alpha-off up" })).not.toBeInTheDocument();
  });

  it("filters rows", () => {
    renderTab();
    fireEvent.change(screen.getByLabelText("Filter skills…"), { target: { value: "edge" } });
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("shows an empty state linking to /skills when the workspace has none", () => {
    skills = [];
    links = [];
    renderTab();
    expect(screen.getByText("No skills in this workspace yet")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/skills");
  });
});
