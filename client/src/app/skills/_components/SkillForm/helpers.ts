import type { SkillInput } from "../../../../lib/hooks/skills";
import { LIMITS } from "./constants";

export function isValidSkill(draft: SkillInput): boolean {
  return (["name", "description", "body"] as const).every(
    (k) => draft[k].trim().length > 0 && draft[k].length <= LIMITS[k],
  );
}
