import { describe, it, expect } from "vitest";
import type { Skill } from "@devdigest/shared";
import { buildRows, filterRows, linkedIds, moveLink, toggleLink } from "./helpers";

const sk = (id: string, name: string, description = ""): Skill => ({
  id,
  name,
  description,
  type: "custom",
  source: "manual",
  body: "b",
  enabled: true,
  version: 1,
});

describe("SkillsTab helpers", () => {
  it("linkedIds sorts links by order", () => {
    expect(
      linkedIds([
        { agent_id: "a", skill_id: "y", order: 1 },
        { agent_id: "a", skill_id: "x", order: 0 },
      ]),
    ).toEqual(["x", "y"]);
  });

  it("buildRows puts linked first in link order, then unlinked by name, dropping unknown ids", () => {
    const rows = buildRows([sk("1", "zeta"), sk("2", "alpha"), sk("3", "mid")], ["3", "gone", "1"]);
    expect(rows.map((r) => [r.skill.name, r.linked, r.position])).toEqual([
      ["mid", true, 0],
      ["zeta", true, 1],
      ["alpha", false, null],
    ]);
  });

  it("toggleLink appends or removes", () => {
    expect(toggleLink(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleLink(["a", "b"], "a")).toEqual(["b"]);
  });

  it("moveLink swaps neighbours and is a no-op at the edges", () => {
    expect(moveLink(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveLink(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    expect(moveLink(["a", "b"], "a", -1)).toEqual(["a", "b"]);
    expect(moveLink(["a", "b"], "b", 1)).toEqual(["a", "b"]);
    expect(moveLink(["a"], "x", 1)).toEqual(["a"]);
  });

  it("filterRows matches name or description, case-insensitive", () => {
    const rows = buildRows([sk("1", "edge-cases"), sk("2", "mocks", "Over-MOCKING")], []);
    expect(filterRows(rows, "EDGE").map((r) => r.skill.id)).toEqual(["1"]);
    expect(filterRows(rows, "mocking").map((r) => r.skill.id)).toEqual(["2"]);
    expect(filterRows(rows, " ")).toHaveLength(2);
  });
});
