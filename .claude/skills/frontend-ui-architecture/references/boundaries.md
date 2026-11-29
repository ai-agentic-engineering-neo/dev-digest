# Import boundaries & barrels

## Direction (I2)

```
app/*  ──▶  components/*  ──▶  lib/*  ──▶  vendor/ui, vendor/shared
  └──────────────▶──────────────┘            (app may import lib directly)
```

| From \ To | `app/**` | `components/**` | `lib/**` | `vendor/**` |
|---|---|---|---|---|
| `app/<route>` | own subtree only (I3) | ✅ | ✅ | ✅ |
| `components/*` | ❌ | ✅ (other shared components) | ✅ | ✅ |
| `lib/*` | ❌ | ❌ | ✅ | ✅ |
| `vendor/*` | ❌ | ❌ | ❌ | ✅ (itself) |

There is one known exception: `lib/providers.tsx` may render `vendor/ui` providers, and that's fine. If `lib` needs a component, the component is really a provider and belongs in `lib`.

## Paths (I1)

```ts
// ✅
import { AppShell } from "@/components/app-shell";
import { usePrRuns } from "@/lib/hooks/reviews";
import { Skeleton } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { visibleFindings } from "./helpers";

// ❌
import { AppShell } from "../../../../../components/app-shell";
import { usePullDetail } from "../../../../../lib/hooks";
```

## Barrels (I4)

- ✅ A component `index.ts` re-exports that one component (its public API) and nothing else.
- ❌ Don't add `export *` aggregators. `lib/hooks/index.ts` is legacy: new code imports `@/lib/hooks/<domain>`. Delete the barrel once it has no importers left.
- Reasons: barrels hide where things come from, create import cycles, and load every module they re-export (sources #33–35 in the README).

## Enforcement

I2–I4 and circular imports are **enforced by dependency-cruiser** (`client/.dependency-cruiser.cjs`, `pnpm arch:imports`). I1 (`../../../`) is enforced by `scripts/check.mjs`. See [enforcement.md](enforcement.md).

### Alternative: ESLint (not installed)

If the team later adopts ESLint for editor feedback, this flat config encodes the same rules:

```js
// client/eslint.config.mjs (proposal: needs eslint + eslint-plugin-import devDependencies)
import importPlugin from "eslint-plugin-import";

export default [
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: { import: importPlugin },
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [
          { group: ["../../../*"], message: "Use the @/ alias (FUA-I1)." },
          { group: ["@/lib/hooks"], message: "Import from @/lib/hooks/<domain> (FUA-I4)." },
        ],
      }],
      "import/no-restricted-paths": ["error", {
        zones: [
          { target: "./src/components", from: "./src/app", message: "FUA-I2" },
          { target: "./src/lib", from: ["./src/app", "./src/components"], message: "FUA-I2" },
          { target: "./src/vendor", from: ["./src/app", "./src/components", "./src/lib"], message: "FUA-I2" },
        ],
      }],
    },
  },
];
```

With ESLint, cross-route `_components` imports (I3) would need `eslint-plugin-boundaries`. dependency-cruiser already covers them.
