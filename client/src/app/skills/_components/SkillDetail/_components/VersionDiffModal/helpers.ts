import type { SkillDraft } from "../../../../helpers";
import { DIFF_FIELDS } from "./constants";

/** A changed scalar field: `from → to`. */
export interface FieldChange {
  field: (typeof DIFF_FIELDS)[number];
  from: string;
  to: string;
}

/** Name, description and type changes between an old version and the current skill. */
export function fieldChanges(older: SkillDraft, current: SkillDraft): FieldChange[] {
  return DIFF_FIELDS.filter((f) => older[f] !== current[f]).map((f) => ({ field: f, from: older[f], to: current[f] }));
}
