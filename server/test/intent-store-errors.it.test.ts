/**
 * A failed `pr_intent` write on the HTTP routes reaches the global error handler,
 * which logs the error: neither the model answer nor author content may be in it.
 */
import { inspect } from 'node:util';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitHubClient, MockLLMProvider, MockSecretsProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const d = (await dockerAvailable()) ? describe : describe.skip;

d('intent routes: a failed write', () => {
  let pg: PgFixture;
  let prId: string;

  beforeAll(async () => {
    pg = await startPg();
    const { db } = pg.handle;
    await seed(db);
    const [ws] = await db.select().from(t.workspaces);
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'acme', name: 'logs', fullName: 'acme/logs' })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId: ws!.id,
        repoId: repo!.id,
        number: 1,
        title: 'Title',
        author: 'a',
        branch: 'b',
        base: 'main',
        headSha: 'abc',
        status: 'needs_review',
        body: 'See https://tracker.example/AUTHOR-MARKER',
      })
      .returning();
    prId = pr!.id;
    // Every new row is rejected, with the parameters of the statement at hand.
    await db.execute(sql`alter table pr_intent add constraint pr_intent_reject check (false)`);
  });

  afterAll(async () => {
    await pg?.stop();
  });

  it.each(['/intent', '/intent/recompute'])(
    'logs the Postgres code of POST %s without any content',
    async (path) => {
      const app = await buildApp({
        config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
        db: pg.handle.db,
        overrides: {
          github: new MockGitHubClient(),
          secrets: new MockSecretsProvider(),
          llm: {
            openrouter: new MockLLMProvider('openai', {
              structured: {
                intent: 'ANSWER-MARKER intent',
                in_scope: ['ANSWER-MARKER item'],
                out_of_scope: [],
                conflicts: [],
              },
            }),
          },
        },
      });
      const logged = vi.spyOn(app.log, 'error');

      const res = await app.inject({ method: 'POST', url: `/pulls/${prId}${path}` });

      expect(res.statusCode).toBe(500);
      expect(res.body).not.toContain('MARKER');
      expect(logged).toHaveBeenCalledTimes(1);
      // Everything a serializer could reach: message, stack, own fields and causes.
      const text = inspect(logged.mock.calls, { depth: 10, showHidden: true });
      expect(text).not.toContain('ANSWER-MARKER');
      expect(text).not.toContain('AUTHOR-MARKER');
      expect(text).toContain('23514');
      expect(text).toContain('pr_intent_reject');
      await app.close();
    },
  );
});
