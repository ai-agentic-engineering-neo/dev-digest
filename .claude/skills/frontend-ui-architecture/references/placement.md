# Placement & structure

Load when deciding where a file goes or whether to split/promote it.

## Promotion ladder (colocate → share)

1. **In the component file** — a helper, type or constant used once.
2. **Beside the component** — `helpers.ts`, `constants.ts`, `styles.ts`, `hooks/` once the file grows or a second file needs it.
3. **Route-private** — `app/<route>/_components/` when several components of one route share it.
4. **App-wide** — `src/components/<name>/` or `src/lib/` when a second *unrelated* route/feature needs it.
5. **Design system** — `@devdigest/ui` only for generic, domain-free primitives.

Never create a shared folder "in advance". Moving up is cheap; shared code that outlives its purpose is not.

## Group by feature, not by file type

Beyond ~a dozen files, group by feature/route. Do not create top-level `hooks/`, `utils/`, `types/` dumps for feature-specific code. Keep nesting to roughly three levels.

## Dependency direction

```
@devdigest/ui, lib, shared contracts   (lowest)
        ↑
components/<feature>, app/<route>/_components
        ↑
app/<route>/page.tsx, layout.tsx       (highest, composes)
```

- A feature never imports another feature. Compose them in the page or lift the shared piece.
- Cross-package imports go through path aliases, never relative paths into another package.
- **No lint enforcement (decided):** the team chose not to add ESLint/boundary tooling to `client/`. Verify direction manually in review: check every new import against the diagram above, and flag sibling-feature imports and relative cross-package imports.

## Barrels (`index.ts`)

- Per-component `index.ts` is the public entry of a component folder: `export { Name } from "./Name"`. Inside the folder, import relatively, never through the folder's own index (avoids cycles).
- No new `export *` barrels in app code; no barrels that aggregate unrelated features.
- Existing barrels (e.g. `lib/hooks/index.ts`) stay; do not extend the pattern.
- Why: barrels cause circular imports and load every re-exported module in dev/test; `optimizePackageImports` only helps third-party packages.

## Constants

- Local `constants.ts` by default. Promote to a shared module after a second consumer.
- Replace `enum` with:
  ```ts
  export const STATUS = { Idle: "idle", Done: "done" } as const;
  export type Status = (typeof STATUS)[keyof typeof STATUS];
  ```
- Model related UI state as a discriminated union, not several booleans.
- Environment: validate once in a single module (schema), keep server-only and `NEXT_PUBLIC_` values separate; do not read `process.env` in components.

## Pure helpers

- One naming convention: `helpers.ts` (do not maintain both `utils` and `helpers`; no source distinguishes them).
- Helper = pure function, no React, no I/O, no globals. If it needs React state/effects it is a hook; if it does I/O it belongs in the API layer.
- Keep a helper in the file that uses it until a second file needs it.

## Types

- Props types live in the component file; export only if reused.
- Contract types come from `@devdigest/shared` (Zod-inferred). Do not redeclare API shapes by hand.
- Prefer plain typed function components over `React.FC`; `interface` for exported props.

## Tests, styles, i18n

- Tests beside source; behavior-level (role-based queries). e2e lives in `e2e/`.
- Styles in `styles.ts` beside the component; tokens, not magic values; extract a component rather than a shared style class.
- Strings in `messages/en/<namespace>.json`.

## Naming

- Component folders and files: `PascalCase` (matches repo). Hooks `useX`. Pure helpers camelCase, no `use` prefix.
- Name hooks by purpose; never `useMount`/`useUpdate` lifecycle wrappers.
