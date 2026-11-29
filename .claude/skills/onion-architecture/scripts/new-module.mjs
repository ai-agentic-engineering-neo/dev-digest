#!/usr/bin/env node
/**
 * Scaffold an onion-layout backend module in server/ (same shape as modules/pulls).
 *
 *   node .claude/skills/onion-architecture/scripts/new-module.mjs <name> --table <schemaExport> [--dry-run]
 *
 *   <name>     kebab-case module name, e.g. `skills`, `eval-runs`
 *   --table    the Drizzle table export in src/db/schema the repository reads, e.g. `skills`
 *
 * Creates server/src/modules/<name>/{types,constants,helpers,ports,repository,service,routes}.ts
 * and server/test/<name>-service.test.ts, wires a `container.<camel>` getter in the
 * composition root and registers the plugin in modules/index.ts (at the
 * `onion:*` markers). The result type-checks, passes depcruise and its test.
 * Then replace the TODOs with the real use cases.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const server = resolve(here, '../../../../server');

function fail(msg) {
  console.error(`new-module: ${msg}`);
  process.exit(1);
}

const args = process.argv.slice(2);
const name = args.find((a) => !a.startsWith('--'));
const tableIdx = args.indexOf('--table');
const table = tableIdx >= 0 ? args[tableIdx + 1] : undefined;
const dryRun = args.includes('--dry-run');

if (!name || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) fail('usage: new-module.mjs <kebab-name> --table <schemaExport> [--dry-run]');
if (!table || !/^[a-zA-Z][a-zA-Z0-9]*$/.test(table)) fail('--table <schemaExport> is required (a table export from src/db/schema)');

const camel = name.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
const pascal = camel[0].toUpperCase() + camel.slice(1);
const modDir = join(server, 'src/modules', name);
if (existsSync(modDir)) fail(`src/modules/${name} already exists`);

// Find the table definition to know whether it is workspace-scoped.
const schemaDir = join(server, 'src/db/schema');
let tableSrc;
for (const f of readdirSync(schemaDir)) {
  const src = readFileSync(join(schemaDir, f), 'utf8');
  const at = src.indexOf(`export const ${table} = pgTable(`);
  if (at >= 0) {
    const next = src.indexOf('export const ', at + 1);
    tableSrc = src.slice(at, next < 0 ? undefined : next);
    break;
  }
}
if (!tableSrc) fail(`no \`export const ${table} = pgTable(\` found in src/db/schema`);
if (!/\bid:\s*uuid\(/.test(tableSrc)) fail(`table ${table} has no uuid \`id\` column; adapt the generated repository by hand`);
const scoped = /\bworkspaceId:/.test(tableSrc);

const where = scoped
  ? `and(eq(t.${table}.workspaceId, workspaceId), eq(t.${table}.id, id))`
  : `eq(t.${table}.id, id)`;
const drizzleImport = scoped ? `import { and, eq } from 'drizzle-orm';` : `import { eq } from 'drizzle-orm';`;

const files = {
  [`src/modules/${name}/types.ts`]: `/**
 * ${name} — domain types. The repository maps DB rows into these so no Drizzle
 * type leaves infrastructure (OA-D2).
 */

/** Domain view of one \`${table}\` row. TODO: add the fields the use cases need. */
export interface ${pascal}Record {
  id: string;
}

/**
 * API shape. TODO: once the client consumes it, move it to @devdigest/shared
 * (both vendored copies) as a Zod contract and import it from there (OA-D2).
 */
export interface ${pascal}Dto {
  id: string;
}

/** Logging port (Fastify's pino satisfies it). */
export interface ${pascal}Logger {
  warn: (obj: unknown, msg?: string) => void;
}
`,
  [`src/modules/${name}/constants.ts`]: `/**
 * ${name} — named literals (thresholds, job kinds, defaults). UPPER_SNAKE + JSDoc.
 * TODO: delete this file if the module needs none.
 */
export {};
`,
  [`src/modules/${name}/helpers.ts`]: `import type { ${pascal}Dto, ${pascal}Record } from './types.js';

/**
 * ${name} — pure domain functions (OA-D1). No I/O, no framework, no ORM; time
 * and ids arrive as parameters. Unit-test these without mocks.
 */
export function to${pascal}Dto(record: ${pascal}Record): ${pascal}Dto {
  return { id: record.id };
}
`,
  [`src/modules/${name}/ports.ts`]: `import type { TxHandle } from '../../platform/unit-of-work.js';
import type { ${pascal}Record } from './types.js';

/**
 * Persistence port for the ${name} use cases. \`${pascal}Repository\` implements it;
 * hermetic service tests pass an in-memory fake.
 */
export interface ${pascal}Store {
  findById(workspaceId: string, id: string, tx?: TxHandle): Promise<${pascal}Record | undefined>;
}
`,
  [`src/modules/${name}/repository.ts`]: `${drizzleImport}
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import { executor } from '../../db/tx.js';
import type { TxHandle } from '../../platform/unit-of-work.js';
import type { ${pascal}Store } from './ports.js';
import type { ${pascal}Record } from './types.js';

type ${pascal}Row = typeof t.${table}.$inferSelect;

/** Row → domain record. The row type stops here (OA-R2). */
function to${pascal}Record(row: ${pascal}Row): ${pascal}Record {
  return { id: row.id };
}

/** ${name} — data access over \`${table}\`. Methods take an optional \`tx\` (OA-R3). */
export class ${pascal}Repository implements ${pascal}Store {
  constructor(private readonly db: Db) {}

  async findById(${scoped ? 'workspaceId' : '_workspaceId'}: string, id: string, tx?: TxHandle): Promise<${pascal}Record | undefined> {
    const [row] = await executor(this.db, tx)
      .select()
      .from(t.${table})
      .where(${where});
    return row ? to${pascal}Record(row) : undefined;
  }
}
`,
  [`src/modules/${name}/service.ts`]: `import { NotFoundError } from '../../platform/errors.js';
import type { UnitOfWork } from '../../platform/unit-of-work.js';
import type { ${pascal}Store } from './ports.js';
import type { ${pascal}Dto, ${pascal}Logger } from './types.js';
import { to${pascal}Dto } from './helpers.js';

/** Collaborators, injected by the composition root (OA-A2). */
export interface ${pascal}ServiceDeps {
  store: ${pascal}Store;
  uow: UnitOfWork;
  log: ${pascal}Logger;
}

/**
 * ${name} — application service. One public method per use case (OA-A1):
 * load through ports, call domain helpers, persist inside \`uow.run\` when a use
 * case writes more than once (OA-A3), return DTOs, throw AppError subclasses.
 */
export class ${pascal}Service {
  constructor(private readonly deps: ${pascal}ServiceDeps) {}

  async get(workspaceId: string, id: string): Promise<${pascal}Dto> {
    const record = await this.deps.store.findById(workspaceId, id);
    if (!record) throw new NotFoundError('${pascal} not found');
    return to${pascal}Dto(record);
  }
}
`,
  [`src/modules/${name}/routes.ts`]: `import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * ${name} module — transport only (OA-F1): Zod params/body from
 * @devdigest/shared, getContext(), one service call, status code.
 *   GET /${name}/:id → one ${name} record
 * The service is wired in the composition root (\`container.${camel}\`).
 */
export default async function ${camel}Routes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = container.${camel};

  app.get('/${name}/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.get(workspaceId, req.params.id);
  });
}
`,
  [`test/${name}-service.test.ts`]: `/**
 * ${pascal}Service — hermetic application-layer test (OA-T1): in-memory store +
 * MockUnitOfWork. No DB, no network. Repository SQL belongs in a *.it.test.ts.
 */
import { describe, it, expect } from 'vitest';
import { MockUnitOfWork } from '../src/adapters/mocks.js';
import { NotFoundError } from '../src/platform/errors.js';
import { ${pascal}Service } from '../src/modules/${name}/service.js';
import type { ${pascal}Store } from '../src/modules/${name}/ports.js';
import type { ${pascal}Record } from '../src/modules/${name}/types.js';

class Fake${pascal}Store implements ${pascal}Store {
  records = new Map<string, ${pascal}Record>();
  async findById(_workspaceId: string, id: string) {
    return this.records.get(id);
  }
}

function make() {
  const store = new Fake${pascal}Store();
  const service = new ${pascal}Service({ store, uow: new MockUnitOfWork(), log: { warn: () => {} } });
  return { service, store };
}

describe('${pascal}Service', () => {
  it('get returns the DTO', async () => {
    const { service, store } = make();
    store.records.set('a', { id: 'a' });
    expect(await service.get('ws', 'a')).toEqual({ id: 'a' });
  });

  it('get throws NotFoundError for an unknown id', async () => {
    const { service } = make();
    await expect(service.get('ws', 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });
});
`,
};

// ---- wiring at the onion:* markers ------------------------------------------
function insertAbove(src, marker, text, file) {
  const i = src.indexOf(marker);
  if (i < 0) fail(`marker "${marker}" not found in ${file}`);
  const lineStart = src.lastIndexOf('\n', i) + 1;
  return src.slice(0, lineStart) + text + src.slice(lineStart);
}

const containerPath = join(server, 'src/platform/container.ts');
let container = readFileSync(containerPath, 'utf8');
container = insertAbove(
  container,
  '// onion:module-imports',
  `import { ${pascal}Repository } from '../modules/${name}/repository.js';\nimport { ${pascal}Service } from '../modules/${name}/service.js';\n`,
  'container.ts',
);
container = insertAbove(container, '// onion:module-fields', `  private _${camel}?: ${pascal}Service;\n`, 'container.ts');
container = insertAbove(
  container,
  '// onion:module-getters',
  `  /** ${name} use cases, wired in the composition root (OA-C1). */
  get ${camel}(): ${pascal}Service {
    return (this._${camel} ??= new ${pascal}Service({
      store: new ${pascal}Repository(this.db),
      uow: this.uow,
      log: this.log,
    }));
  }

`,
  'container.ts',
);

const indexPath = join(server, 'src/modules/index.ts');
let index = readFileSync(indexPath, 'utf8');
index = insertAbove(index, '// onion:module-imports', `import ${camel} from './${name}/routes.js';\n`, 'modules/index.ts');
index = insertAbove(index, '// onion:module-entries', `  ${camel},\n`, 'modules/index.ts');

if (dryRun) {
  console.log(`would create:\n  ${Object.keys(files).join('\n  ')}\nwould edit:\n  src/platform/container.ts\n  src/modules/index.ts`);
  process.exit(0);
}

mkdirSync(modDir, { recursive: true });
for (const [rel, content] of Object.entries(files)) {
  const abs = join(server, rel);
  if (existsSync(abs)) fail(`${rel} already exists`);
  writeFileSync(abs, content);
}
writeFileSync(containerPath, container);
writeFileSync(indexPath, index);

console.log(`✓ module ${name} (table ${table}${scoped ? ', workspace-scoped' : ', NOT workspace-scoped'})`);
for (const rel of Object.keys(files)) console.log(`  + server/${rel}`);
console.log('  ~ server/src/platform/container.ts (container.' + camel + ')');
console.log('  ~ server/src/modules/index.ts');
console.log(`
Next (inside server/):
  1. Replace the TODOs: real fields in types.ts, real use cases in service.ts, real queries in repository.ts.
  2. pnpm typecheck && pnpm exec vitest run test/${name}-service.test.ts
  3. Add a ${name}.it.test.ts for the repository/routes (real Postgres).
  4. Run the depcruise architecture check (see references/enforcement.md).`);
