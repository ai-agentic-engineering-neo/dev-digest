import { describe, it, expect } from "vitest";
import { AGENT_PALETTE } from "./constants";
import { agentPalette, paletteByAgent } from "./helpers";

describe("agentPalette", () => {
  it("is one entry per position 0-7 and wraps after the last", () => {
    for (let i = 0; i < 8; i++) expect(agentPalette(i)).toBe(AGENT_PALETTE[i]);
    expect(agentPalette(8)).toBe(AGENT_PALETTE[0]);
  });
});

describe("paletteByAgent", () => {
  it("maps each id to its position", () => {
    expect([...paletteByAgent(["b", "a"])]).toEqual([["b", 0], ["a", 1]]);
  });
});
