import { describe, it, expect } from "vitest";
import { codeOf, failedChecks, forbid, require_ } from "./code-checks.js";

const reply = (code: string, prose = "") => `${prose}\n\`\`\`ts\n${code}\n\`\`\`\n`;

describe("codeOf", () => {
  it("joins fenced blocks and drops prose", () => {
    expect(codeOf("a\n```ts\nx\n```\nb\n```\ny\n```")).toBe("x\n\ny\n");
  });
  it("falls back to the whole text when there are no fences", () => {
    expect(codeOf("plain")).toBe("plain");
  });
});

describe("failedChecks", () => {
  it("passes when a required pattern is in the code", () => {
    expect(failedChecks(reply("afterEach(() => {})"), [require_("cleanup", /afterEach\(/)])).toEqual([]);
  });
  it("fails a required pattern that is absent", () => {
    expect(failedChecks(reply("it('a', () => {})"), [require_("cleanup", /afterEach\(/)])).toEqual(["require cleanup"]);
  });
  it("fails a forbidden pattern that is present in the code", () => {
    expect(failedChecks(reply("expect(x).toMatchSnapshot()"), [forbid("snapshots", /toMatchSnapshot/)])).toEqual(["forbid snapshots"]);
  });
  it("ignores a forbidden word that appears only in prose", () => {
    const text = reply("expect(x).toBe(1)", "I avoided toMatchSnapshot.");
    expect(failedChecks(text, [forbid("snapshots", /toMatchSnapshot/)])).toEqual([]);
  });
  it("is not affected by a global flag's lastIndex state", () => {
    const c = [require_("n", /\b100\b/g)];
    expect(failedChecks(reply("100"), c)).toEqual([]);
    expect(failedChecks(reply("100"), c)).toEqual([]);
  });
});
