import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Agent, AgentSkill, Skill } from "@devdigest/shared";
import agentsMessages from "../../../../../../../../messages/en/agents.json";
import skillsMessages from "../../../../../../../../messages/en/skills.json";
import { mockFetch, type RouteResult } from "@/test/fetch-mock";
import { SkillsTab } from "./SkillsTab";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const AGENT: Agent = {
  id: "ag1",
  name: "Test Quality Reviewer",
  description: "",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "Review the tests.",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

const skill = (id: string, name: string, over: Partial<Skill> = {}): Skill => ({
  id,
  name,
  description: `${name} rules`,
  type: "rubric",
  source: "manual",
  body: "body",
  enabled: true,
  version: 1,
  ...over,
});

const SKILLS: Skill[] = [
  skill("s1", "test-branch-coverage"),
  skill("s2", "test-corner-cases"),
  skill("s3", "mocking-discipline", { type: "convention", enabled: false }),
];

/** Echo the posted ids back as AgentSkill[] (what the server returns). */
function linksFor(ids: string[]): AgentSkill[] {
  return ids.map((id, order) => {
    const sk = SKILLS.find((x) => x.id === id)!;
    return { agent_id: "ag1", skill_id: id, order, name: sk.name, description: sk.description, type: sk.type, enabled: sk.enabled, version: 1 };
  });
}

function setup(linked: string[], post?: (ids: string[]) => RouteResult) {
  let current = linked;
  const api = mockFetch({
    "GET /skills": () => ({ body: SKILLS }),
    "GET /agents/ag1/skills": () => ({ body: linksFor(current) }),
    "POST /agents/ag1/skills": (body) => {
      const ids = (body as { skill_ids: string[] }).skill_ids;
      if (post) return post(ids);
      current = ids;
      return { body: linksFor(ids) };
    },
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ agents: agentsMessages, skills: skillsMessages }}>
        <SkillsTab agent={AGENT} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return api;
}

const rowNames = () => screen.getAllByTestId("agent-skill-row").map((r) => r.getAttribute("data-skill-name"));
const row = (name: string) =>
  screen.getAllByTestId("agent-skill-row").find((r) => r.getAttribute("data-skill-name") === name)!;
const posted = (api: ReturnType<typeof mockFetch>) =>
  api.writes().map((c) => (c.body as { skill_ids: string[] }).skill_ids);

describe("SkillsTab", () => {
  it("lists linked skills first, in order, with the counter and the globally disabled note", async () => {
    setup(["s2", "s1"]);
    expect(await screen.findByText("2 of 3 enabled")).toBeInTheDocument();
    await waitFor(() => expect(rowNames()).toEqual(["test-corner-cases", "test-branch-coverage", "mocking-discipline"]));
    expect(screen.getByRole("checkbox", { name: "test-corner-cases" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("checkbox", { name: "mocking-discipline" })).toHaveAttribute("aria-checked", "false");
    expect(row("mocking-discipline")).toHaveTextContent("disabled globally");
    expect(row("test-corner-cases")).toHaveTextContent("#1");
  });

  it("attaches a skill at the end and saves the full ordered set at once", async () => {
    const api = setup(["s1"]);
    await screen.findByText("1 of 3 enabled");
    fireEvent.click(screen.getByRole("checkbox", { name: "test-corner-cases" }));
    await waitFor(() => expect(posted(api)).toEqual([["s1", "s2"]]));
    expect(await screen.findByText("2 of 3 enabled")).toBeInTheDocument();
  });

  it("detaches a skill", async () => {
    const api = setup(["s1", "s2"]);
    await screen.findByText("2 of 3 enabled");
    fireEvent.click(screen.getByRole("checkbox", { name: "test-branch-coverage" }));
    await waitFor(() => expect(posted(api)).toEqual([["s2"]]));
  });

  it("moves a linked skill with Alt+ArrowDown and ignores plain arrows", async () => {
    const api = setup(["s1", "s2"]);
    await screen.findByText("2 of 3 enabled");
    fireEvent.keyDown(row("test-branch-coverage"), { key: "ArrowDown" });
    fireEvent.keyDown(row("test-branch-coverage"), { key: "ArrowDown", altKey: true });
    await waitFor(() => expect(posted(api)).toEqual([["s2", "s1"]]));
    expect(rowNames().slice(0, 2)).toEqual(["test-corner-cases", "test-branch-coverage"]);
  });

  it("reorders by drag and drop", async () => {
    const api = setup(["s1", "s2"]);
    await screen.findByText("2 of 3 enabled");
    const dataTransfer = { setData: vi.fn(), getData: vi.fn(), effectAllowed: "", dropEffect: "" };
    fireEvent.dragStart(row("test-corner-cases"), { dataTransfer });
    fireEvent.dragOver(row("test-branch-coverage"), { dataTransfer });
    fireEvent.drop(row("test-branch-coverage"), { dataTransfer });
    await waitFor(() => expect(posted(api)).toEqual([["s2", "s1"]]));
  });

  it("shows the new order at once and rolls back when the server rejects it", async () => {
    let reject!: () => void;
    const api = setup(["s1", "s2"], () =>
      new Promise((resolve) => {
        reject = () => resolve({ status: 422, body: { error: { message: "Unknown skill" } } });
      }),
    );
    await screen.findByText("2 of 3 enabled");
    fireEvent.keyDown(row("test-corner-cases"), { key: "ArrowUp", altKey: true });

    // optimistic: reordered before the server answers
    await waitFor(() => expect(rowNames().slice(0, 2)).toEqual(["test-corner-cases", "test-branch-coverage"]));
    expect(posted(api)).toEqual([["s2", "s1"]]);

    reject();
    await waitFor(() => expect(rowNames().slice(0, 2)).toEqual(["test-branch-coverage", "test-corner-cases"]));
  });

  it("filters the rows", async () => {
    setup(["s1"]);
    await screen.findByText("1 of 3 enabled");
    fireEvent.change(screen.getByLabelText("Filter skills…"), { target: { value: "mocking" } });
    expect(rowNames()).toEqual(["mocking-discipline"]);
  });
});
