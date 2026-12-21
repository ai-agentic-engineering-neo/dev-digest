/**
 * Onion Architecture import rules: dependencies point inward only.
 * The rings and the reasons are in .claude/skills/onion-architecture/SKILL.md.
 *
 * Violations that predate these rules are listed in
 * known-layer-violations.json. That list should only shrink, unless a rule is added.
 * After fixing one, run `pnpm check:layers:update`.
 */

// Every module file that isn't a route, a repository, the wiring or the transport helper.
const APPLICATION = {
	path: "^src/modules/[^/]+/",
	pathNot: [
		String.raw`/(routes|wiring)\.ts$`,
		String.raw`/repository(\.ts$|/)`,
		String.raw`^src/modules/_shared/context\.ts$`,
	],
};

// In package patterns, `^` also matches what dependency-cruiser can't resolve (ESM-only packages such as octokit).
const DATABASE = ["^src/db/", "(^|node_modules/)(drizzle-orm|postgres)(/|$)"];

const FRAMEWORK =
	"(^|node_modules/)(fastify|fastify-[^/]+|@fastify/[^/]+)(/|$)";

const SDKS =
	"(^|node_modules/)(octokit|@octokit/[^/]+|openai|@anthropic-ai/[^/]+|simple-git|@ast-grep/[^/]+|@vscode/ripgrep|js-tiktoken|dependency-cruiser)(/|$)";

const IO_BUILTINS = "^(node:)?(fs|fs/promises|child_process|net|http|https)$";

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
	forbidden: [
		{
			name: "domain-stays-pure",
			comment:
				"types.ts, helpers.ts and constants.ts are the domain ring: they must not import services or ports.",
			severity: "error",
			from: { path: String.raw`^src/modules/[^/]+/(types|helpers|constants)\.ts$` },
			// Repositories, routes and wiring are left out because the application rules already cover them.
			to: {
				path: "^src/modules/",
				pathNot: [
					String.raw`/(types|helpers|constants|schemas|routes|wiring)\.ts$`,
					String.raw`/repository(\.ts$|/)`,
				],
			},
		},
		{
			name: "engine-stays-pure",
			comment:
				"reviewer-core must not import server code (except shared contracts), the database or I/O.",
			severity: "error",
			from: { path: String.raw`^\.\./reviewer-core/src/` },
			to: {
				path: [
					"^src/(?!vendor/shared/)",
					"(^|node_modules/)(drizzle-orm|postgres|fastify|octokit|simple-git)(/|$)",
					IO_BUILTINS,
				],
			},
		},
		{
			name: "engine-sdk-only-in-llm",
			comment: "In reviewer-core, only src/llm/ may use a model SDK.",
			severity: "error",
			from: { path: String.raw`^\.\./reviewer-core/src/(?!llm/)` },
			to: { path: SDKS },
		},
		{
			name: "application-no-database",
			comment:
				"Queries and row types stay in the repository. Return a type the module owns.",
			severity: "error",
			from: APPLICATION,
			to: { path: DATABASE },
		},
		{
			name: "application-no-repository",
			comment:
				"Depend on the interface in ports.ts, not on the repository class.",
			severity: "error",
			from: APPLICATION,
			to: { path: String.raw`^src/modules/[^/]+/repository(\.ts$|/)` },
		},
		{
			name: "application-no-infrastructure",
			comment:
				"No frameworks, SDKs, adapters or I/O. Declare a port and let wiring.ts inject it.",
			severity: "error",
			from: APPLICATION,
			to: {
				path: [
					"^src/adapters/",
					String.raw`^src/platform/(jobs|sse|config|contained-read|prompts)\.ts$`,
					FRAMEWORK,
					SDKS,
					IO_BUILTINS,
				],
			},
		},
		{
			name: "application-no-composition-root",
			comment:
				"The container, wiring.ts and routes.ts sit further out. Inject the few ports the service needs.",
			severity: "error",
			from: APPLICATION,
			to: {
				path: [
					String.raw`^src/platform/container\.ts$`,
					String.raw`^src/modules/[^/]+/(routes|wiring)\.ts$`,
				],
			},
		},
		{
			name: "routes-no-data-access",
			comment:
				"A route calls a service. It never calls the database, a repository, an adapter or an SDK.",
			severity: "error",
			from: { path: String.raw`^src/modules/[^/]+/routes\.ts$` },
			to: {
				path: [
					...DATABASE,
					"^src/adapters/",
					String.raw`^src/modules/[^/]+/repository(\.ts$|/)`,
					SDKS,
				],
			},
		},
		{
			name: "repository-only-data-access",
			comment:
				"A repository implements a port with queries. Services, routes, adapters and the container are not its concern.",
			severity: "error",
			from: { path: String.raw`^src/modules/[^/]+/repository(\.ts$|/)` },
			to: {
				path: [
					String.raw`^src/modules/[^/]+/(service|routes|wiring)\.ts$`,
					"^src/adapters/",
					String.raw`^src/platform/container\.ts$`,
					FRAMEWORK,
					SDKS,
				],
			},
		},
		{
			name: "no-cross-module",
			comment:
				"Modules share through a port or _shared, not through each other's files.",
			severity: "error",
			from: { path: "^src/modules/([^/]+)/" },
			to: {
				path: "^src/modules/[^/]+/",
				pathNot: "^src/modules/($1|_shared)/",
			},
		},
		{
			name: "no-circular",
			comment:
				"Two files that import each other can't both be the inner one. Move the shared part further in.",
			severity: "error",
			from: {},
			to: { circular: true },
		},
		{
			name: "outer-code-no-modules",
			comment:
				"Adapters, db and platform code must not import modules or the container. Only the container may import modules.",
			severity: "error",
			from: {
				path: "^src/(adapters|db|platform)/",
				pathNot: String.raw`^src/platform/container\.ts$`,
			},
			to: { path: ["^src/modules/", String.raw`^src/platform/container\.ts$`] },
		},
	],
	options: {
		// Without this, `import type` edges are invisible and row types leak unnoticed.
		tsPreCompilationDeps: true,
		tsConfig: { fileName: "tsconfig.json" },
		doNotFollow: { path: "node_modules" },
		// Keeps package versions out of resolved paths, so a version bump doesn't break the baseline.
		preserveSymlinks: true,
	},
};
