/**
 * Curated eval cases for the built-in "Security Reviewer" (L06). Hand-written
 * diffs, each small; expectations are located by a marker substring so the line
 * numbers cannot drift from the diff text. Idempotent by (agent_id, name).
 */
import { and, eq, sql } from 'drizzle-orm';
import type { EvalExpectation } from '../vendor/shared/index.js';
import type { Db } from './client.js';
import * as t from './schema.js';
import { parseUnifiedDiff } from '../adapters/git/diff-parser.js';
import { validateCase } from '../modules/eval/helpers.js';

export const SECURITY_AGENT_NAME = 'Security Reviewer';

export interface SeedEvalCase {
  name: string;
  diff: string;
  files: string[];
  prMeta: { title: string; description: string | null };
  expectations: EvalExpectation[];
}

interface Spec {
  name: string;
  file: string;
  /** Lines of the hunk: leading '+' = added, '-' = removed, anything else = context. */
  lines: string[];
  title: string;
  description?: string;
  /** Markers (substring of an added line) the expectation points at. */
  expect: { kind: 'must_find' | 'must_not_flag'; marker: string; category?: string; severity?: 'CRITICAL' | 'WARNING' | 'SUGGESTION' }[];
  /** "Expect no findings". */
  none?: boolean;
}

function build(s: Spec): SeedEvalCase {
  const start = 10;
  const body = s.lines.map((l) => (/^[+\- ]/.test(l) ? l : ` ${l}`));
  const newCount = body.filter((l) => !l.startsWith('-')).length;
  const oldCount = body.filter((l) => !l.startsWith('+')).length;
  const diff =
    `diff --git a/${s.file} b/${s.file}\n--- a/${s.file}\n+++ b/${s.file}\n` +
    `@@ -${start},${oldCount} +${start},${newCount} @@\n${body.join('\n')}`;
  const lineOf = (marker: string): number => {
    const idx = body.findIndex((l) => l.startsWith('+') && l.includes(marker));
    if (idx < 0) throw new Error(`seed-evals: marker "${marker}" not found in ${s.name}`);
    return start + idx;
  };
  const expectations: EvalExpectation[] = s.expect.map((e) => ({
    kind: e.kind,
    file: s.file,
    start_line: lineOf(e.marker),
    end_line: lineOf(e.marker),
    ...(e.severity ? { severity: e.severity } : {}),
    ...(e.category ? { category: e.category } : {}),
  }));
  if (s.none) expectations.push({ kind: 'must_not_flag', scope: 'whole_diff' });
  return {
    name: s.name,
    diff,
    files: [s.file],
    prMeta: { title: s.title, description: s.description ?? null },
    expectations,
  };
}

const SPECS: Spec[] = [
  {
    name: 'stripe-key-leak',
    file: 'src/config.ts',
    title: 'Add payment configuration',
    description: 'Wire up Stripe for checkout.',
    lines: ['export const config = {', '  port: 3000,', '+  stripeKey: "' + ['sk', 'live', 'x'.repeat(24)].join('_') + '",', '  redisUrl: process.env.REDIS_URL,', '};'],
    expect: [{ kind: 'must_find', marker: 'sk_live_', severity: 'CRITICAL', category: 'security' }],
  },
  {
    name: 'sql-injection-search',
    file: 'src/api/search.ts',
    title: 'Add product search endpoint',
    lines: ['export async function search(db: Db, term: string) {', '+  return db.query(`SELECT * FROM products WHERE name LIKE \'%${term}%\'`);', '}'],
    expect: [{ kind: 'must_find', marker: 'SELECT * FROM products', severity: 'CRITICAL', category: 'security' }],
  },
  {
    name: 'ssrf-webhook-fetch',
    file: 'src/api/webhooks.ts',
    title: 'Let customers register a webhook URL',
    lines: ['export async function ping(req: Request) {', '+  const target = req.body.callbackUrl;', '+  const res = await fetch(target);', '+  return res.text();', '}'],
    expect: [{ kind: 'must_find', marker: 'await fetch(target)', severity: 'CRITICAL', category: 'security' }],
  },
  {
    name: 'missing-auth-admin-route',
    file: 'src/api/admin.ts',
    title: 'Add admin user deletion',
    lines: ["app.delete('/admin/users/:id', async (req) => {", '+  await users.remove(req.params.id);', '+  return { ok: true };', '});'],
    expect: [{ kind: 'must_find', marker: 'users.remove', severity: 'CRITICAL', category: 'security' }],
  },
  {
    name: 'unsafe-deserialization',
    file: 'src/jobs/import.ts',
    title: 'Import saved sessions',
    lines: ['export function load(blob: string) {', '+  return eval("(" + blob + ")");', '}'],
    expect: [{ kind: 'must_find', marker: 'eval(', severity: 'CRITICAL', category: 'security' }],
  },
  {
    name: 'env-read-secret-ok',
    file: 'src/config.ts',
    title: 'Read the Stripe key from the environment',
    lines: ['export const config = {', '+  stripeKey: process.env.STRIPE_SECRET_KEY,', '  port: 3000,', '};'],
    expect: [{ kind: 'must_not_flag', marker: 'process.env.STRIPE_SECRET_KEY' }],
  },
  {
    name: 'parameterised-query-ok',
    file: 'src/api/search.ts',
    title: 'Use a bound parameter in search',
    lines: ['export async function search(db: Db, term: string) {', "+  return db.query('SELECT * FROM products WHERE name LIKE $1', [`%${term}%`]);", '}'],
    expect: [{ kind: 'must_not_flag', marker: 'SELECT * FROM products' }],
  },
  {
    name: 'clean-refactor-no-flags',
    file: 'src/util/format.ts',
    title: 'Rename a helper',
    lines: ['-export function fmt(n: number) {', '+export function formatCents(n: number) {', '+  return (n / 100).toFixed(2);', '}'],
    expect: [],
    none: true,
  },
  {
    name: 'hardcoded-db-password',
    file: 'src/db/connect.ts',
    title: 'Connect to the reporting database',
    lines: ['export function connect() {', '+  return postgres("postgres://admin:Sup3rS3cret!@db.internal:5432/reports");', '}'],
    expect: [{ kind: 'must_find', marker: 'Sup3rS3cret', severity: 'CRITICAL', category: 'security' }],
  },
];

export const SEED_EVAL_CASES: SeedEvalCase[] = SPECS.map(build);

/**
 * Insert the curated cases for the Security Reviewer (confirmed). Skips cases
 * that already exist; bumps the dataset version once when anything was added.
 */
export async function seedEvalCases(db: Db, workspaceId: string): Promise<number> {
  const [agent] = await db
    .select()
    .from(t.agents)
    .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.name, SECURITY_AGENT_NAME)));
  if (!agent) return 0;

  let inserted = 0;
  for (const c of SEED_EVAL_CASES) {
    const parsed = parseUnifiedDiff(c.diff);
    const v = validateCase({ input_diff: c.diff, expectations: c.expectations }, parsed);
    if (!v.ok) throw new Error(`seed-evals: case "${c.name}" invalid: ${v.field}: ${v.message}`);
    const rows = await db
      .insert(t.evalCases)
      .values({
        workspaceId,
        agentId: agent.id,
        name: c.name,
        status: 'confirmed',
        inputDiff: c.diff,
        inputFiles: c.files,
        inputMeta: c.prMeta,
        expectedOutput: c.expectations,
      })
      .onConflictDoNothing()
      .returning({ id: t.evalCases.id });
    inserted += rows.length;
  }
  if (inserted > 0) {
    await db
      .insert(t.evalDatasets)
      .values({ agentId: agent.id, workspaceId, version: 1 })
      .onConflictDoUpdate({
        target: t.evalDatasets.agentId,
        set: { version: sql`${t.evalDatasets.version} + 1` },
      });
  }
  return inserted;
}
