import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { dockerAvailable } from './helpers/pg.js';

const MIGRATIONS = fileURLToPath(new URL('../src/db/migrations', import.meta.url));
const hasDocker = await dockerAvailable();

/** Migration 0012 adds the unique skill name; it must pass on a DB with duplicates. */
describe.skipIf(!hasDocker)('migration 0012: unique skill names', () => {
  let container: StartedPostgreSqlContainer;
  let sql: postgres.Sql;
  const before = mkdtempSync(join(tmpdir(), 'migrations-'));

  beforeAll(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:pg16').start();
    sql = postgres(container.getConnectionUri(), { max: 1 });
    await sql`CREATE EXTENSION IF NOT EXISTS vector`;
    // A copy of the migrations whose journal stops before 0012.
    cpSync(MIGRATIONS, before, { recursive: true });
    const journalPath = join(before, 'meta', '_journal.json');
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { idx: number }[] };
    journal.entries = journal.entries.filter((e) => e.idx < 12);
    writeFileSync(journalPath, JSON.stringify(journal));
    await migrate(drizzle(sql), { migrationsFolder: before });
  }, 120_000);

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    await container?.stop();
    rmSync(before, { recursive: true, force: true });
  });

  it('renames the later duplicates to free names and keeps the oldest', async () => {
    const [a] = await sql`INSERT INTO workspaces (name) VALUES ('a') RETURNING id`;
    const [b] = await sql`INSERT INTO workspaces (name) VALUES ('b') RETURNING id`;
    const long = 'x'.repeat(80);
    const rows: [string, string, string][] = [
      [a!.id, 'dup', '2026-01-01'],
      [a!.id, 'dup', '2026-01-02'],
      [a!.id, 'dup', '2026-01-03'],
      [a!.id, 'dup-2', '2026-01-04'],
      [a!.id, long, '2026-01-05'],
      [a!.id, long, '2026-01-06'],
      [b!.id, 'dup', '2026-01-07'],
    ];
    for (const [workspaceId, name, createdAt] of rows) {
      await sql`INSERT INTO skills (workspace_id, name, description, type, source, body, created_at)
        VALUES (${workspaceId}, ${name}, '', 'custom', 'manual', 'b', ${createdAt})`;
    }

    await migrate(drizzle(sql), { migrationsFolder: MIGRATIONS });

    const names = await sql`SELECT name FROM skills ORDER BY created_at`;
    expect(names.map((r) => r.name)).toEqual([
      'dup',
      'dup-3',
      'dup-4',
      'dup-2',
      long,
      `${'x'.repeat(78)}-2`,
      'dup',
    ]);
    await expect(
      sql`INSERT INTO skills (workspace_id, name, description, type, source, body)
        VALUES (${a!.id}, 'dup', '', 'custom', 'manual', 'b')`,
    ).rejects.toMatchObject({ code: '23505', constraint_name: 'skills_ws_name_uq' });
  });
});
