# Enforcing the structure with lint

Conventions that aren't enforced decay. Here are starter configs for ESLint flat config
(ESLint 9+). Adapt the paths to the project. Add rules one at a time and fix the existing
violations, or start them as `warn`, before you make them errors.

Sources (numbers refer to [README.md](../README.md)): #13, #14, #43, #47, #48, #49.

## 1. One-way imports with `import/no-restricted-paths` (lightweight)

bulletproof-react uses this. It needs only `eslint-plugin-import` (or `eslint-plugin-import-x`).

```js
// eslint.config.mjs
import importPlugin from "eslint-plugin-import";

export default [
  {
    plugins: { import: importPlugin },
    rules: {
      "import/no-restricted-paths": ["error", {
        zones: [
          // features don't import each other (repeat per feature, or generate the list)
          { target: "./src/features/agents", from: "./src/features", except: ["./agents"] },
          { target: "./src/features/reviews", from: "./src/features", except: ["./reviews"] },
          // shared code never imports features or routes
          { target: ["./src/components", "./src/hooks", "./src/lib", "./src/utils", "./src/config", "./src/types"],
            from: ["./src/features", "./src/app"] },
          // features never import routes
          { target: "./src/features", from: "./src/app" },
        ],
      }],
      "import/no-cycle": ["error", { maxDepth: 10, ignoreExternal: true }],
    },
  },
];
```

Route-private `_components` can't be expressed per route with zones in a scalable way.
Use the `no-restricted-imports` pattern from §3 instead, or `eslint-plugin-boundaries`.

## 2. Element types with `eslint-plugin-boundaries` (stronger)

It declares what each folder *is* and which types may depend on which.

```js
import boundaries from "eslint-plugin-boundaries";

export default [
  {
    plugins: { boundaries },
    settings: {
      "boundaries/elements": [
        { type: "app", pattern: "src/app/**" },
        { type: "feature", pattern: "src/features/*", capture: ["feature"] },
        { type: "shared", pattern: "src/(components|hooks|lib|utils|config|types)/**" },
      ],
    },
    rules: {
      "boundaries/element-types": ["error", {
        default: "disallow",
        rules: [
          { from: "app", allow: ["app", "feature", "shared"] },
          { from: "feature", allow: ["shared", ["feature", { feature: "${from.feature}" }]] },
          { from: "shared", allow: ["shared"] },
        ],
      }],
    },
  },
];
```

Turn on debug mode (`ESLINT_PLUGIN_BOUNDARIES_DEBUG=1`) to see which type each file was assigned.

## 3. No deep imports, no aggregate barrels

```js
rules: {
  "no-restricted-imports": ["error", {
    patterns: [
      // don't reach into another component's private files
      { group: ["**/_components/*/*", "!**/_components/*/index"],
        message: "Import the component through its folder (index.ts), not its internals." },
      // import hook modules directly instead of through an aggregate barrel
      { group: ["@/lib/hooks"], message: "Import from the domain file, e.g. @/lib/hooks/agents." },
    ],
  }],
}
```

Plain ESLint cannot spot an aggregate barrel by itself. Check for it in review, or grep in CI:
`grep -rlE '^export \* from' src --include=index.ts`. Every hit should be a deliberate
package boundary.

## 4. File and folder naming

```js
import checkFile from "eslint-plugin-check-file";

export default [
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: { "check-file": checkFile },
    rules: {
      // components: PascalCase .tsx; everything else: kebab-case or the fixed role names
      "check-file/filename-naming-convention": ["error", {
        "src/**/_components/**/!(index|constants|helpers|styles|types).tsx": "PASCAL_CASE",
        "src/{lib,utils,config}/**/*.ts": "KEBAB_CASE",
      }, { ignoreMiddleExtensions: true }],
      "check-file/folder-naming-convention": ["error", {
        "src/**/_components/*/": "PASCAL_CASE",
        "src/features/*/": "KEBAB_CASE",
      }],
    },
  },
];
```

An alternative for a single casing everywhere: `unicorn/filename-case`.

## 5. Next.js server/client safety

- `import 'server-only'` at the top of every module that must never reach the browser.
  The build fails if a client module imports it.
- `import 'client-only'` for modules that touch `window`/browser APIs.
- Optional: `experimental.taint` in `next.config` as an extra guard for sensitive values.
  It does not replace filtering data in the DAL.
