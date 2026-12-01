import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { Agent, AgentSkillLink } from "@devdigest/shared";
import { makeSkillItem } from "@/test/skill-fixtures";
import { mockApi, renderWithProviders, type ApiReply } from "@/test/render";
import { SkillsTab } from "./SkillsTab";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const AGENT = { id: "ag1", name: "Test Quality Reviewer" } as Agent;
const SKILLS = [
  makeSkillItem({ id: "a", name: "alpha" }),
  makeSkillItem({ id: "b", name: "bravo", enabled: false }),
  makeSkillItem({ id: "c", name: "charlie" }),
];
const links = (ids: string[]): AgentSkillLink[] =>
  ids.map((skill_id, order) => ({ agent_id: "ag1", skill_id, order }));

/** Fake server; with `hold`, every POST waits until `release()` is called for it. */
function server(initial: string[], { hold = false } = {}) {
  let stored = initial;
  const pending: (() => void)[] = [];
  const http = mockApi({
    "GET /skills": () => ({ body: SKILLS }),
    "GET /agents/ag1/skills": () => ({ body: links(stored) }),
    "POST /agents/ag1/skills": (req) => {
      const apply = (): ApiReply => {
        stored = (req.body as { skill_ids: string[] }).skill_ids;
        return { body: links(stored) };
      };
      if (!hold) return apply();
      return new Promise<ApiReply>((resolve) => pending.push(() => resolve(apply())));
    },
  });
  return {
    sent: () => http.sent("POST", "/agents/ag1/skills").map((r) => r.body),
    release: () => pending.shift()!(),
  };
}

const rows = () => screen.getAllByTestId("agent-skill-row").map((r) => r.querySelector("label")!.textContent);
const checkbox = (name: string) => screen.getByRole("checkbox", { name });
const handle = (name: string) => screen.getByRole("button", { name: new RegExp(`Reorder ${name}`) });

describe("agent SkillsTab", () => {
  it("lists linked skills first in their order and attaches / detaches with the full list", async () => {
    const api = server(["c", "b"]);
    renderWithProviders(<SkillsTab agent={AGENT} />);

    expect(await screen.findByText("2 of 3 enabled")).toBeInTheDocument();
    expect(rows()).toEqual(["charlie", "bravo", "alpha"]);
    expect(screen.getByText("disabled globally")).toBeInTheDocument();
    expect(checkbox("alpha")).toHaveAttribute("aria-checked", "false");

    fireEvent.click(checkbox("alpha"));
    await waitFor(() => expect(api.sent()).toEqual([{ skill_ids: ["c", "b", "a"] }]));
    fireEvent.click(checkbox("charlie"));
    await waitFor(() => expect(api.sent()[1]).toEqual({ skill_ids: ["b", "a"] }));
    expect(await screen.findByText("2 of 3 enabled")).toBeInTheDocument();
  });

  it("reorders with Alt+arrows and with drag and drop", async () => {
    const api = server(["a", "b", "c"]);
    renderWithProviders(<SkillsTab agent={AGENT} />);
    await screen.findByText("3 of 3 enabled");

    handle("charlie").focus();
    fireEvent.keyDown(handle("charlie"), { key: "ArrowUp", altKey: true });
    await waitFor(() => expect(api.sent()[0]).toEqual({ skill_ids: ["a", "c", "b"] }));
    await waitFor(() => expect(rows()).toEqual(["alpha", "charlie", "bravo"]));
    expect(handle("charlie")).toHaveFocus();

    const target = screen.getAllByTestId("agent-skill-row")[2]!;
    fireEvent.dragStart(handle("alpha"));
    fireEvent.dragOver(target);
    fireEvent.drop(target);
    await waitFor(() => expect(api.sent()[1]).toEqual({ skill_ids: ["c", "b", "a"] }));
  });

  it("gives every row a drag icon, but only linked rows can be dragged", async () => {
    server(["a"]);
    renderWithProviders(<SkillsTab agent={AGENT} />);
    await screen.findByText("1 of 3 enabled");

    const rowEls = screen.getAllByTestId("agent-skill-row");
    expect(rowEls.map((r) => r.querySelectorAll("svg").length > 0)).toEqual([true, true, true]);
    expect(rowEls.map((r) => r.querySelectorAll('[draggable="true"]').length)).toEqual([1, 0, 0]);
    expect(screen.queryByRole("link", { name: "Manage skills" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("textbox", { name: "Filter skills…" }), { target: { value: "char" } });
    expect(rows()).toEqual(["charlie"]);
  });

  it("stacks rapid clicks and sends them one at a time, in order", async () => {
    const api = server([], { hold: true });
    renderWithProviders(<SkillsTab agent={AGENT} />);
    await screen.findByText("0 of 3 enabled");

    fireEvent.click(checkbox("alpha"));
    fireEvent.click(checkbox("charlie"));
    // Optimistic: both are shown before any response.
    expect(await screen.findByText("2 of 3 enabled")).toBeInTheDocument();
    expect(api.sent()).toEqual([{ skill_ids: ["a"] }]);

    api.release();
    await waitFor(() => expect(api.sent()[1]).toEqual({ skill_ids: ["a", "c"] }));
    // The first response must not undo the second click.
    expect(screen.getByText("2 of 3 enabled")).toBeInTheDocument();
    api.release();
    await waitFor(() => expect(checkbox("charlie")).toHaveAttribute("aria-checked", "true"));
  });
});
