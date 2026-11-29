# Placement examples

Worked cases for the decision table in `SKILL.md`. Each case shows the situation, where the code goes,
and why. Paths are relative to `client/src/`.

## 1. A formatter used by one card
`AgentCard` needs `formatLastRun(date)`.
→ `app/agents/_components/AgentCard/helpers.ts`, with a case in `AgentCard.test.tsx` or `helpers.test.ts`.
*Why:* it has one consumer. Moving it to `lib/` now would be a guess.

## 2. The same formatter is needed on the PR page
`app/repos/[repoId]/pulls/...` now needs `formatLastRun` too.
→ Move it to a topic module, e.g. `lib/format.ts` (dates and numbers already live there). Move its
test too, update both imports, and delete it from `AgentCard/helpers.ts`.
*Why:* the second consumer triggers promotion. The target is the nearest common place, and both are
routes, so `lib/`. Don't copy it, and don't import `AgentCard/helpers` from the PR route: that would be a
cross-route import.

## 3. Domain rule hiding in JSX
```tsx
// FindingsPanel.tsx — before
const visible = findings
  .filter((f) => !hideLow || f.confidence >= LOW_CONFIDENCE_THRESHOLD)
  .sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9));
```
→ Move it to `FindingsPanel/helpers.ts` as `visibleFindings(findings, hideLow)` (that is where it lives
today), cover it with a unit test, and have the component call it.
*Why:* this rule is product behaviour. As a pure function it can be tested without rendering, and other
views can reuse it.

## 4. Stateful logic grows in a component
A panel has four `useState`s, a URL sync effect and derived lists.
→ Move them into `FindingsPanel/hooks/useFindingFilters.ts`. The hook calls the pure helpers from case 3
and returns `{ filters, setFilter, visible }`.
*Why:* the hook is the view-model, the helpers are the domain, and the component only renders.
Don't create a hook for one `useState`.

## 5. A new API endpoint
The backend adds `GET /runs/:id/artifacts`.
→ Add `useRunArtifacts(runId)` in `lib/hooks/reviews.ts` (the domain file for runs), using `apiFetch`
and that domain's key factory. The contract type comes from `@devdigest/shared` via `import type`.
If it is missing in the client copy, add it to **both** vendored copies.
*Why:* `lib/hooks` is the only door to the network, and query keys stay with their domain.
Note: changing `server/src/vendor/shared` touches the backend package. Coordinate first if
backend work is in flight.

## 6. A constant
A 200-line threshold for auto-expanding files in the diff viewer.
→ `components/diff-viewer/constants.ts`: `export const AUTO_EXPAND_MAX_LINES = 200;`
*Why:* it has one consumer area, it is module-level and immutable, so it uses `CONSTANT_CASE`.
A label shown to the user would go to `messages/en/*.json` instead.

## 7. An enum list from contracts at runtime
You need the list of severities for a filter. It already exists, in `lib/severity.ts`:
```ts
import type { Severity } from "@devdigest/shared";
export const SEVERITY_LEVELS = ["CRITICAL", "WARNING", "SUGGESTION"] as const satisfies readonly Severity[];
// plus a compile-time guard that fails typecheck if Severity gains a level missing above
```
*Why:* a value import of `Severity.options` from the vendored barrel breaks the Next build
(see `client/insights.md`). It lives in `lib/` because two routes (the PR list and the PR page) read it.

## 8. A generic visual primitive
You need a pill-shaped toggle that knows nothing about findings.
→ First check `@devdigest/ui` (`vendor/ui`). It probably exists. If it is missing and truly generic,
it belongs in the design system. If it wraps a design-system piece with product meaning
(`SeverityToggle`), it is a product component: put it in the route's `_components` or in `components/`.
*Why:* the design system stays domain-free.

## 9. A subcomponent only one parent uses
`RunTraceDrawer` renders a `SpanRow`.
→ `RunTraceDrawer/_components/SpanRow/` (or `SpanRow.tsx` inside `RunTraceDrawer/` if it has no companions).
*Why:* colocation. Promote it if another component needs it.

## 10. Shared across child routes of one parent
`pulls/page.tsx` and `pulls/[number]/page.tsx` both need `SeverityDot`.
→ `app/repos/[repoId]/pulls/_components/SeverityDot/` (the nearest common ancestor). The child route
imports from its ancestor's `_components`, which is allowed. If a route outside `pulls/` needs it later,
promote it to `components/`.

## 11. Index file for a promoted component
```ts
// components/severity-dot/index.ts
export { SeverityDot } from "./SeverityDot";
export type { SeverityDotProps } from "./SeverityDot";
```
Not `export * from "./SeverityDot"`, and no `SeverityDot as default`. Inside the folder, `SeverityDot.tsx`
imports `./helpers`, not `.`. `src/lib/architecture.test.ts` fails on both.
