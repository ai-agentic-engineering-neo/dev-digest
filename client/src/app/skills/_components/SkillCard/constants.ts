import type { IconName } from "@devdigest/ui";
import type { SkillSource } from "@devdigest/shared";

export const SOURCE_ICONS: Record<SkillSource, IconName> = {
  manual: "Edit",
  extracted: "Wrench",
  community: "Globe",
  imported_url: "Link",
  imported_file: "Upload",
};

/** An accept rate at or above this reads as good, below it as a warning. */
export const GOOD_ACCEPT_RATE = 0.6;
