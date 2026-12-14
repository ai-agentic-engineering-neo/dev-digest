/** Skill directory resolution — pure filesystem logic on temp dirs. */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveSkillDir } from "./load.js";

let root: string;
let dirs: { claude: string; evals: string };

function addSkill(base: string, name: string): void {
  mkdirSync(join(base, name), { recursive: true });
  writeFileSync(join(base, name, "SKILL.md"), "# body\n");
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "load-test-"));
  dirs = { claude: join(root, "claude"), evals: join(root, "evals") };
  mkdirSync(dirs.claude);
  mkdirSync(dirs.evals);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("resolveSkillDir", () => {
  it("returns the evals dir when only evals/skills/<name>/SKILL.md exists", () => {
    addSkill(dirs.evals, "demo");
    // the eval-only skill resolves to its evals directory
    expect(resolveSkillDir("demo", dirs)).toBe(join(dirs.evals, "demo"));
  });

  it("returns the .claude dir when only .claude/skills/<name>/SKILL.md exists", () => {
    addSkill(dirs.claude, "demo");
    // a product skill resolves to the .claude directory
    expect(resolveSkillDir("demo", dirs)).toBe(join(dirs.claude, "demo"));
  });

  it("throws naming both absolute paths when the skill exists in both", () => {
    addSkill(dirs.claude, "demo");
    addSkill(dirs.evals, "demo");
    // the error carries both SKILL.md paths so the author knows what to delete
    expect(() => resolveSkillDir("demo", dirs)).toThrow(
      new RegExp(`${join(dirs.evals, "demo", "SKILL.md")}.*${join(dirs.claude, "demo", "SKILL.md")}`),
    );
  });
});
