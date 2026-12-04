import { and, asc, eq } from 'drizzle-orm';
import type { IntentConfidence, IntentSource } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type {
  IntentPullContext,
  IntentPullsPort,
  IntentRepositoryPort,
  NewStoredIntent,
  StoredIntent,
} from './types.js';

type Row = typeof t.prIntent.$inferSelect;

const CONFIDENCE = new Set<string>(['high', 'medium', 'low']);

function toStored(r: Row): StoredIntent {
  return {
    prId: r.prId,
    intent: r.intent,
    inScope: r.inScope,
    outOfScope: r.outOfScope,
    riskAreas: r.riskAreas,
    sources: r.sources as IntentSource[],
    confidence: r.confidence && CONFIDENCE.has(r.confidence) ? (r.confidence as IntentConfidence) : null,
    confidenceScore: r.confidenceScore,
    headSha: r.headSha,
    inputsHash: r.inputsHash,
    provider: r.provider,
    model: r.model,
    tokensIn: r.tokensIn,
    tokensOut: r.tokensOut,
    costUsd: r.costUsd,
    derivedAt: r.derivedAt,
  };
}

/** The ONLY place that touches `pr_intent`. */
export class IntentRepository implements IntentRepositoryPort {
  constructor(private db: Db) {}

  async get(prId: string): Promise<StoredIntent | undefined> {
    const [row] = await this.db.select().from(t.prIntent).where(eq(t.prIntent.prId, prId));
    return row ? toStored(row) : undefined;
  }

  async upsert(r: NewStoredIntent): Promise<StoredIntent> {
    const values = {
      intent: r.intent,
      inScope: r.inScope,
      outOfScope: r.outOfScope,
      riskAreas: r.riskAreas,
      sources: r.sources,
      confidence: r.confidence,
      confidenceScore: r.confidenceScore,
      headSha: r.headSha,
      inputsHash: r.inputsHash,
      provider: r.provider,
      model: r.model,
      tokensIn: r.tokensIn,
      tokensOut: r.tokensOut,
      costUsd: r.costUsd,
      derivedAt: new Date(),
    };
    const [row] = await this.db
      .insert(t.prIntent)
      .values({ prId: r.prId, ...values })
      .onConflictDoUpdate({ target: t.prIntent.prId, set: values })
      .returning();
    return toStored(row!);
  }
}

/**
 * Read-only, workspace-scoped loader of what the derivation needs from a PR:
 * the PR row, its repo, commit messages and changed files (with patches).
 */
export class IntentPullsReader implements IntentPullsPort {
  constructor(private db: Db) {}

  async headSha(workspaceId: string, prId: string): Promise<string | undefined> {
    const [row] = await this.db
      .select({ headSha: t.pullRequests.headSha })
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    return row?.headSha;
  }

  async load(workspaceId: string, prId: string): Promise<IntentPullContext | undefined> {
    const [row] = await this.db
      .select({ pull: t.pullRequests, repo: t.repos })
      .from(t.pullRequests)
      .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    if (!row) return undefined;
    const [commits, files] = await Promise.all([
      this.db
        .select({ message: t.prCommits.message })
        .from(t.prCommits)
        .where(eq(t.prCommits.prId, prId))
        .orderBy(asc(t.prCommits.committedAt)),
      this.db
        .select({
          path: t.prFiles.path,
          additions: t.prFiles.additions,
          deletions: t.prFiles.deletions,
          patch: t.prFiles.patch,
        })
        .from(t.prFiles)
        .where(eq(t.prFiles.prId, prId)),
    ]);
    const { pull, repo } = row;
    return {
      pull: {
        id: pull.id,
        number: pull.number,
        title: pull.title,
        body: pull.body,
        branch: pull.branch,
        base: pull.base,
        headSha: pull.headSha,
      },
      repo: { ref: { owner: repo.owner, name: repo.name }, fullName: repo.fullName },
      commits: commits.map((c) => c.message),
      files,
    };
  }
}
