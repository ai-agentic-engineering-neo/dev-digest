/**
 * Onion Architecture boundaries for server/src.
 *
 * The rules and their reasons are in the `onion-architecture` skill:
 * .claude/skills/onion-architecture/SKILL.md and references/enforcement.md.
 *
 *   pnpm lint:arch            check; violations already in the baseline are ignored
 *   pnpm lint:arch:baseline   rewrite the baseline (only after FIXING violations, never to hide new ones)
 *
 * Rings, inside out (a ring may import any ring further in, never one further out):
 *   domain       modules/<m>/domain/**,      modules/<m>/domain.ts
 *   application  modules/<m>/application/**, modules/<m>/service.ts, modules/<m>/ports.ts
 *   outer ring   modules/<m>/http/**, routes.ts          (driving adapters: Fastify)
 *                modules/<m>/infrastructure/**, repository.ts, src/db/**, src/adapters/**   (driven adapters)
 *                src/platform/container.ts                (composition root)
 * Kernel usable from every ring: @devdigest/shared (types only in domain), platform/errors.ts,
 * and the pure platform helpers (resilience, trace-builder, price-book, model-router, …).
 */

// ---- Path building blocks (regex strings, matched against paths relative to server/) ----
const MOD = '^src/modules/[^/]+/';
const DOMAIN = `${MOD}(domain/|domain\\.ts$)`;
const APPLICATION = `${MOD}(application/|service\\.ts$|ports\\.ts$)`;
const HTTP = `${MOD}(http/|routes\\.ts$)`;
const MODULE_INFRA = `${MOD}(infrastructure/|repository(/|\\.ts$))`;

// Platform files that touch I/O, env or the DI container: outer ring only.
const PLATFORM_INFRA = '^src/platform/(config|contained-read|container|jobs|prompts|sse)\\.ts$';

// Third-party packages that are "details" (frameworks, drivers, SDKs).
// Matches both a resolved path (node_modules/.pnpm/…/node_modules/<pkg>/…) and a bare
// specifier: ESM-only packages such as `octokit` don't resolve and keep the bare name.
const npm = (names) => `(^|node_modules/)(${names.join('|')})(/|$)`;
const PERSISTENCE_PKGS = npm(['drizzle-orm', 'postgres']);
const FRAMEWORK_PKGS = npm(['fastify', '@fastify/[^/]+', 'fastify-[^/]+']);
const SDK_PKGS = npm([
  'octokit',
  '@octokit/[^/]+',
  'openai',
  '@anthropic-ai/sdk',
  'simple-git',
  '@vscode/ripgrep',
  '@ast-grep/napi',
  'dependency-cruiser',
  'js-tiktoken',
  'graphology[^/]*',
  'p-queue',
  'dotenv',
  'fflate',
]);

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    // ---------------------------------------------------------------- domain
    {
      name: 'domain-is-pure',
      severity: 'error',
      comment:
        'Domain code (entities, value objects, pure rules) depends on nothing outside the domain: ' +
        'no other ring, no DB, no adapters, no platform I/O, no frameworks or SDKs. ' +
        'Kernel exceptions: platform/errors.ts and type-only imports from @devdigest/shared.',
      from: { path: DOMAIN },
      to: {
        path: [
          APPLICATION,
          HTTP,
          MODULE_INFRA,
          '^src/(db|adapters)/',
          PLATFORM_INFRA,
          PERSISTENCE_PKGS,
          FRAMEWORK_PKGS,
          SDK_PKGS,
        ],
      },
    },
    {
      name: 'domain-uses-shared-types-only',
      severity: 'error',
      comment:
        'The domain may use contract TYPES from @devdigest/shared but not its runtime Zod schemas: ' +
        'parsing happens at the boundary (routes/adapters), the domain receives already-parsed data. ' +
        'Use `import type`.',
      from: { path: DOMAIN },
      to: { path: '^src/vendor/shared/', dependencyTypesNot: ['type-only'] },
    },

    // ----------------------------------------------------------- application
    {
      name: 'application-depends-on-ports-only',
      severity: 'error',
      comment:
        'Use cases talk to the outside world only through ports (interfaces). They must not import ' +
        'repositories, Drizzle, db schema/rows, adapters, routes, the DI Container, Fastify or SDKs. ' +
        'Receive dependencies through the constructor; the composition root (platform/container.ts) wires them.',
      from: { path: APPLICATION },
      to: {
        path: [
          HTTP,
          MODULE_INFRA,
          '^src/(db|adapters)/',
          PLATFORM_INFRA,
          PERSISTENCE_PKGS,
          FRAMEWORK_PKGS,
          SDK_PKGS,
        ],
      },
    },

    // ------------------------------------------------------------ outer ring
    {
      name: 'http-does-not-touch-persistence',
      severity: 'error',
      comment:
        'Routes are driving adapters: validate (zod schema on the route), call a use case, map to a DTO. ' +
        'No Drizzle, no db schema/rows, no repository: data access goes through the application layer.',
      from: { path: HTTP },
      to: { path: [MODULE_INFRA, '^src/db/', PERSISTENCE_PKGS] },
    },
    {
      name: 'persistence-only-in-infrastructure',
      severity: 'error',
      comment:
        'Drizzle, postgres and src/db/** are used only by repositories (modules/<m>/infrastructure, ' +
        'repository.ts), src/db itself, adapters and platform infrastructure (jobs). ' +
        'Helpers, executors and loaders that need data get it through a repository port.',
      from: {
        path: '^src/modules/',
        pathNot: [MODULE_INFRA],
      },
      to: { path: ['^src/db/', PERSISTENCE_PKGS] },
    },
    {
      name: 'infrastructure-does-not-import-http',
      severity: 'error',
      comment: 'Driven adapters (repositories, db, adapters) never depend on driving adapters (routes).',
      from: { path: [MODULE_INFRA, '^src/(db|adapters)/'] },
      to: { path: HTTP },
    },
    {
      name: 'adapters-do-not-know-modules',
      severity: 'error',
      comment:
        'src/adapters/** implement ports from @devdigest/shared. They must not import feature modules ' +
        'or the DI container: they are wired in platform/container.ts.',
      from: { path: '^src/adapters/' },
      to: { path: ['^src/modules/', '^src/platform/container\\.ts$'] },
    },

    // ---------------------------------------------------------- module walls
    {
      name: 'no-cross-module-internals',
      severity: 'error',
      comment:
        'A module may use another module only through its public facade (modules/<other>/index.ts). ' +
        'Shared code goes to modules/_shared or @devdigest/shared; cross-module data goes through ports.',
      from: { path: '^src/modules/([^/]+)/' },
      to: {
        path: '^src/modules/([^/]+)/',
        pathNot: ['^src/modules/$1/', '^src/modules/_shared/', '^src/modules/[^/]+/index\\.ts$'],
      },
    },

    // ----------------------------------------------------------------- hygiene
    {
      name: 'no-circular-at-runtime',
      severity: 'error',
      comment: 'Runtime import cycles hide a missing abstraction (type-only cycles are tolerated).',
      from: { path: '^src/' },
      to: { circular: true, viaOnly: { dependencyTypesNot: ['type-only'] } },
    },
  ],

  options: {
    // Look at TS source, including `import type` (needed for the type-only rules above).
    tsConfig: { fileName: 'tsconfig.json' },
    tsPreCompilationDeps: true,
    // Report node_modules as leaves (so the npm-package rules can match) but don't crawl them,
    // and don't crawl reviewer-core (consumed through the tsconfig alias; it has its own rules).
    doNotFollow: { path: ['node_modules', '^\\.\\./reviewer-core/'] },
    // Keep pnpm's top-level symlink (node_modules/drizzle-orm/…) instead of the real
    // virtual-store path (node_modules/.pnpm/drizzle-orm@0.45.4_<peers>/…). The baseline stores
    // these paths; without this, any lockfile change that alters a peer suffix turns known
    // violations into "new" ones and fails CI.
    preserveSymlinks: true,
    exclude: { path: ['^src/db/migrations/', '\\.d\\.ts$'] },
    // NB: don't add a custom `enhancedResolveOptions.conditionNames` here: with one, imports of
    // packages like drizzle-orm silently vanish from the graph and the npm rules stop firing.
    reporterOptions: {
      text: { highlightFocused: true },
    },
  },
};
