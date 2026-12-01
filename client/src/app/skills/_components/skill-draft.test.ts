import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { clearDrafts, commitDraft, discardDraft, editDraft, useSkillDraft } from "./skill-draft";
import type { SkillFields } from "./skill-draft";

afterEach(() => {
  cleanup();
  clearDrafts();
});

const SAVED: SkillFields = {
  name: "rule",
  description: "",
  type: "custom",
  body: "old",
  enabled: true,
};
const draftOf = () => renderHook(() => useSkillDraft("sk1")).result;

describe("editDraft", () => {
  it("merges edits and drops a field set back to its saved value", () => {
    const draft = draftOf();
    act(() => editDraft("sk1", SAVED, { body: "new" }));
    act(() => editDraft("sk1", SAVED, { name: "other", note: "why" }));
    expect(draft.current).toEqual({ body: "new", name: "other", note: "why" });
    act(() => editDraft("sk1", SAVED, { name: "rule" }));
    expect(draft.current).toEqual({ body: "new", note: "why" });
  });

  it("drops a draft that only holds a note", () => {
    const draft = draftOf();
    act(() => editDraft("sk1", SAVED, { body: "new", note: "why" }));
    act(() => editDraft("sk1", SAVED, { body: "old" }));
    expect(draft.current).toEqual({});
  });
});

describe("commitDraft", () => {
  it("removes what was submitted and keeps what was typed afterwards", () => {
    const draft = draftOf();
    act(() => editDraft("sk1", SAVED, { body: "new", name: "other", note: "why" }));
    const submitted = { ...draft.current };
    act(() => editDraft("sk1", SAVED, { body: "newer" }));
    act(() => commitDraft("sk1", submitted));
    expect(draft.current).toEqual({ body: "newer" });
  });

  it("empties the draft when nothing changed during the save", () => {
    const draft = draftOf();
    act(() => editDraft("sk1", SAVED, { body: "new", note: "why" }));
    act(() => commitDraft("sk1", { ...draft.current }));
    expect(draft.current).toEqual({});
  });
});

describe("discardDraft", () => {
  it("removes the whole draft", () => {
    const draft = draftOf();
    act(() => editDraft("sk1", SAVED, { body: "new" }));
    act(() => discardDraft("sk1"));
    expect(draft.current).toEqual({});
  });
});
