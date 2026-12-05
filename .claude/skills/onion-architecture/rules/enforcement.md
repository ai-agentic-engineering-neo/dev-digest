# Enforcement — mechanical checks

Conventions drift. Lock the dependency rule in with mechanical checks so violations fail the build, not someone's attention.

## Tool of choice: dependency-cruiser

`dependency-cruiser` is already a direct dependency of `server/` (used by `DepCruiseGraph` in `adapters/depgraph/`), so there is no new dependency to add — just a ruleset.

## Ruleset

Create `server/.dependency-cruiser.cjs`:

```js
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-domain-to-infra',
      comment:
        'Domain (shared, reviewer-core) must not import infrastructure. Depend on a port instead.',
      severity: 'error',
      from: {
        path: '^(server/src/vendor/shared|reviewer-core/src)',
      },
      to: {
        path: '^(server/src/adapters|server/src/platform|drizzle-orm|octokit|@anthropic-ai/sdk|openai|simple-git|fastify)',
      },
    },
    {
      name: 'no-service-to-adapter',
      comment:
        'Domain services must talk to ports from @devdigest/shared, not concrete adapters.',
      severity: 'error',
      from: {
        path: '^server/src/modules/[^/]+/service\\.ts$',
      },
      to: {
        path: '^server/src/adapters/',
      },
    },
    {
      name: 'no-service-to-drizzle',
      comment:
        'Only repositories may import drizzle-orm / the db client. Services use their repository.',
      severity: 'error',
      from: {
        path: '^server/src/modules/[^/]+/service\\.ts$',
      },
      to: {
        path: '^(drizzle-orm|server/src/db/)',
      },
    },
    {
      name: 'no-route-to-drizzle',
      comment: 'Routes are the application layer. No direct Drizzle.',
      severity: 'error',
      from: {
        path: '^server/src/modules/[^/]+/routes\\.ts$',
      },
      to: {
        path: '^(drizzle-orm|server/src/db/)',
      },
    },
    {
      name: 'no-adapter-to-adapter',
      comment:
        'Adapters depend on ports, not on each other. The container wires siblings.',
      severity: 'error',
      from: {
        path: '^server/src/adapters/([^/]+)/',
      },
      to: {
        path: '^server/src/adapters/(?!\\1/)[^/]+/',
      },
    },
    {
      name: 'single-composition-root',
      comment:
        'Only platform/container.ts may `new` an adapter. Everything else receives interfaces.',
      severity: 'error',
      from: {
        pathNot: '^server/src/platform/container\\.ts$',
      },
      to: {
        path: '^server/src/adapters/',
        pathNot: '^server/src/adapters/mocks\\.ts$',
      },
    },
    {
      name: 'no-cross-module-internals',
      comment:
        'Modules consume each other through the container or @devdigest/shared, not by reaching into neighbor folders.',
      severity: 'error',
      from: {
        path: '^server/src/modules/([^/]+)/',
      },
      to: {
        path: '^server/src/modules/(?!\\1/)[^/]+/(repository|service|internal)',
      },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'server/tsconfig.json' },
  },
};
```

> Note: The `single-composition-root` rule is the strictest. If `platform/jobs.ts` or `app.ts` also need to construct adapters, loosen `from.pathNot` to include them — but think twice; the container is the right home.

## Run it

Add to `server/package.json`:

```json
"scripts": {
  "arch:check": "depcruise --config .dependency-cruiser.cjs src",
  "arch:graph": "depcruise --config .dependency-cruiser.cjs --output-type dot src | dot -T svg > arch.svg"
}
```

Then:
- `pnpm -C server arch:check` in CI.
- `pnpm -C server arch:graph` locally to visualize.

## Soft check: ESLint `no-restricted-imports`

A lighter complement that fires inside the editor (not just CI):

```jsonc
// server/eslint.config.js (partial)
{
  files: ['src/modules/*/service.ts'],
  rules: {
    'no-restricted-imports': ['error', {
      patterns: [
        { group: ['../../adapters/*', '**/adapters/*'], message: 'Services depend on ports (@devdigest/shared), not adapters.' },
        { group: ['drizzle-orm', '**/db/*'], message: 'Services do not touch the DB — go through the repository.' },
      ],
    }],
  },
},
{
  files: ['src/modules/*/routes.ts'],
  rules: {
    'no-restricted-imports': ['error', {
      patterns: [
        { group: ['drizzle-orm', '**/db/*'], message: 'Routes are the application layer; no direct Drizzle.' },
      ],
    }],
  },
},
```

## CI wiring

Add a step in the backend workflow:

```yaml
- name: Architecture check
  run: pnpm -C server arch:check
```

Fail fast, before tests. A dependency-rule violation is a design bug; it should be visible at the same level as a type error.

## When a rule gets in the way

- The adapter-to-adapter rule can rightfully fire when an adapter *composes* another (e.g., `OpenAIEmbedder` wrapping `OpenAIProvider`). That is legal because it depends on the **port** `LLMProvider`, not on `OpenAIProvider`. Encode that by targeting the concrete class, not the port.
- If a check fires on legitimate code, prefer **refining the rule** (narrow path, add exemption) over **adding an eslint-disable**. Document the exemption in the rule's `comment`.

## Monitoring drift

Record arch-check failures per PR in `server/INSIGHT.md` when they turn up a genuine design smell — that is how the enforcement loop stays sharp over time.
