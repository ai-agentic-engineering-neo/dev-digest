import { describe, it, expect } from "vitest";
import { MAX_UPLOAD_BYTES } from "./constants";
import { checkFile, fileToBase64, formatBytes, knownReason } from "./helpers";

describe("checkFile", () => {
  it("accepts .md, .zip and .skill in any case", () => {
    for (const name of ["a.md", "a.ZIP", "my.skill"]) expect(checkFile({ name, size: 10 })).toBeNull();
  });

  it("refuses other extensions and files over the upload limit", () => {
    expect(checkFile({ name: "a.sh", size: 10 })).toEqual({ kind: "unsupported" });
    expect(checkFile({ name: "a.md", size: MAX_UPLOAD_BYTES })).toBeNull();
    expect(checkFile({ name: "a.md", size: MAX_UPLOAD_BYTES + 1 })).toEqual({
      kind: "tooLarge",
      size: MAX_UPLOAD_BYTES + 1,
      max: MAX_UPLOAD_BYTES,
    });
  });
});

describe("formatBytes / knownReason", () => {
  it("formats sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(MAX_UPLOAD_BYTES)).toBe("1.0 MB");
  });

  it("maps known skip reasons and passes unknown ones through as null", () => {
    expect(knownReason("executable")).toBe("executable");
    expect(knownReason("something_new")).toBeNull();
    expect(knownReason(null)).toBeNull();
  });
});

describe("fileToBase64", () => {
  it("returns base64 without the data: prefix", async () => {
    expect(await fileToBase64(new Blob(["# Skill"]))).toBe(btoa("# Skill"));
  });
});
