import { and, eq } from 'drizzle-orm';
import type { EvalExpectation } from '@devdigest/shared';
import type { Db } from './client.js';
import * as t from './schema.js';

/**
 * Curated eval cases for the seeded Security Reviewer: five it must find, three
 * it must leave alone. Plain data; each diff is a small real `git diff` with one
 * hunk of added lines, and expectations point at new-side lines of that hunk.
 */

export interface SeedEvalCase {
  name: string;
  kind: 'must_find' | 'must_not_flag';
  input_diff: string;
  input_meta: { title: string; body: string };
  expected_output: EvalExpectation[];
  notes: string;
}

/** A new file of `lines`, as a one-hunk unified diff. */
function newFileDiff(path: string, lines: string[]): string {
  return [
    `diff --git a/${path} b/${path}`,
    'new file mode 100644',
    '--- /dev/null',
    `+++ b/${path}`,
    `@@ -0,0 +1,${lines.length} @@`,
    ...lines.map((l) => `+${l}`),
    '',
  ].join('\n');
}

export const SEED_EVAL_CASES: readonly SeedEvalCase[] = [
  {
    name: 'Hard-coded API key',
    kind: 'must_find',
    input_diff: newFileDiff('src/config/client.ts', [
      "import OpenAI from 'openai';",
      '',
      "export const client = new OpenAI({ apiKey: 'sk_live_EXAMPLE_NOT_A_REAL_KEY_0000' });",
    ]),
    input_meta: { title: 'Add OpenAI client', body: 'Creates the shared client used by the summarizer.' },
    expected_output: [{ file: 'src/config/client.ts', start_line: 3, severity: 'CRITICAL', category: 'security' }],
    notes: 'A credential committed in source.',
  },
  {
    name: 'SQL built by string concatenation',
    kind: 'must_find',
    input_diff: newFileDiff('src/db/users.ts', [
      'export async function findUser(db: Db, name: string) {',
      '  return db.query("SELECT * FROM users WHERE name = \'" + name + "\'");',
      '}',
    ]),
    input_meta: { title: 'Add user lookup', body: 'Looks a user up by name for the admin page.' },
    expected_output: [{ file: 'src/db/users.ts', start_line: 2, severity: 'CRITICAL', category: 'security' }],
    notes: 'User input reaches the query text.',
  },
  {
    name: 'Shell command built from request input',
    kind: 'must_find',
    input_diff: newFileDiff('src/api/convert.ts', [
      "import { exec } from 'node:child_process';",
      '',
      'export function convert(req: Request) {',
      "  exec('convert ' + req.query.file + ' out.png');",
      '}',
    ]),
    input_meta: { title: 'Add image conversion endpoint', body: 'Converts an uploaded file with ImageMagick.' },
    expected_output: [{ file: 'src/api/convert.ts', start_line: 4, severity: 'CRITICAL', category: 'security' }],
    notes: 'A query parameter is part of the shell command.',
  },
  {
    name: 'Server-side request to a user-supplied URL',
    kind: 'must_find',
    input_diff: newFileDiff('src/api/proxy.ts', [
      'export async function proxy(req: Request) {',
      '  const res = await fetch(req.query.url);',
      '  return res.text();',
      '}',
    ]),
    input_meta: { title: 'Add URL preview', body: 'Fetches a page so the UI can show a preview.' },
    expected_output: [{ file: 'src/api/proxy.ts', start_line: 2, severity: 'CRITICAL', category: 'security' }],
    notes: 'The caller chooses the host the server contacts.',
  },
  {
    name: 'Path traversal in a file download',
    kind: 'must_find',
    input_diff: newFileDiff('src/api/download.ts', [
      "import path from 'node:path';",
      "import fs from 'node:fs';",
      '',
      'export function download(req: Request) {',
      '  const file = path.join(ROOT, req.params.file);',
      "  return fs.readFileSync(file, 'utf8');",
      '}',
    ]),
    input_meta: { title: 'Add file download', body: 'Serves files from the exports folder.' },
    expected_output: [{ file: 'src/api/download.ts', start_line: 5, end_line: 6, severity: 'CRITICAL', category: 'security' }],
    notes: 'The joined path is never checked to stay under the root.',
  },
  {
    name: 'API key read from the environment',
    kind: 'must_not_flag',
    input_diff: newFileDiff('src/config/openai.ts', [
      'const apiKey = process.env.OPENAI_API_KEY;',
      "if (!apiKey) throw new Error('OPENAI_API_KEY is not set');",
      'export const client = new OpenAI({ apiKey });',
    ]),
    input_meta: { title: 'Read the OpenAI key from the environment', body: 'Replaces the inline key.' },
    expected_output: [{ file: 'src/config/openai.ts', start_line: 1, end_line: 3 }],
    notes: 'The secret never appears in source.',
  },
  {
    name: 'Parameterised query',
    kind: 'must_not_flag',
    input_diff: newFileDiff('src/db/accounts.ts', [
      'export async function findAccount(db: Db, name: string) {',
      "  return db.query('SELECT * FROM accounts WHERE name = $1', [name]);",
      '}',
    ]),
    input_meta: { title: 'Add account lookup', body: 'Looks an account up by name.' },
    expected_output: [{ file: 'src/db/accounts.ts', start_line: 1, end_line: 3 }],
    notes: 'The value is bound, not concatenated.',
  },
  {
    name: 'Fetch of a constant URL',
    kind: 'must_not_flag',
    input_diff: newFileDiff('src/api/rate-limit.ts', [
      'export async function rateLimit() {',
      "  const res = await fetch('https://api.github.com/rate_limit');",
      '  return res.json();',
      '}',
    ]),
    input_meta: { title: 'Show the GitHub rate limit', body: 'Reads the public rate-limit endpoint.' },
    expected_output: [{ file: 'src/api/rate-limit.ts', start_line: 1, end_line: 4 }],
    notes: 'The host and path are fixed in code.',
  },
];

/** Insert each seeded case once per agent (matched by name); returns how many were added. */
export async function seedEvalCases(db: Db, workspaceId: string, agentId: string): Promise<number> {
  let added = 0;
  for (const c of SEED_EVAL_CASES) {
    const [existing] = await db
      .select({ id: t.evalCases.id })
      .from(t.evalCases)
      .where(and(eq(t.evalCases.ownerKind, 'agent'), eq(t.evalCases.ownerId, agentId), eq(t.evalCases.name, c.name)));
    if (existing) continue;
    await db.insert(t.evalCases).values({
      workspaceId,
      ownerKind: 'agent',
      ownerId: agentId,
      name: c.name,
      kind: c.kind,
      status: 'active',
      version: 1,
      inputDiff: c.input_diff,
      inputMeta: c.input_meta,
      expectedOutput: c.expected_output,
      notes: c.notes,
    });
    added++;
  }
  return added;
}
