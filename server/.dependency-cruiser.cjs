/**
 * Onion-architecture guard for server/ (+ the reviewer-core engine it aliases).
 * Rules are documented in .claude/skills/onion-architecture (IDs OA-*).
 *
 *   pnpm exec depcruise src ../reviewer-core/src --config .dependency-cruiser.cjs \
 *     --ignore-known .dependency-cruiser-known-violations.json
 *
 * Known legacy violations live in the baseline file and are ignored; any NEW
 * violation fails CI. Fixing a legacy one? Regenerate the baseline:
 *   pnpm exec depcruise-baseline src ../reviewer-core/src --config .dependency-cruiser.cjs \
 *     --output-to .dependency-cruiser-known-violations.json
 */

// Layer path patterns (relative to server/).
const DOMAIN = '^src/modules/[^/]+/(helpers|constants|types|domain)(\\.ts$|/)';
const SHARED = '^src/vendor/shared/';
const ROUTES = '^src/modules/[^/]+/routes\\.ts$';
const PERSISTENCE = '^src/(db/|modules/[^/]+/repository(\\.ts$|/))';
const ADAPTERS = '^src/adapters/';
// Driven adapters that legitimately persist (DB-backed auth, the durable job queue).
const DB_ADAPTERS = '^src/(adapters/|platform/jobs\\.ts$)';
const COMPOSITION_ROOT = '^src/(app|server)\\.ts$|^src/platform/container\\.ts$';
const CORE = '^\\.\\./reviewer-core/src/';

const FRAMEWORKS = 'node_modules/(fastify|@fastify|fastify-[^/]+|drizzle-orm|postgres)/';
const SDKS =
  'node_modules/(octokit|@octokit|openai|@anthropic-ai|simple-git|@vscode/ripgrep|@ast-grep|dependency-cruiser|js-tiktoken)/';
// Pure in-process libraries (zod, graphology, p-queue) are NOT external systems — any layer may use them.

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'oa-domain-pure',
      comment:
        'OA-L2: domain files (helpers/constants/types) are pure — no framework, ORM, SDK, DB, adapter, container or outer-layer import.',
      severity: 'error',
      from: { path: DOMAIN },
      to: {
        path: [
          FRAMEWORKS,
          SDKS,
          '^src/(db|adapters)/',
          '^src/platform/container\\.ts$',
          '^src/modules/[^/]+/(routes|service|repository)',
        ],
      },
    },
    {
      name: 'oa-shared-pure',
      comment: 'OA-D2: @devdigest/shared holds contracts + port interfaces only; it depends on nothing but zod.',
      severity: 'error',
      from: { path: SHARED },
      to: { pathNot: [SHARED, 'node_modules/zod/'], dependencyTypesNot: ['core'] },
    },
    {
      name: 'oa-core-no-server',
      comment: 'OA-L3: reviewer-core is the innermost ring — it never imports server code.',
      severity: 'error',
      from: { path: CORE },
      to: { path: '^src/', pathNot: SHARED },
    },
    {
      name: 'oa-orm-only-in-persistence',
      comment:
        'OA-R1: drizzle-orm / postgres / db schema are imported only by repositories, src/db, DB-backed adapters and the composition root.',
      severity: 'error',
      from: { path: '^src/', pathNot: [PERSISTENCE, DB_ADAPTERS, COMPOSITION_ROOT] },
      to: { path: ['node_modules/(drizzle-orm|postgres)/', '^src/db/(schema|rows|client)'] },
    },
    {
      name: 'oa-routes-thin',
      comment: 'OA-F1: routes talk to a service, never to a repository directly.',
      severity: 'error',
      from: { path: ROUTES },
      to: { path: '^src/modules/[^/]+/repository' },
    },
    {
      name: 'oa-sdk-only-in-adapters',
      comment: 'OA-P1: external SDKs are wrapped by an adapter in src/adapters/* behind a shared port.',
      severity: 'error',
      from: { path: '^src/', pathNot: [ADAPTERS] },
      to: { path: SDKS },
    },
    {
      name: 'oa-adapters-no-app',
      comment: 'OA-P2: adapters implement ports; they never import routes, services or repositories.',
      severity: 'error',
      from: { path: ADAPTERS },
      to: { path: '^src/modules/[^/]+/(routes|service|repository)' },
    },
    {
      name: 'oa-no-cross-module',
      comment:
        'OA-B1: a module does not reach into another module — share through modules/_shared, @devdigest/shared or a container facade.',
      severity: 'error',
      from: { path: '^src/modules/([^/]+)/' },
      to: { path: '^src/modules/[^/]+/', pathNot: ['^src/modules/$1/', '^src/modules/_shared/'] },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: ['node_modules/(?!.*)', '\\.test\\.ts$', '/test/'] },
    // Resolve node_modules through pnpm's symlinks so paths (and the baseline) don't carry versions.
    preserveSymlinks: true,
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.js', '.mjs', '.cjs', '.json'],
    },
  },
};
