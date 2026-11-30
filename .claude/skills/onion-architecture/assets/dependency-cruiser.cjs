/**
 * Onion Architecture rules for server/ (+ reviewer-core/ reached through the tsconfig alias).
 * Source of truth: .claude/skills/onion-architecture/rules/enforcement.md
 *
 * Install:  cp .claude/skills/onion-architecture/assets/dependency-cruiser.cjs server/.dependency-cruiser.cjs
 * Run from server/ (paths below are relative to it):
 *   npx depcruise src --ignore-known --output-type err-long
 *
 * Paths are regexes, not globs. `node_modules/<pkg>/` matches both pnpm
 * (node_modules/.pnpm/<pkg>@x/node_modules/<pkg>/) and npm layouts.
 */
const ROUTES = '^src/modules/[^/]+/routes[.]ts$';
const REPOSITORY = '/repository([.]ts$|/)';
const REPO_INTEL = '^src/modules/repo-intel/'; // starter infra, "do not touch" (server/AGENTS.md)
const DELIVERY_GLUE = '^src/modules/(index[.]ts$|_shared/)'; // plugin registry + request context: Fastify-side
const DRIZZLE = 'node_modules/drizzle-orm/';
const FASTIFY = 'node_modules/(fastify|@fastify/|fastify-[^/]+)/';
const IO_LIBS = 'node_modules/(drizzle-orm|postgres|octokit|@octokit/[^/]+|simple-git|openai|@anthropic-ai/[^/]+|@vscode/ripgrep|@ast-grep/[^/]+|dependency-cruiser)/';

module.exports = {
  forbidden: [
    {
      name: 'routes-no-drizzle',
      comment:
        'Delivery ring: routes.ts parses input (zod) and calls a service or the module repository. ' +
        'Move this query into modules/<name>/repository.ts and return a DTO. See rules/fastify-routes.md.',
      severity: 'error',
      from: { path: ROUTES },
      to: { path: `${DRIZZLE}|^src/db/` },
    },
    {
      name: 'application-no-infrastructure',
      comment:
        'Application/domain ring (service, helpers, executors…) must not touch Drizzle, db/schema, Fastify or ' +
        'concrete adapters. Queries go to the repository; row shapes come from db/rows.ts; adapters come from ' +
        'container as ports. See rules/layers.md.',
      severity: 'error',
      from: { path: '^src/modules/', pathNot: `${ROUTES}|${REPOSITORY}|${REPO_INTEL}|${DELIVERY_GLUE}` },
      to: { path: `${DRIZZLE}|${FASTIFY}|^src/db/(?!rows[.]ts$)|^src/adapters/` },
    },
    {
      name: 'no-cross-module-repository',
      comment:
        "A module never imports another module's repository. Use container.<name>Repo (composition root). " +
        'See rules/layers.md.',
      severity: 'error',
      from: { path: '^src/modules/([^/]+)/' },
      to: { path: `^src/modules/[^/]+${REPOSITORY}`, pathNot: '^src/modules/$1/' },
    },
    {
      name: 'adapters-point-inward',
      comment:
        'Adapters implement ports from @devdigest/shared and must not depend on feature modules. ' +
        '(adapter → db/ is fine: both are infrastructure.) Move shared constants inward. See rules/ports-adapters.md.',
      severity: 'error',
      from: { path: '^src/adapters/' },
      to: { path: '^src/modules/' },
    },
    {
      name: 'contracts-are-pure',
      comment:
        '@devdigest/shared (vendor/shared) is the innermost ring: types, zod schemas, port interfaces. ' +
        'Only zod and itself. See rules/domain-core.md.',
      severity: 'error',
      from: { path: '^src/vendor/shared/' },
      to: { pathNot: '^src/vendor/shared/|node_modules/zod/' },
    },
    {
      name: 'reviewer-core-is-pure',
      comment:
        'reviewer-core is the domain engine: diff in, findings out. No server code, no DB, no HTTP, no SDKs. ' +
        'Put I/O in server/src/adapters and pass data in. See rules/domain-core.md.',
      severity: 'error',
      from: { path: '^[.][.]/reviewer-core/src/' },
      to: { path: `^src/(?!vendor/shared/)|${IO_LIBS}|${FASTIFY}` },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true, // type-only imports couple layers too (e.g. `import type { AgentRow }`)
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: { exportsFields: ['exports'], conditionNames: ['import', 'require', 'node', 'default'] },
  },
};
