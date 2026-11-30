import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent } from "@devdigest/shared";
import messages from "../../../../../../messages/en/agents.json";
import { ToastProvider } from "../../../../../lib/toast";

// Mock the data hooks so the editor renders without a network/query client.
vi.mock("../../../../../lib/hooks/agents", () => ({
  useUpdateAgent: () => ({ mutate: vi.fn(), isPending: false, isSuccess: false, data: undefined }),
  useProviderModels: () => ({ data: [{ id: "gpt-4.1", provider: "openai" }] }),
}));

vi.mock("../../../../../lib/hooks/skills", () => ({
  useSkills: () => ({ data: [], isError: false }),
  useAgentSkills: () => ({ data: [], isError: false }),
  useSetAgentSkills: () => ({ mutate: vi.fn() }),
}));

import { AgentEditor } from "./AgentEditor";

afterEach(cleanup);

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

const withProviders = (ui: React.ReactElement) => (
  <NextIntlClientProvider locale="en" messages={{ agents: messages }}>
    <ToastProvider>{ui}</ToastProvider>
  </NextIntlClientProvider>
);

function renderWithIntl(ui: React.ReactElement) {
  return render(withProviders(ui));
}

describe("A2 Agent Editor (smoke)", () => {
  it("renders the Config tab fields", () => {
    renderWithIntl(<AgentEditor agent={AGENT} tab="config" onTab={() => {}} />);
    expect(screen.getByText("Config")).toBeInTheDocument();
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Save agent")).toBeInTheDocument();
  });

  it("keeps unsaved Config edits across a visit to the Skills tab", () => {
    const editor = (tab: string) => <AgentEditor agent={AGENT} tab={tab} onTab={() => {}} />;
    const { rerender } = renderWithIntl(editor("config"));
    fireEvent.change(screen.getByDisplayValue(AGENT.system_prompt), {
      target: { value: "Unsaved prompt." },
    });

    rerender(withProviders(editor("skills")));
    expect(screen.getByText("No skills yet")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Unsaved prompt.")).not.toBeVisible();

    rerender(withProviders(editor("config")));
    expect(screen.getByDisplayValue("Unsaved prompt.")).toBeVisible();
  });
});
