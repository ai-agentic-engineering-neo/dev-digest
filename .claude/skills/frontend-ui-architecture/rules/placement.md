# Placement: where a file lives

Neither React nor Next.js prescribes a layout. Next.js offers three equally valid strategies and asks
only that you "be consistent across the project". React's legacy FAQ suggests at most 3–4 nested
folders and not overthinking the choice. So the rules below are this repo's choice, based on the
principles the sources agree on.

## The promotion ladder

Code starts as close to its single consumer as possible and moves outward only when a second
consumer appears. Kent C. Dodds: "Place code as close to where it's relevant as possible". Robin
Wieruch: a util used by exactly one feature lives in that feature.

```
1. inside the component file        (module-level, not exported)
2. a sibling file in the component folder   _components/<Name>/utils.ts, constants.ts, use-x.ts
3. the route segment that owns it    app/<route>/_components/  or  app/<route>/_lib/
4. shared across routes              src/components/<name>/  ·  src/lib/<domain>.ts  ·  src/lib/hooks/<domain>.ts
5. design system (no domain words)   src/vendor/ui  (@devdigest/ui)
```

Move code up a level when a second consumer appears, not before. Moving it is cheap: it's a file
move and an import change. A premature `shared/` folder costs more: its code outlives the consumers
it was written for, and nobody dares delete it.

Moving code back down is also allowed. If a shared helper ends up with one consumer, move it next to
that consumer.

## The client/ tree

```
src/app/<route>/page.tsx            thin route entry: params → <XView/>  (see nextjs.md)
src/app/<route>/layout.tsx          shared chrome for the segment
src/app/<route>/_components/<Name>/ UI used only by this route (and its child routes)
src/app/<route>/_lib/               non-UI code used only by this route (create when needed)
src/components/<name>/              cross-route composites and app chrome (app-shell, diff-viewer…)
src/lib/api.ts                      apiFetch + ApiError — the only HTTP path
src/lib/hooks/<domain>.ts           server-state layer: query keys, queryOptions, mutation hooks
src/lib/<domain>.ts                 shared pure domain logic (github-urls.ts, model-label.ts)
src/lib/providers.tsx               client providers (QueryClient, theme, toast, intl)
src/vendor/ui/                      design-system primitives, imported only as @devdigest/ui
src/vendor/shared/                  Zod contracts (copy of the server's) — never edit one copy only
messages/en/<ns>.json               UI strings per namespace
```

A route-private component that a sibling route starts to need moves to the closest common parent
segment's `_components/`. If the two routes don't share a parent, it moves to `src/components/`.
`FindingsSummary` in `app/repos/[repoId]/pulls/_components/` is an example: the PR list and the PR
detail timeline both use it, so it sits under `pulls/`, their common parent.

## Component folder anatomy

A component gets its own folder once it has at least one companion file:

```
_components/FindingCard/
  FindingCard.tsx        the component (named export)
  FindingCard.test.tsx   colocated test
  styles.ts              export const s = { … } (CSSProperties with var(--…) tokens)
  constants.ts           values only this component uses
  utils.ts               generic pure functions only this component uses
  use-finding-keys.ts    a hook only this component uses (if it is big enough to deserve a file)
  _components/Badge/     sub-components only FindingCard uses (same rules, recursively)
```

- **No `index.ts`.** Import the file itself:
  `import { FindingCard } from "./_components/FindingCard/FindingCard"`. Why: the sources agree that
  internal barrels add nothing an import path doesn't already give. Bulletproof React now says to
  "import the files directly", and TkDodo got from 11k to 3.5k modules per page by removing them.
  They also create import cycles and let a stray `export *` grow into an aggregate barrel.
- A single-file component doesn't need a folder: `_components/EmptyHint.tsx` is fine.
- Only create the companion files you need. An empty `constants.ts` is noise.
- A sub-component that only one parent uses can also stay a non-exported top-level function in the
  parent's file, as long as that file stays readable (react.dev explicitly allows several small
  related components in one file).

## Shared UI tiers

| Tier | Contains | Must not contain |
|---|---|---|
| `src/vendor/ui` (`@devdigest/ui`) | primitives: Button, Modal, Skeleton, icons, tokens | domain words (finding, PR, agent), data fetching, i18n keys |
| `src/components/<name>` | app composites used by ≥2 routes (AppShell, diff viewer) | route-specific logic |
| `app/<route>/_components` | everything route-specific | imports from another route's `_components` |

If a primitive needs a domain word, it isn't a primitive. Wrap it in `src/components/` or in the
route.

## Signals that the structure needs to change

No source gives a numeric threshold, so look for these signals instead:

- `src/components/` or `src/lib/` fills up with files that belong to one domain (5+ files about
  "runs"). Group them: `src/components/runs/…`, `src/lib/runs/…`.
- Two routes keep reaching into each other's `_components`. Promote the shared parts.
- A file named `utils.ts` has grown domain functions. Split it by domain (see `constants-utils-types.md`).

Don't introduce `features/` or FSD layers into client/ on your own. Feature-Sliced Design and
Bulletproof's `features/` are valid architectures, but adopting one is a team decision that touches
every import. Propose it; don't do it inside an unrelated change.
