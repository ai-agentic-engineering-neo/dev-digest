import type { SkillSource } from "@devdigest/shared";

/** True for skills that came from someone else (file, URL, community): shown with a warning badge. */
export function isImported(source: SkillSource): boolean {
  return source === "imported_file" || source === "imported_url" || source === "community";
}
