import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import { mockApi, renderWithProviders } from "@/test/render";
import { AgentPane } from "./AgentPane";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AgentPane", () => {
  it("shows a skeleton, then the server's message when the agent cannot be loaded", async () => {
    mockApi({
      "GET /agents/gone": () => ({ status: 404, body: { error: { code: "not_found", message: "Agent not found" } } }),
    });
    renderWithProviders(<AgentPane agentId="gone" tab="config" onTab={() => {}} />);
    expect(screen.getByTestId("agent-pane-skeleton")).toBeInTheDocument();
    expect(await screen.findByText("Agent not found")).toBeInTheDocument();
    expect(screen.getByText("Couldn’t load this agent")).toBeInTheDocument();
  });
});
