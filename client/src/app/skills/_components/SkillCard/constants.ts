import type { IconName } from "@devdigest/ui";
import type { SkillOrigin } from "../../../../lib/skills";

/** Icon shown next to the skill's origin label. */
export const ORIGIN_ICON: Record<SkillOrigin, IconName> = {
  manual: "Edit",
  extracted: "Wrench",
  community: "Globe",
  imported: "Upload",
};
