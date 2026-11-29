import { describe, it, expect } from "vitest";
import { bytesToBase64, checkSkillFile, sortImportFiles } from "./helpers";
import { BASE64_CHUNK_BYTES, IMPORT_MAX_BYTES } from "./constants";

describe("bytesToBase64", () => {
  it("matches the platform encoding, including across chunk boundaries", () => {
    const small = new TextEncoder().encode("# Skill ✓");
    expect(bytesToBase64(small)).toBe(Buffer.from(small).toString("base64"));
    const big = new Uint8Array(BASE64_CHUNK_BYTES * 2 + 7).map((_, i) => i % 256);
    expect(bytesToBase64(big)).toBe(Buffer.from(big).toString("base64"));
  });
});

describe("checkSkillFile", () => {
  it("accepts .md / .markdown / .zip within the size limit", () => {
    expect(checkSkillFile({ name: "SKILL.md", size: 10 })).toBeNull();
    expect(checkSkillFile({ name: "a.MARKDOWN", size: 10 })).toBeNull();
    expect(checkSkillFile({ name: "pack.zip", size: IMPORT_MAX_BYTES })).toBeNull();
  });
  it("rejects other types and oversize files", () => {
    expect(checkSkillFile({ name: "run.sh", size: 10 })).toBe("import.unsupported");
    expect(checkSkillFile({ name: "a.zip", size: IMPORT_MAX_BYTES + 1 })).toBe("import.tooLarge");
  });
});

describe("sortImportFiles", () => {
  it("lists used files before skipped ones", () => {
    const sorted = sortImportFiles([
      { path: "b/scripts/x.sh", status: "skipped", reason: "Executable" },
      { path: "b/SKILL.md", status: "used", reason: "Skill definition" },
      { path: "a/README.md", status: "skipped", reason: "Not core" },
    ]);
    expect(sorted.map((f) => f.path)).toEqual(["b/SKILL.md", "a/README.md", "b/scripts/x.sh"]);
  });
});
