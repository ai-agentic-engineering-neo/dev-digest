// Pure domain rules (FUA-C2): no React, no hooks, unit-testable.
import type { __Entity__ } from "@devdigest/shared";

/** Items to render: newest first, capped at `max`. */
export function visibleItems(items: __Entity__[], max: number): __Entity__[] {
  return [...items].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, max);
}
