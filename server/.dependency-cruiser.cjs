/**
 * Onion Architecture layer rules for server/ (dependency-cruiser 17).
 * Canonical copy lives in the onion-architecture skill (assets/); server/.dependency-cruiser.cjs,
 * once it exists, should be this file (plus repo-specific options). Paths are relative to server/.
 *
 * Rings per module: src/modules/<m>/{domain,application,infrastructure,http}/ + index.ts.
 * Shared: src/kernel (innermost), src/composition.ts (app root), src/platform, src/adapters, src/db.
 */
const MOD = '^src/modules/([^/]+)/';

module.exports = {
  forbidden: [
    {
      name: 'kernel-imports-nothing',
      comment: 'src/kernel is the innermost shared ring: pure TS, no project or npm imports.',
      severity: 'error',
      from: { path: '^src/kernel/' },
      to: { pathNot: '^src/kernel/', dependencyTypesNot: ['core'] },
    },
    {
      name: 'domain-depends-only-on-domain-and-kernel',
      comment: 'domain/ may import its own domain/ and src/kernel only: no shared contracts, zod, db, platform, adapters, SDKs, node built-ins.',
      severity: 'error',
      from: { path: MOD + 'domain/' },
      to: { pathNot: ['^src/modules/$1/domain/', '^src/kernel/'] },
    },
    {
      name: 'application-no-outer-rings',
      comment: 'application/ orchestrates through ports: no drizzle/db, fastify, concrete adapters, platform (Container), own infrastructure/ or http/.',
      severity: 'error',
      from: { path: MOD + 'application/' },
      to: {
        path: [
          '^src/(db|adapters|platform)/',
          '^src/composition\\.ts$',
          '^src/modules/$1/(infrastructure|http)/',
          'node_modules/(drizzle-orm|fastify|postgres|@fastify)/',
        ],
      },
    },
    {
      name: 'infrastructure-no-http',
      comment: 'infrastructure/ implements ports; it never knows about HTTP.',
      severity: 'error',
      from: { path: MOD + 'infrastructure/' },
      to: { path: ['^src/modules/$1/http/', 'node_modules/(fastify|@fastify)/'] },
    },
    {
      name: 'http-no-persistence',
      comment: 'http/ calls use cases; it never queries the DB or reaches into infrastructure/ or the Container.',
      severity: 'error',
      from: { path: MOD + 'http/' },
      to: {
        path: [
          '^src/db/',
          '^src/modules/$1/infrastructure/',
          '^src/platform/container\\.ts$',
          'node_modules/(drizzle-orm|postgres)/',
        ],
      },
    },
    {
      name: 'inner-shared-never-imports-modules',
      comment: 'platform/, adapters/, kernel/, db/ sit below modules: they never import modules/ or composition.ts.',
      severity: 'error',
      from: { path: '^src/(platform|adapters|kernel|db)/' },
      to: { path: ['^src/modules/', '^src/composition\\.ts$'] },
    },
    {
      name: 'only-composition-imports-modules',
      comment: 'Outside modules/, only src/composition.ts may import a module (app.ts, server.ts, http/ get modules via composition).',
      severity: 'error',
      from: { path: '^src/', pathNot: ['^src/modules/', '^src/composition\\.ts$'] },
      to: { path: '^src/modules/' },
    },
    {
      name: 'composition-imports-module-index-only',
      comment: 'src/composition.ts wires modules through their index.ts factories, never their internal files.',
      severity: 'error',
      from: { path: '^src/composition\\.ts$' },
      to: { path: '^src/modules/', pathNot: '^src/modules/[^/]+/index\\.ts$' },
    },
    {
      name: 'no-cross-module-internals',
      comment: 'Another module is reached only through its index.ts, and only from a composition root (module index.ts or src/composition.ts).',
      severity: 'error',
      from: { path: MOD, pathNot: MOD + 'index\\.ts$' },
      to: { path: '^src/modules/[^/]+/', pathNot: ['^src/modules/$1/', '^src/modules/_shared/'] },
    },
    {
      name: 'module-index-imports-only-other-index',
      comment: 'A module index.ts may wire other modules only through their public index.ts.',
      severity: 'error',
      from: { path: MOD + 'index\\.ts$' },
      to: {
        path: '^src/modules/[^/]+/',
        pathNot: ['^src/modules/$1/', '^src/modules/_shared/', '^src/modules/[^/]+/index\\.ts$'],
      },
    },
    {
      name: 'legacy-routes-no-new-persistence',
      comment: 'A legacy flat routes.ts is the http ring: it must not gain DB access. Existing calls are baseline; new ones are errors.',
      severity: 'error',
      from: { path: MOD + 'routes\\.ts$' },
      to: { path: ['^src/db/', 'node_modules/(drizzle-orm|postgres)/'] },
    },
    {
      name: 'legacy-flat-module-file',
      comment: 'Flat files directly in modules/<m>/ (routes.ts, service.ts, repository.ts, helpers.ts …) are legacy; move them into rings.',
      severity: 'warn',
      from: { path: MOD + '[^/]+\\.ts$', pathNot: [MOD + 'index\\.ts$', '^src/modules/_shared/', '^src/modules/index\\.ts$'] },
      to: {},
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: { path: '^src/' },
      to: { circular: true },
    },
  ],
  options: {
    // Do NOT exclude src/vendor or .d.ts: excluded modules vanish from the graph, so rules on
    // @devdigest/shared / drizzle-orm would never fire. Stop *following* them instead.
    doNotFollow: { path: ['node_modules', '^src/vendor/'] },
    exclude: { path: ['^src/db/migrations/'] },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: { exportsFields: ['exports'], conditionNames: ['import', 'require', 'node', 'default'] },
  },
};
