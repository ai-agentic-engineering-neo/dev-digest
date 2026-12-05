import type { SkillType } from "@devdigest/shared";

/**
 * Skill type → badge colors. Shared between the Skills Lab (list card, editor
 * header) and the per-agent Skills tab. Lives here (not under a route's
 * `_components/`) because multiple feature routes consume it — importing
 * across `_components/` violates the feature-folder privacy rule.
 *
 * Palette matches the mock: rubric (blue), convention (green), security (red),
 * custom (muted). CSS custom props so it tracks the active theme.
 */
export const TYPE_BADGE: Record<SkillType, { color: string; bg: string }> = {
  rubric: { color: "var(--accent-text)", bg: "var(--accent-bg)" },
  convention: { color: "var(--ok)", bg: "var(--ok-bg)" },
  security: { color: "var(--crit)", bg: "var(--crit-bg)" },
  custom: { color: "var(--text-secondary)", bg: "var(--bg-hover)" },
};
