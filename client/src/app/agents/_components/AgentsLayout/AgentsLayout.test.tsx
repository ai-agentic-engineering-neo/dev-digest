import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import type { Agent } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiHandler } from "@/test/render";

/* A tiny router: the URL lives in a store the navigation hooks subscribe to, so a navigation
   re-renders the same tree, as a Next.js layout stays mounted across its child routes. */
const nav = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = { url: "/agents", visited: [] as string[] };
  const go = (url: string) => {
    state.url = url;
    state.visited.push(url);
    listeners.forEach((l) => l());
  };
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  };
  return { state, subscribe, router: { push: go, replace: go } };
});

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const useUrl = () =>
    new URL(useSyncExternalStore(nav.subscribe, () => nav.state.url), "http://test");
  return {
    useRouter: () => nav.router,
    useParams: () => {
      const id = useUrl().pathname.split("/")[2];
      return id ? { id } : {};
    },
    useSearchParams: () => useUrl().searchParams,
  };
});
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { AgentsLayout } from "./AgentsLayout";

const agent = (id: string, name: string): Agent => ({
  id,
  name,
  description: `${name} description`,
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "Review the diff.",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
});

function server(initial: Agent[]) {
  let agents = initial;
  const one = (id: string): ApiHandler => () => {
    const found = agents.find((a) => a.id === id);
    return found ? { body: found } : { status: 404, body: { error: { code: "not_found", message: "Gone" } } };
  };
  return mockApi({
    "GET /agents": () => ({ body: agents }),
    "GET /agents/ag1": one("ag1"),
    "GET /agents/ag2": one("ag2"),
    "DELETE /agents/ag1": () => {
      agents = agents.filter((a) => a.id !== "ag1");
      return { body: { ok: true } };
    },
    "GET /providers/openai/models": () => ({ body: [] }),
    "POST /skills/count-tokens": () => ({ body: { tokens: 4 } }),
    "GET /skills": () => ({ body: [] }),
    "GET /agents/ag1/skills": () => ({ body: [] }),
  });
}

const TWO = [agent("ag1", "Security Reviewer"), agent("ag2", "Mentor")];
const render = () =>
  renderWithProviders(
    <AgentsLayout>
      <></>
    </AgentsLayout>,
  );
const editorTitle = (name: string) => screen.findByRole("heading", { level: 1, name });
const nameInput = (value: string) => screen.getByDisplayValue(value);

beforeEach(() => {
  nav.state.url = "/agents";
  nav.state.visited = [];
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("AgentsLayout", () => {
  it("shows the list and the editor of the first agent on /agents without redirecting", async () => {
    server(TWO);
    render();
    expect(screen.getByTestId("agents-list-skeleton")).toBeInTheDocument();
    expect(screen.getByTestId("agent-pane-skeleton")).toBeInTheDocument();
    expect(await editorTitle("Security Reviewer")).toBeInTheDocument();
    expect(screen.getByText("Mentor")).toBeInTheDocument();
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(nav.state.visited).toEqual([]);
  });

  it("keeps unsaved edits across the tab link from /agents, and drops them on another agent", async () => {
    server(TWO);
    render();
    await editorTitle("Security Reviewer");
    fireEvent.change(nameInput("Security Reviewer"), { target: { value: "Edited name" } });

    fireEvent.click(screen.getByRole("button", { name: "Skills" }));
    expect(nav.state.url).toBe("/agents/ag1?tab=skills");
    expect(await screen.findByText("0 of 0 enabled")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Config" }));
    expect(nameInput("Edited name")).toBeVisible();

    fireEvent.click(screen.getByText("Mentor"));
    expect(nav.state.url).toBe("/agents/ag2?tab=config");
    await editorTitle("Mentor");
    expect(nameInput("Mentor")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Edited name")).not.toBeInTheDocument();
  });

  it("deletes after confirmation and lands on /agents", async () => {
    const http = server(TWO);
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    nav.state.url = "/agents/ag1";
    render();
    await editorTitle("Security Reviewer");

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(confirm).toHaveBeenCalledWith('Delete agent "Security Reviewer"? This can\'t be undone.');
    expect(http.sent("DELETE", "/agents/ag1")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(nav.state.url).toBe("/agents"));
    expect(await editorTitle("Mentor")).toBeInTheDocument();
    expect(screen.queryByText("Security Reviewer")).not.toBeInTheDocument();
  });

  it("shows the empty state and opens the create dialog from it", async () => {
    server([]);
    render();
    expect(await screen.findByText("No agents yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create your first agent" }));
    expect(within(screen.getByRole("dialog")).getByText("System prompt")).toBeInTheDocument();
  });

  it("shows a load error with retry", async () => {
    const http = mockApi({
      "GET /agents": () => ({ status: 500, body: { error: { code: "internal", message: "Boom" } } }),
    });
    render();
    expect(await screen.findByText("Could not load agents.")).toBeInTheDocument();
    expect(screen.queryByText("No agents yet")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() => expect(http.sent("GET", "/agents").length).toBeGreaterThan(1));
  });

  it("shows an error in the pane for an unknown agent, with the list still there", async () => {
    server(TWO);
    nav.state.url = "/agents/nope";
    render();
    expect(await screen.findByText("Couldn’t load this agent")).toBeInTheDocument();
    expect(screen.getByText("Mentor")).toBeInTheDocument();
  });
});
