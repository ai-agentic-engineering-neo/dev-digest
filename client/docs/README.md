# client — docs

Deep reference for `client` that is too detailed for README.md or CLAUDE.md
(module internals, design decisions, diagrams). README.md stays the overview;
link from there or from CLAUDE.md "Read when" instead of duplicating.

## Formatting helpers

Shared display formatters live in `src/lib/` (`format-cost.ts`, `format-duration.ts`).
Use `formatDuration(ms)` for any elapsed time (trace drawer, run history) instead of
inline `ms / 1000` math, so every screen shows the same scale: `850ms`, `6.2s`, `2m 05s`, `1h 02m`.
