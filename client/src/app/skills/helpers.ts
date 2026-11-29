import type { SkillSource } from "@devdigest/shared";

/** True for skills that came from someone else (file, URL, community): shown with a warning badge. */
export function isImported(source: SkillSource): boolean {
  return source === "imported_file" || source === "imported_url" || source === "community";
}

// Record<SkillSource, …> makes typecheck fail if the contract gains or drops a source.
const SOURCE_BADGE_COLOR: Record<SkillSource, string | null> = {
  manual: null,
  imported_file: "var(--warn)",
  imported_url: "var(--warn)",
  community: "var(--warn)",
  extracted: "var(--text-secondary)",
};

/**
 * Badge colour for a skill's source on the card, or null when the source gets no badge.
 * Imported skills are warned about; extracted ones (built from repo conventions) are labelled.
 */
export function sourceBadgeColor(source: SkillSource): string | null {
  return SOURCE_BADGE_COLOR[source] ?? null;
}
