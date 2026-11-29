import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { Agent } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { AgentEditor } from "./AgentEditor";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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

function setup() {
  const http = mockApi({
    "GET /providers/openai/models": () => ({ body: [] }),
    "POST /skills/count-tokens": () => ({ body: { tokens: 1234 } }),
    "PUT /agents/ag1": (req) => ({ body: { ...AGENT, ...(req.body as object), version: 2 } }),
  });
  renderWithProviders(<AgentEditor agent={AGENT} tab="config" onTab={() => {}} />);
  return http;
}

describe("Agent editor, Config tab", () => {
  it("renders the fields, the system prompt's token count and the delete block", async () => {
    const http = setup();
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Delete agent")).toBeInTheDocument();
    expect(await screen.findByText("1,234 tokens")).toBeInTheDocument();
    expect(http.sent("POST", "/skills/count-tokens")[0]!.body).toEqual({ text: AGENT.system_prompt });
  });

  it("restores the saved values on Cancel", () => {
    setup();
    fireEvent.change(screen.getByDisplayValue("Security Reviewer"), { target: { value: "Other" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByDisplayValue("Security Reviewer")).toBeInTheDocument();
  });

  it("saves the whole form with the edits", async () => {
    const http = setup();
    fireEvent.change(screen.getByDisplayValue("Security Reviewer"), { target: { value: "Other" } });
    fireEvent.click(screen.getByRole("button", { name: "Save agent" }));
    await waitFor(() => expect(http.sent("PUT", "/agents/ag1")).toHaveLength(1));
    expect(http.sent("PUT", "/agents/ag1")[0]!.body).toMatchObject({
      name: "Other",
      system_prompt: AGENT.system_prompt,
      enabled: true,
    });
  });
});
