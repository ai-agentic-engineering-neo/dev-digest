import * as t from '../../src/db/schema.js';
import type { PgFixture } from './pg.js';

type Db = PgFixture['handle']['db'];

let seq = 0;

/** A second workspace (the "foreign tenant") the default-workspace requests must never reach. */
export async function createWorkspace(db: Db, name = `foreign-${seq++}`) {
  const [ws] = await db.insert(t.workspaces).values({ name }).returning();
  return ws!;
}

export async function createPr(
  db: Db,
  workspaceId: string,
  opts: { headSha?: string; filesHeadSha?: string | null; files?: Array<{ path: string; additions?: number; deletions?: number; patch?: string | null }> } = {},
) {
  const name = `repo-${seq++}`;
  const [repo] = await db
    .insert(t.repos)
    .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
    .returning();
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId: repo!.id,
      number: 1,
      title: 'PR',
      author: 'ada',
      branch: 'feat',
      base: 'main',
      headSha: opts.headSha ?? 'head-1',
      filesHeadSha: opts.filesHeadSha === undefined ? null : opts.filesHeadSha,
    })
    .returning();
  const files = opts.files ?? [];
  if (files.length > 0) {
    await db.insert(t.prFiles).values(
      files.map((f) => ({
        prId: pr!.id,
        path: f.path,
        additions: f.additions ?? 1,
        deletions: f.deletions ?? 0,
        patch: f.patch ?? null,
      })),
    );
  }
  return { repo: repo!, pr: pr! };
}

export async function createReviewWithFindings(
  db: Db,
  args: {
    workspaceId: string;
    prId: string;
    agentId: string | null;
    headSha: string | null;
    createdAt?: Date;
    kind?: 'review' | 'summary';
    findings: Array<{
      file: string;
      startLine: number;
      acceptedAt?: Date | null;
      dismissedAt?: Date | null;
    }>;
  },
) {
  const [review] = await db
    .insert(t.reviews)
    .values({
      workspaceId: args.workspaceId,
      prId: args.prId,
      agentId: args.agentId,
      kind: args.kind ?? 'review',
      headSha: args.headSha,
      ...(args.createdAt ? { createdAt: args.createdAt } : {}),
    })
    .returning();
  const rows =
    args.findings.length === 0
      ? []
      : await db
          .insert(t.findings)
          .values(
            args.findings.map((f) => ({
              reviewId: review!.id,
              file: f.file,
              startLine: f.startLine,
              endLine: f.startLine,
              severity: 'WARNING',
              category: 'bug',
              title: 'T',
              rationale: 'R',
              confidence: 0.9,
              acceptedAt: f.acceptedAt ?? null,
              dismissedAt: f.dismissedAt ?? null,
            })),
          )
          .returning();
  return { review: review!, findings: rows };
}
