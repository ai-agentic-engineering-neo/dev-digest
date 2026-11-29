/**
 * Onion Architecture import rules for server/src.
 * The rules are explained in .claude/skills/onion-architecture/SKILL.md.
 *
 * Run: `pnpm lint:arch`. Violations that already existed when a rule was added are stored in
 * .dependency-cruiser-known-violations.json and ignored (`--ignore-known`), so only NEW violations fail.
 * Regenerate that file only when you have FIXED old violations, never to hide new ones:
 *   pnpm exec depcruise src --config .dependency-cruiser.cjs --output-type baseline > .dependency-cruiser-known-violations.json
 *
 * The baseline stores package paths as node_modules/<pkg>/… (options.preserveSymlinks keeps pnpm's symlinks), so
 * it is the same with the isolated and the hoisted node-linker and does not change on a version bump. If a package
 * starts resolving to a different entry file, regenerate the baseline and check the diff only changes those paths.
 *
 * Note: dependency-cruiser is also a product dependency (repo-intel builds import graphs of indexed repos
 * with it in src/adapters/depgraph). This file is unrelated to that feature.
 */

/** Infrastructure npm packages: allowed only in the outer rings. */
const INFRA_PACKAGES =
  'node_modules/(fastify|@fastify|fastify-[^/]+|drizzle-orm|postgres|openai|@anthropic-ai|octokit|@octokit|simple-git|@vscode/ripgrep|@ast-grep|p-queue)/';

/** Files allowed to touch the database: repositories, the db folder itself, the job queue, the app's health check, and module composition. */
const DB_ALLOWED_FROM = [
  '^src/db/',
  '^src/modules/[^/]+/(repository\\.ts$|repository/|module\\.ts$)',
  '\\.repo\\.ts$',
  '^src/platform/(jobs|container)\\.ts$',
  '^src/app\\.ts$',
];

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'onion-domain-pure',
      severity: 'error',
      comment:
        'Domain ring (modules/<m>/domain.ts or domain/) depends on nothing outside the domain: only @devdigest/shared types, ' +
        '@devdigest/reviewer-core pure functions, platform/errors and other domain files.',
      from: { path: '^src/modules/[^/]+/domain(\\.ts$|/)' },
      to: {
        path: [
          INFRA_PACKAGES,
          '^src/(db|adapters)/',
          '^src/platform/(?!errors\\.ts$)',
          '^src/modules/[^/]+/(routes|service|repository|ports|module|application)(\\.ts$|/)',
        ],
      },
    },
    {
      name: 'onion-application-no-infra',
      severity: 'error',
      comment:
        'Application ring (service.ts, application/, ports.ts) talks to the outside only through ports. No DB, no Drizzle, no Fastify, ' +
        'no SDKs, no repository implementations, no routes, no Container. Receive dependencies through the constructor (see module.ts).',
      from: { path: '^src/modules/[^/]+/(service\\.ts$|ports\\.ts$|application/)' },
      to: {
        path: [
          INFRA_PACKAGES,
          '^src/db/',
          '^src/platform/container\\.ts$',
          '^src/modules/[^/]+/(routes|repository|module)(\\.ts$|/)',
          '\\.repo\\.ts$',
        ],
      },
    },
    {
      name: 'onion-application-adapters-type-only',
      severity: 'error',
      comment:
        'The application ring may import a port interface that lives next to its adapter (import type), never a concrete adapter.',
      from: { path: '^src/modules/[^/]+/(service\\.ts$|ports\\.ts$|application/)' },
      to: { path: '^src/adapters/', dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'onion-routes-no-persistence',
      severity: 'error',
      comment:
        'HTTP ring (routes.ts or routes/) validates, calls a use case and maps the result to a DTO. ' +
        'It never queries the database or a repository directly.',
      from: { path: '^src/modules/[^/]+/routes(\\.ts$|/)' },
      to: {
        path: ['^src/db/', 'node_modules/(drizzle-orm|postgres)/', '^src/modules/[^/]+/(repository\\.ts$|repository/)', '\\.repo\\.ts$'],
      },
    },
    {
      name: 'onion-db-only-in-repositories',
      severity: 'error',
      comment: 'Only repositories (and src/db, the job queue, composition) import src/db or drizzle-orm.',
      from: { pathNot: DB_ALLOWED_FROM },
      to: { path: ['^src/db/', 'node_modules/drizzle-orm/'] },
    },
    {
      name: 'onion-adapters-not-modules',
      severity: 'error',
      comment: 'Adapters implement ports for any feature; they never import a feature module.',
      from: { path: '^src/adapters/' },
      to: { path: '^src/modules/' },
    },
    {
      name: 'onion-platform-not-modules',
      severity: 'error',
      comment:
        'platform/ is cross-cutting infrastructure. It must not import feature modules: wire modules in app.ts or modules/<m>/module.ts.',
      from: { path: '^src/platform/' },
      to: { path: '^src/modules/' },
    },
    {
      name: 'onion-db-not-upward',
      severity: 'error',
      comment: 'src/db (schema, client, migrations) is the innermost infrastructure; it does not import modules, adapters or platform.',
      from: { path: '^src/db/' },
      to: { path: '^src/(modules|adapters|platform)/' },
    },
    {
      name: 'onion-cross-module-via-index',
      severity: 'warn',
      comment:
        "A module uses another module only through that module's public index.ts (see modules/repo-intel/index.ts), never its internals.",
      from: { path: '^src/modules/([^/]+)/' },
      to: { path: '^src/modules/', pathNot: ['^src/modules/$1/', '^src/modules/_shared/', '^src/modules/[^/]+/index\\.ts$'] },
    },
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular imports break the one-way dependency rule.',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: ['node_modules', '^\\.\\./reviewer-core'] },
    exclude: { path: ['^src/db/migrations/', '\\.test\\.ts$'] },
    tsPreCompilationDeps: true,
    // Keep pnpm's symlinks (node_modules/<pkg>) instead of resolving them to
    // node_modules/.pnpm/<pkg>@<version>_<peers>/…, so module paths, and the
    // baseline, are the same with the isolated and the hoisted node-linker
    // (server/.npmrc sets hoisted, local installs are often isolated).
    preserveSymlinks: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types', 'typings'],
    },
  },
};
