import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { useState } from "react";
import { screen, cleanup, fireEvent, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { Agent, AgentSkill, Skill } from "@devdigest/shared";
import { ToastProvider } from "../../../../../lib/toast";

// Mock the agent hooks the Config tab uses, so it renders without the network.
vi.mock("../../../../../lib/hooks/agents", () => ({
  useUpdateAgent: () => ({ mutate: vi.fn(), isPending: false, isSuccess: false, data: undefined }),
  useProviderModels: () => ({ data: [{ id: "gpt-4.1", provider: "openai" }] }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

import { AgentEditor } from "./AgentEditor";

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "Flags secrets and injection",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "You are a security reviewer.",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

function buildSkill(id: string, name: string): Skill {
  return { id, name, description: `${name} description`, type: "security", source: "manual", body: "# body", enabled: true, version: 1 };
}

const SECRETS = buildSkill("11111111-1111-4111-8111-111111111111", "hardcoded-secrets");
const INJECTION = buildSkill("22222222-2222-4222-8222-222222222222", "sql-injection");

const SAVED: AgentSkill[] = [
  { order: 0, enabled: true, skill: SECRETS },
  { order: 1, enabled: true, skill: INJECTION },
];

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockImplementation(async (url: string) => {
    if (url.endsWith("/agents/ag1/skills")) {
      return new Response(JSON.stringify(SAVED), { status: 200 });
    }

    if (url.endsWith("/skills")) {
      return new Response(JSON.stringify([SECRETS, INJECTION].map((skill) => {
        return { ...skill, agent_count: 1 };
      })), { status: 200 });
    }

    return new Response("{}", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

/** The editor with its tab in local state, as the page keeps it in ?tab=. */
function AgentEditorWithTabs({ initialTab }: { initialTab: string }) {
  const [tab, setTab] = useState(initialTab);

  return <AgentEditor agent={AGENT} tab={tab} onTab={setTab} />;
}

function renderEditor(initialTab: string) {
  return renderWithProviders(
    <ToastProvider>
      <AgentEditorWithTabs initialTab={initialTab} />
    </ToastProvider>,
  );
}

describe("A2 Agent Editor", () => {
  it("renders the Config tab fields", () => {
    renderEditor("config");

    expect(screen.getByText("Config")).toBeInTheDocument();
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Save agent")).toBeInTheDocument();
  });

  it("keeps unsaved skill changes when switching to Config and back", async () => {
    renderEditor("skills");
    await screen.findByText("hardcoded-secrets");

    fireEvent.click(screen.getByRole("button", { name: "Remove hardcoded-secrets" }));

    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Save skills/ })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Config" }));

    expect(screen.getByText("Configuration")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Save skills/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Skills" }));

    const rows = screen.getAllByRole("listitem");

    expect(rows).toHaveLength(1);
    expect(within(rows[0] as HTMLElement).getByText("sql-injection")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Save skills/ })).toBeEnabled();
    expect(screen.getByText("Configuration")).not.toBeVisible();
  });
});
