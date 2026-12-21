import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { Agent, AgentSkill, Skill, SkillSummary } from "@devdigest/shared";
import { ToastProvider } from "@/lib/toast";
import { SkillsTab } from "./SkillsTab";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));

const AGENT: Agent = {
  id: "ag1",
  name: "Test Quality Reviewer",
  description: "Reviews test quality",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "You review tests.",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

function buildSkill(id: string, name: string, enabled = true): Skill {
  return { id, name, description: `${name} description`, type: "rubric", source: "manual", body: "# body", enabled, version: 1 };
}

const BRANCHES = buildSkill("11111111-1111-4111-8111-111111111111", "uncovered-branches");
const EDGES = buildSkill("22222222-2222-4222-8222-222222222222", "edge-cases");
const MOCKING = buildSkill("33333333-3333-4333-8333-333333333333", "over-mocking", false);
const FLAKY = buildSkill("44444444-4444-4444-8444-444444444444", "flaky-tests");

const SAVED: AgentSkill[] = [
  { order: 0, enabled: true, skill: BRANCHES },
  { order: 1, enabled: false, skill: EDGES },
  { order: 2, enabled: true, skill: MOCKING },
];

const ALL_SKILLS: SkillSummary[] = [BRANCHES, EDGES, MOCKING, FLAKY].map((skill) => {
  return { ...skill, agent_count: 1 };
});

const fetchMock = vi.fn();

function respond(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200 });
}

beforeEach(() => {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";

    if (url.endsWith("/agents/ag1/skills") && method === "PUT") {
      const input = JSON.parse(String(init?.body)) as { skills: { skill_id: string; enabled: boolean }[] };
      const saved = input.skills.map((item, index) => {
        const skill = ALL_SKILLS.find((candidate) => {
          return candidate.id === item.skill_id;
        });

        return { order: index, enabled: item.enabled, skill };
      });

      return respond(saved);
    }

    if (url.endsWith("/agents/ag1/skills")) {
      return respond(SAVED);
    }

    if (url.endsWith("/skills")) {
      return respond(ALL_SKILLS);
    }

    return new Response("{}", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  push.mockClear();
  vi.unstubAllGlobals();
});

async function renderTab() {
  renderWithProviders(
    <ToastProvider>
      <SkillsTab agent={AGENT} />
    </ToastProvider>,
  );
  await screen.findByText("uncovered-branches");
  await screen.findByText("Add skill…");
}

/** Asserts the assigned skills, in prompt order. */
function expectRowOrder(names: string[]) {
  const rows = screen.getAllByRole("listitem");

  expect(rows).toHaveLength(names.length);

  names.forEach((name, index) => {
    expect(within(rows[index] as HTMLElement).getByText(name)).toBeInTheDocument();
  });
}

function getSaveButton() {
  return screen.getByRole("button", { name: /Save skills/ });
}

function getPutCalls() {
  return fetchMock.mock.calls.filter(([, init]) => {
    return (init as RequestInit | undefined)?.method === "PUT";
  });
}

describe("Agent SkillsTab", () => {
  it("lists assigned skills in order with the active count", async () => {
    await renderTab();

    expectRowOrder(["uncovered-branches", "edge-cases", "over-mocking"]);
    expect(screen.getByText("1 active of 3 assigned")).toBeInTheDocument();
    expect(screen.getByText("Order matters — earlier skills appear earlier in the prompt.")).toBeInTheDocument();
    expect(screen.getAllByText("disabled globally")).toHaveLength(1);
    expect(getSaveButton()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Discard" })).toBeDisabled();
  });

  it("disables moving past the ends and reorders", async () => {
    await renderTab();

    expect(screen.getByRole("button", { name: "Move uncovered-branches up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move over-mocking down" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Move edge-cases up" }));

    expectRowOrder(["edge-cases", "uncovered-branches", "over-mocking"]);
    expect(getSaveButton()).toBeEnabled();
  });

  it("toggles a skill for this agent", async () => {
    await renderTab();

    const edgesRow = screen.getAllByRole("listitem")[1] as HTMLElement;
    fireEvent.click(within(edgesRow).getByRole("switch"));

    expect(within(edgesRow).getByRole("switch")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("2 active of 3 assigned")).toBeInTheDocument();
  });

  it("removes and adds skills", async () => {
    await renderTab();

    fireEvent.click(screen.getByRole("button", { name: "Remove over-mocking" }));

    expectRowOrder(["uncovered-branches", "edge-cases"]);

    fireEvent.click(screen.getByText("Add skill…"));
    fireEvent.click(screen.getByRole("button", { name: "flaky-tests" }));

    expectRowOrder(["uncovered-branches", "edge-cases", "flaky-tests"]);
    expect(screen.getByText("2 active of 3 assigned")).toBeInTheDocument();
  });

  it("offers a retry when the skills to add can't load, then shows the picker", async () => {
    let shouldListFail = true;
    const respondNormally = fetchMock.getMockImplementation();

    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (shouldListFail && url.endsWith("/skills") && !url.endsWith("/agents/ag1/skills")) {
        return new Response(JSON.stringify({ error: { code: "internal", message: "Boom" } }), { status: 500 });
      }

      return respondNormally?.(url, init);
    });
    renderWithProviders(
      <ToastProvider>
        <SkillsTab agent={AGENT} />
      </ToastProvider>,
    );

    expect(await screen.findByText("Could not load the skills you can add.")).toBeInTheDocument();
    expectRowOrder(["uncovered-branches", "edge-cases", "over-mocking"]);
    expect(screen.queryByText("Add skill…")).not.toBeInTheDocument();

    shouldListFail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Add skill…")).toBeInTheDocument();
    expect(screen.queryByText("Could not load the skills you can add.")).not.toBeInTheDocument();
  });

  it("discards local changes", async () => {
    await renderTab();

    fireEvent.click(screen.getByRole("button", { name: "Remove uncovered-branches" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));

    expectRowOrder(["uncovered-branches", "edge-cases", "over-mocking"]);
    expect(getSaveButton()).toBeDisabled();
  });

  it("saves the full ordered list with the per-agent switches", async () => {
    await renderTab();

    fireEvent.click(screen.getByRole("button", { name: "Move over-mocking up" }));
    fireEvent.click(within(screen.getAllByRole("listitem")[0] as HTMLElement).getByRole("switch"));
    fireEvent.click(screen.getByText("Add skill…"));
    fireEvent.click(screen.getByRole("button", { name: "flaky-tests" }));
    fireEvent.click(getSaveButton());

    await waitFor(() => {
      expect(getPutCalls()).toHaveLength(1);
    });

    const [url, init] = getPutCalls()[0] as [string, RequestInit];

    expect(url).toMatch(/\/agents\/ag1\/skills$/);
    expect(JSON.parse(String(init.body))).toEqual({
      skills: [
        { skill_id: BRANCHES.id, enabled: false },
        { skill_id: MOCKING.id, enabled: true },
        { skill_id: EDGES.id, enabled: false },
        { skill_id: FLAKY.id, enabled: true },
      ],
    });

    await waitFor(() => {
      expect(getSaveButton()).toBeDisabled();
    });
  });
});
