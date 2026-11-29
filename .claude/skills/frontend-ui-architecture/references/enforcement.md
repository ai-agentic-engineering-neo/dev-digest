# Enforcement: automated checks, baselines, exceptions

Two automated checks enforce the rules. Both run in CI (`client.yml` → `pnpm arch`) and locally from `client/`.

| Check | Command | Covers | Baseline file |
|---|---|---|---|
| Import graph (dependency-cruiser) | `pnpm arch:imports` | FUA-I2 (direction), I3 (cross-route `_components`), I4 (hooks barrel), circular imports | `client/.dependency-cruiser-known-violations.json` |
| Text rules (`scripts/check.mjs`) | `pnpm arch:check` | FUA-D1 (`fetch`/`EventSource`), D2 (inline `queryKey`), D3 (`useQueryClient` outside `lib/`), P1 (`page.tsx` > 40 lines), I1 (`../../../`), S1 (raw colours), S2 (`style={{`, `styles.ts`), S3 (hardcoded copy, heuristic), C3 (grab-bag `lib/utils`) | `client/.fua-baseline.json` |
| Both | `pnpm arch` | — | — |

dependency-cruiser needs Node `^20.12 || ^22 || >=24` (**not 23**). CI uses 22. Locally, use `nvm use 22` or prefix the command with a Node 22 `PATH`.

## How the ratchet works
- Existing ("legacy") violations are recorded in the baseline files, so CI stays green on day one.
- Any **new** violation fails:
  - **import graph:** a dependency edge that isn't in the known-violations file fails;
  - **text rules:** a file whose count for a rule rises above its baseline fails, and so does any count in a new file.
- After fixing legacy code, lock in the progress in the same PR:
  - `pnpm arch:check:baseline` for the text rules;
  - `pnpm arch:imports:baseline` for the import graph.
  `check.mjs` prints `✔ improved …` when there is something to lock in.
- Never regenerate a baseline just to make a **new** violation pass. That is an exception, and exceptions follow the process below.

## Output format (for humans and PR Self Review)
Text form, one line per finding:

```
FUA-D3 · HIGH · src/app/repos/[repoId]/pulls/[number]/page.tsx:44 · cache access from a page/component → move invalidation into the mutation hook …
```

`pnpm arch:check --json` prints `{ ok, regressions[], findings[], improved[], totals }`. A consumer such as the planned PR Self Review skill should treat any `CRITICAL` finding in `findings` as merge-blocking, and `HIGH` as "fix in this PR".

`pnpm arch:check --summary` prints a markdown table of totals per rule. Use it to update the migration tracker in the README.

## Exceptions (escape hatch)
Rules are defaults, not dogma, but every exception has to be visible and explained.

| Rule type | How to make an exception |
|---|---|
| Text rules (`check.mjs`) | Put a comment on the offending line or the line above it: `// fua-allow: FUA-S2 width is computed from the score at runtime`. Write the rule ID plus a reason, and never use a blanket disable. |
| Import rules (dependency-cruiser) | dependency-cruiser has no inline disable. Add the edge to the known-violations file (`pnpm arch:imports:baseline`) and give the reason in the PR description. Prefer fixing it (promote the code, FUA-P3). |

Reviewers should question every new `fua-allow`. If one rule collects many exceptions, the rule is wrong: change the skill, bump its minor version, and add a changelog entry.

## Known limits
- FUA-S3 (copy) is a heuristic. It catches `title=`/`aria-label=` sentences, `confirm("…")` and `>Text like this<`. It misses copy built in variables, and occasionally flags a non-UI string (use `fua-allow`).
- FUA-I3 checks across **top-level** routes (`app/agents` ↔ `app/repos`). A child segment importing its parent route's `_components` is allowed.
- Test files (`*.test.tsx`) and `src/vendor/**` are not checked.
