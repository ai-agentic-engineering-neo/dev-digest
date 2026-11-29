import { describe, it, expect } from "vitest";
import { EMPTY_SKILL } from "./constants";
import { buildSkillPatch, changedFields } from "./helpers";

const SAVED = { ...EMPTY_SKILL, name: "rule", body: "old" };

describe("changedFields", () => {
  it("has no change for a note-only draft or a field equal to its saved value", () => {
    expect(changedFields(SAVED, { note: "why" })).toEqual({});
    expect(changedFields(SAVED, { body: "old" })).toEqual({});
  });

  it("keeps a changed body, without the note", () => {
    expect(changedFields(SAVED, { body: "new", name: "rule", note: "why" })).toEqual({
      body: "new",
    });
  });
});

describe("buildSkillPatch", () => {
  it("trims the name and the note", () => {
    expect(buildSkillPatch({ name: " other ", body: "new" }, "  why ")).toEqual({
      name: "other",
      body: "new",
      note: "why",
    });
  });

  it("sends no note without a body change, and no blank note", () => {
    expect(buildSkillPatch({ enabled: false }, "why")).toEqual({ enabled: false });
    expect(buildSkillPatch({ body: "new" }, "   ")).toEqual({ body: "new" });
  });
});
