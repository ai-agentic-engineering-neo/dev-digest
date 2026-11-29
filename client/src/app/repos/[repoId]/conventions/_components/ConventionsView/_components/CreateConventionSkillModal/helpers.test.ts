import { describe, it, expect } from "vitest";
import { toCreateInput, toSkillDraft } from "./helpers";

describe("CreateConventionSkillModal helpers", () => {
  it("turns the server draft into a convention-typed form draft", () => {
    expect(
      toSkillDraft({ name: "repo-conventions", description: "Flag X.", body: "# Rules", convention_ids: ["c1"] }),
    ).toEqual({ name: "repo-conventions", description: "Flag X.", type: "convention", body: "# Rules" });
  });

  it("builds a trimmed create body without the type", () => {
    expect(
      toCreateInput({ name: " repo-conventions ", description: "Flag X. ", type: "convention", body: "\n# Rules\n" }, false),
    ).toEqual({ name: "repo-conventions", description: "Flag X.", body: "# Rules", enabled: false });
  });
});
