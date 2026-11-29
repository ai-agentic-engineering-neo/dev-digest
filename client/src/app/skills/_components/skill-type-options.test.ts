import { describe, it, expect } from "vitest";
import { SKILL_TYPES } from "@/components/skill-type-badge";
import { skillTypeOptions } from "./skill-type-options";

describe("skillTypeOptions", () => {
  it("has one labelled option per skill type, in order", () => {
    const options = skillTypeOptions((key) => `label:${key}`);
    expect(options.map((o) => o.value)).toEqual([...SKILL_TYPES]);
    expect(options[0]).toEqual({
      value: SKILL_TYPES[0],
      label: `label:listItem.type.${SKILL_TYPES[0]}`,
    });
  });
});
