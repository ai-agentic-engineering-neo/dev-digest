// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { strToU8, zipSync } from "fflate";
import { MAX_SKILL_BYTES, parseSkillFile } from "./skill-import";

const MD = `---
name: flaky-tests
description: "Use when tests change."
---

# Rule
Flag real time.
`;

describe("parseSkillFile", () => {
  it("reads name / description from frontmatter and strips it from the body", () => {
    expect(parseSkillFile("x.md", strToU8(MD))).toEqual({
      name: "flaky-tests",
      description: "Use when tests change.",
      body: "# Rule\nFlag real time.",
      skipped: [],
    });
  });

  it("handles a BOM, CRLF and a folded multi-line description", () => {
    const text = "﻿---\r\ndescription: >-\r\n  Use when\r\n  tests change.\r\n---\r\nBody";
    expect(parseSkillFile("my-skill.md", strToU8(text))).toMatchObject({
      name: "my-skill",
      description: "Use when tests change.",
      body: "Body",
    });
  });

  it("unpacks only SKILL.md and lists the rest as skipped", () => {
    const zip = zipSync({
      "flaky/SKILL.md": strToU8(MD),
      "flaky/README.md": strToU8("readme"),
      "flaky/scripts/setup.sh": strToU8("rm -rf /"),
      "__MACOSX/flaky/._SKILL.md": strToU8("junk"),
    });
    const parsed = parseSkillFile("flaky.zip", zip);
    expect(parsed.name).toBe("flaky-tests");
    expect(parsed.skipped.sort()).toEqual(["flaky/README.md", "flaky/scripts/setup.sh"]);
  });

  it("parses the shipped docs fixture", () => {
    const bytes = readFileSync(
      resolve(__dirname, "../../../docs/skill-examples/flaky-tests/flaky-tests.zip"),
    );
    const parsed = parseSkillFile("flaky-tests.zip", new Uint8Array(bytes));
    expect(parsed.name).toBe("flaky-tests");
    expect(parsed.skipped).toEqual(["scripts/setup.sh"]);
  });

  it("rejects bad input with a typed code", () => {
    const code = (name: string, bytes: Uint8Array) => {
      try {
        parseSkillFile(name, bytes);
      } catch (e) {
        return (e as { code?: string }).code;
      }
    };
    const huge = strToU8("a".repeat(MAX_SKILL_BYTES + 1));
    expect(code("a.txt", strToU8("x"))).toBe("unsupported");
    expect(code("a.md", huge)).toBe("too_large");
    expect(code("a.zip", zipSync({ "SKILL.md": huge }))).toBe("too_large");
    expect(code("a.zip", zipSync({ "scripts/setup.sh": strToU8("x") }))).toBe("no_markdown");
    expect(code("a.zip", zipSync({ "a.md": strToU8("a"), "b.md": strToU8("b") }))).toBe("ambiguous");
    expect(code("a.zip", strToU8("not a zip"))).toBe("invalid_zip");
    expect(code("a.md", strToU8("---\nname: x\n---\n  "))).toBe("empty");
  });
});
