import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent } from "@devdigest/shared";
import messages from "../../../../../../messages/en/agents.json";
import { ToastProvider } from "../../../../../lib/toast";

// Mock the data hooks so the editor renders without a network/query client.
vi.mock("../../../../../lib/hooks/agents", () => ({
  useUpdateAgent: () => ({ mutate: vi.fn(), isPending: false, isSuccess: false, data: undefined }),
  useProviderModels: () => ({ data: [{ id: "gpt-4.1", provider: "openai" }] }),
}));

// The CI tab has its own suite (CiTab.test.tsx).
vi.mock("./_components/CiTab", () => ({ CiTab: () => <div>ci-tab-body</div> }));

// The Evals tab has its own suite (EvalsTab.test.tsx).
vi.mock("./_components/EvalsTab", () => ({ EvalsTab: () => <div>evals-tab-body</div> }));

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

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ agents: messages }}>
      <ToastProvider>{ui}</ToastProvider>
    </NextIntlClientProvider>,
  );
}

describe("A2 Agent Editor (smoke)", () => {
  it("renders the Config tab fields", () => {
    renderWithIntl(<AgentEditor agent={AGENT} tab="config" onTab={() => {}} />);
    expect(screen.getByText("Config")).toBeInTheDocument();
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Save agent")).toBeInTheDocument();
  });

  it("lists an Evals tab and renders its body when selected", () => {
    renderWithIntl(<AgentEditor agent={AGENT} tab="evals" onTab={() => {}} />);
    // the tab button exists next to Config/Skills/Context
    expect(screen.getByRole("button", { name: "Evals" })).toBeInTheDocument();
    // and its content replaces the Config form
    expect(screen.getByText("evals-tab-body")).toBeInTheDocument();
    expect(screen.queryByText("Save agent")).toBeNull();
  });

  it("lists a CI tab after Evals and renders its body when selected", () => {
    renderWithIntl(<AgentEditor agent={AGENT} tab="ci" onTab={() => {}} />);
    // the tab button exists
    expect(screen.getByRole("button", { name: "CI" })).toBeInTheDocument();
    // and its content replaces the Config form
    expect(screen.getByText("ci-tab-body")).toBeInTheDocument();
    expect(screen.queryByText("Save agent")).toBeNull();
  });
});
