import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Agent, AgentSkillLink, Skill } from "@devdigest/shared";
import agents from "../../../../../../../../messages/en/agents.json";
import skills from "../../../../../../../../messages/en/skills.json";
import { SkillsTab } from "./SkillsTab";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const skill = (id: string): Skill => ({
  id,
  name: id,
  description: `Use when ${id}`,
  type: "rubric",
  source: "manual",
  body: "b",
  enabled: true,
  version: 1,
});

const link = (skill_id: string, order: number, enabled = true): AgentSkillLink => ({
  agent_id: "ag1",
  skill_id,
  order,
  enabled,
});

/** Fake API at the fetch boundary: the real hooks (cache + optimistic update) run. */
function setup() {
  let links = [link("alpha", 0), link("beta", 1, false)];
  const posts: { skill_id: string; enabled: boolean }[][] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      const sent = JSON.parse(String(init.body)).skills as (typeof posts)[number];
      posts.push(sent);
      links = sent.map((l, i) => link(l.skill_id, i, l.enabled));
    }
    const data = url.endsWith("/skills") && !url.includes("/agents/")
      ? [skill("gamma"), skill("beta"), skill("alpha")]
      : links;
    return { ok: true, status: 200, json: async () => data };
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ agents, skills }}>
        <SkillsTab agent={{ id: "ag1" } as Agent} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return { posts };
}

const rowNames = () => screen.getAllByRole("checkbox").map((c) => c.closest("label")!.textContent);
const handle = (name: string) => screen.getByRole("button", { name: new RegExp(`Reorder ${name}`) });

describe("SkillsTab", () => {
  it("lists linked skills first and counts the enabled ones", async () => {
    setup();
    expect(await screen.findByText("1 of 3 enabled")).toBeInTheDocument();
    expect(rowNames()).toEqual(["alpha", "beta", "gamma"]);
  });

  it("checking a skill saves the full ordered list; two quick edits build on each other", async () => {
    const { posts } = setup();
    await screen.findByText("1 of 3 enabled");
    fireEvent.click(screen.getByRole("checkbox", { name: "gamma" }));
    await screen.findByText("2 of 3 enabled");
    fireEvent.click(screen.getByRole("checkbox", { name: "alpha" }));
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]).toEqual([
      { skill_id: "alpha", enabled: false },
      { skill_id: "beta", enabled: false },
      { skill_id: "gamma", enabled: true },
    ]);
  });

  it("reorders with the arrow keys and ignores a move past the end", async () => {
    const { posts } = setup();
    await screen.findByText("1 of 3 enabled");
    fireEvent.keyDown(handle("alpha"), { key: "ArrowUp" });
    fireEvent.keyDown(handle("alpha"), { key: "ArrowDown" });
    await waitFor(() => expect(rowNames()).toEqual(["beta", "alpha", "gamma"]));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual([
      { skill_id: "beta", enabled: false },
      { skill_id: "alpha", enabled: true },
    ]);
    expect(handle("alpha")).toHaveFocus();
  });
});
