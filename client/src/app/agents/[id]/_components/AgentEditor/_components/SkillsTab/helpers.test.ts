import { describe, it, expect } from "vitest";
import type { AgentSkill, Skill } from "@devdigest/shared";
import { buildRows, filterRows, moveBy, moveTo, reorder, toggleLink } from "./helpers";

describe("reorder", () => {
  it("moves an item down and up", () => {
    expect(reorder(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(reorder(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
  });

  it("returns an equal copy for same or out-of-range indexes, never mutating the input", () => {
    const list = ["a", "b", "c"];
    expect(reorder(list, 1, 1)).toEqual(list);
    expect(reorder(list, -1, 0)).toEqual(list);
    expect(reorder(list, 0, 3)).toEqual(list);
    expect(reorder([], 0, 0)).toEqual([]);
    const out = reorder(list, 0, 2);
    expect(out).not.toBe(list);
    expect(list).toEqual(["a", "b", "c"]);
  });
});

describe("moveTo / moveBy / toggleLink", () => {
  it("moves an id to the target's position", () => {
    expect(moveTo(["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
    expect(moveTo(["a", "b", "c"], "a", "c")).toEqual(["b", "c", "a"]);
    expect(moveTo(["a", "b"], "x", "a")).toEqual(["a", "b"]);
  });

  it("moves one step and clamps at the ends", () => {
    expect(moveBy(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveBy(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    expect(moveBy(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(moveBy(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
  });

  it("appends a new link at the end and removes an existing one", () => {
    expect(toggleLink(["a", "b"], "c")).toEqual(["a", "b", "c"]);
    expect(toggleLink(["a", "b", "c"], "b")).toEqual(["a", "c"]);
  });
});

const skill = (id: string, name: string, over: Partial<Skill> = {}): Skill => ({
  id,
  name,
  description: `${name} description`,
  type: "rubric",
  source: "manual",
  body: "body",
  enabled: true,
  version: 1,
  ...over,
});

const link = (skillId: string, name: string, order: number): AgentSkill => ({
  agent_id: "ag1",
  skill_id: skillId,
  order,
  name,
  description: "",
  type: "rubric",
  enabled: true,
  version: 1,
});

describe("buildRows", () => {
  it("puts linked skills first in link order, then the rest by name", () => {
    const skills = [skill("s1", "zeta"), skill("s2", "alpha"), skill("s3", "mid"), skill("s4", "beta")];
    const rows = buildRows(skills, [link("s3", "mid", 1), link("s1", "zeta", 0)]);
    expect(rows.map((r) => [r.name, r.linked, r.position])).toEqual([
      ["zeta", true, 1],
      ["mid", true, 2],
      ["alpha", false, null],
      ["beta", false, null],
    ]);
  });

  it("takes name and enabled from the workspace list when both know the skill", () => {
    const rows = buildRows([skill("s1", "renamed", { enabled: false })], [link("s1", "old", 0)]);
    expect(rows[0]).toMatchObject({ name: "renamed", enabled: false, linked: true });
  });

  it("keeps a linked skill the workspace list has not loaded yet", () => {
    expect(buildRows([], [link("s1", "only-link", 0)])[0]).toMatchObject({ id: "s1", name: "only-link" });
  });
});

describe("filterRows", () => {
  it("matches name or description, case-insensitive", () => {
    const rows = buildRows([skill("s1", "mocking-discipline"), skill("s2", "corner-cases")], []);
    expect(filterRows(rows, "MOCK").map((r) => r.name)).toEqual(["mocking-discipline"]);
    expect(filterRows(rows, "cases description").map((r) => r.name)).toEqual(["corner-cases"]);
    expect(filterRows(rows, "  ")).toHaveLength(2);
  });
});
