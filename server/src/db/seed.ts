import 'dotenv/config';
import { createDb, type Db, type Tx } from './client.js';
import * as t from './schema.js';
import { eq, and, sql } from 'drizzle-orm';
import {
  GENERAL_REVIEWER_PROMPT,
  SECURITY_REVIEWER_PROMPT,
  PERFORMANCE_REVIEWER_PROMPT,
  TEST_QUALITY_REVIEWER_PROMPT,
  TEST_QUALITY_SKILLS,
  type SeedSkill,
} from './seed-prompts.js';

/** Default provider/model for the built-in reviewer agents. */
const DEFAULT_PROVIDER = 'openrouter' as const;
const DEFAULT_MODEL = 'deepseek/deepseek-v4-flash';

/**
 * Seed the starter's demo data. Idempotent: re-running upserts the default
 * workspace/user and the demo fixtures.
 *
 * Seeds: default workspace + system user + membership, default settings,
 * demo repo (acme/payments-api), PR #482 with files/commits, a sample review
 * with a few findings, the four built-in agents (General + Security +
 * Performance + Test Quality), all on the default openrouter/deepseek-v4-flash
 * provider+model, Test Quality Reviewer's three skills (M3) and PR #482's derived
 * intent (M3 intent layer).
 *
 * Later milestones populate the other tables (conventions, memory, eval, …)
 * once their features are built — they start empty here.
 */

export const TEST_QUALITY_AGENT_NAME = 'Test Quality Reviewer';

export const DEFAULT_WORKSPACE_NAME = 'default';
export const SYSTEM_USER_EMAIL = 'you@local';

export async function seed(db: Db): Promise<{ workspaceId: string; userId: string }> {
  // ---- workspace + user (no-auth defaults) ----
  let [ws] = await db
    .select()
    .from(t.workspaces)
    .where(eq(t.workspaces.name, DEFAULT_WORKSPACE_NAME));
  if (!ws) {
    [ws] = await db
      .insert(t.workspaces)
      .values({ name: DEFAULT_WORKSPACE_NAME })
      .returning();
  }
  const workspaceId = ws!.id;

  let [user] = await db.select().from(t.users).where(eq(t.users.email, SYSTEM_USER_EMAIL));
  if (!user) {
    [user] = await db
      .insert(t.users)
      .values({ email: SYSTEM_USER_EMAIL, name: 'You' })
      .returning();
  }
  const userId = user!.id;

  await db
    .insert(t.workspaceMembers)
    .values({ workspaceId, userId, role: 'owner' })
    .onConflictDoNothing();

  // ---- default settings ----
  const defaultSettings: Record<string, unknown> = {
    polling_interval_min: 5,
    theme: 'dark',
    density: 'regular',
    sync_to_folder: true,
  };
  for (const [key, value] of Object.entries(defaultSettings)) {
    await db
      .insert(t.settings)
      .values({ workspaceId, userId, key, value })
      .onConflictDoNothing();
  }

  // ---- demo repo (acme/payments-api) ----
  let [repo] = await db
    .select()
    .from(t.repos)
    .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.fullName, 'acme/payments-api')));
  if (!repo) {
    [repo] = await db
      .insert(t.repos)
      .values({
        workspaceId,
        owner: 'acme',
        name: 'payments-api',
        fullName: 'acme/payments-api',
        defaultBranch: 'main',
        clonePath: null,
        createdBy: userId,
      })
      .returning();
  }
  const repoId = repo!.id;

  // ---- PR #482 (rate limiting) ----
  let [pr] = await db
    .select()
    .from(t.pullRequests)
    .where(and(eq(t.pullRequests.repoId, repoId), eq(t.pullRequests.number, 482)));
  if (!pr) {
    [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId,
        number: 482,
        title: 'Add rate limiting to public API endpoints',
        author: 'marisa.koch',
        branch: 'feat/rate-limit-public',
        base: 'main',
        headSha: 'a1b2c3d4e5f6',
        additions: 247,
        deletions: 38,
        filesCount: 9,
        status: 'needs_review',
        body: 'Add rate limiting to public API endpoints to prevent abuse from unauthenticated clients.',
      })
      .returning();

    // pr_files (subset)
    await db.insert(t.prFiles).values([
      { prId: pr!.id, path: 'src/middleware/ratelimit.ts', additions: 84, deletions: 0 },
      { prId: pr!.id, path: 'src/api/public/webhooks.ts', additions: 31, deletions: 6 },
      { prId: pr!.id, path: 'src/config.ts', additions: 4, deletions: 0 },
      { prId: pr!.id, path: 'src/api/users.ts', additions: 7, deletions: 2 },
    ]);

    // pr_commits
    await db.insert(t.prCommits).values({
      prId: pr!.id,
      sha: 'a1b2c3d4e5f6',
      message: 'Add token-bucket rate limiter',
      author: 'marisa.koch',
    });

    // a sample review + findings so the PR shows results before the first run
    const [review] = await db
      .insert(t.reviews)
      .values({
        workspaceId,
        prId: pr!.id,
        kind: 'review',
        verdict: 'request_changes',
        summary:
          'Solid middleware approach, but a Stripe secret key is committed in plaintext and the user-list endpoint introduces an N+1 query under the new limiter.',
        score: 61,
        model: 'seed',
      })
      .returning();

    await db.insert(t.findings).values([
      {
        reviewId: review!.id,
        file: 'src/config.ts',
        startLine: 12,
        endLine: 12,
        severity: 'CRITICAL',
        category: 'security',
        title: 'Hardcoded Stripe secret key in commit',
        rationale: 'Line 12 contains a literal `sk_live_` Stripe secret key.',
        suggestion: 'Move to env var and rotate the key immediately.',
        confidence: 0.98,
      },
      {
        reviewId: review!.id,
        file: 'src/api/users.ts',
        startLine: 45,
        endLine: 52,
        severity: 'WARNING',
        category: 'perf',
        title: 'N+1 query in user list endpoint',
        rationale: 'Loop issues one query per user → N+1.',
        suggestion: 'Use a single IN query and group in memory.',
        confidence: 0.86,
      },
    ]);
  }

  await seedPrIntent(db, pr!.id, pr!.headSha);

  // ---- built-in agents (the three starter presets; Test Quality Reviewer below) ----
  // Prompt bodies live in ./seed-prompts.ts (mirrored in docs/agent-prompts/*.md).
  const seedAgents: Array<typeof t.agents.$inferInsert> = [
    {
      workspaceId,
      name: 'General Reviewer',
      description: 'Reviews a PR diff for bugs, correctness, and clarity.',
      provider: DEFAULT_PROVIDER,
      model: DEFAULT_MODEL,
      systemPrompt: GENERAL_REVIEWER_PROMPT,
      enabled: true,
      version: 1,
      createdBy: userId,
    },
    {
      workspaceId,
      name: 'Security Reviewer',
      description: 'Flags secrets, injection, SSRF and the lethal trifecta before merge.',
      provider: DEFAULT_PROVIDER,
      model: DEFAULT_MODEL,
      systemPrompt: SECURITY_REVIEWER_PROMPT,
      enabled: true,
      version: 1,
      createdBy: userId,
    },
    {
      workspaceId,
      name: 'Performance Reviewer',
      description: 'Catches N+1 queries, missing indexes, and hot-path allocations.',
      provider: DEFAULT_PROVIDER,
      model: DEFAULT_MODEL,
      systemPrompt: PERFORMANCE_REVIEWER_PROMPT,
      enabled: true,
      version: 1,
      createdBy: userId,
    },
  ];
  for (const a of seedAgents) {
    const [existing] = await db
      .select()
      .from(t.agents)
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.name, a.name)));
    if (!existing) await db.insert(t.agents).values(a);
  }

  await seedTestQualityReviewer(db, workspaceId, userId);
  await seedConventions(db, workspaceId, repoId);

  return { workspaceId, userId };
}

/** A linked spec that is not on GitHub, so the derived intent lists it as unavailable. */
const SEED_INTENT_SPEC_REF = 'https://www.notion.so/acme/Rate-limiting-spec';

/**
 * Derived intent for PR #482 (M3), so the Overview card (and its e2e flow) has data
 * without a model call. One source is unavailable (a non-GitHub link) and is listed
 * in missing_context, the way the intent service records it. Derived for the PR's
 * current head, so it is not stale. Inserted only when the PR has no intent yet, so
 * re-seeding never replaces one the user derived.
 */
async function seedPrIntent(db: Db, prId: string, headSha: string): Promise<void> {
  await db
    .insert(t.prIntent)
    .values({
      prId,
      headSha,
      intent: 'Add rate limiting to public API endpoints to prevent abuse from unauthenticated clients.',
      inScope: [
        'Add middleware for rate limiting',
        'Apply to /api/public/* routes',
        'Return 429 with Retry-After header',
      ],
      outOfScope: ['Authentication changes', 'Adding new endpoints', 'Logging / observability for the limiter'],
      confidence: 'medium',
      sources: [
        { kind: 'description', ref: '#482', status: 'fetched', chars: 88 },
        { kind: 'spec', ref: SEED_INTENT_SPEC_REF, status: 'unavailable', reason: 'not a GitHub link' },
        { kind: 'files', ref: '4 file(s)', status: 'fetched' },
      ],
      missingContext: [`spec ${SEED_INTENT_SPEC_REF} could not be read (not a GitHub link)`],
      provider: null,
      model: 'seed',
      trace: null,
    })
    .onConflictDoNothing({ target: t.prIntent.prId });
}

/**
 * Three pending convention candidates for the demo repo, so the Conventions
 * page (and its e2e flow) has data without a model call or a repo-intel index.
 * Inserted only when the repo has no candidates yet, so re-seeding never
 * resets the user's review decisions.
 */
async function seedConventions(db: Db, workspaceId: string, repoId: string): Promise<void> {
  const [existing] = await db
    .select({ id: t.conventions.id })
    .from(t.conventions)
    .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.repoId, repoId)))
    .limit(1);
  if (existing) return;
  const base = { workspaceId, repoId, status: 'pending' as const, headSha: 'a1b2c3d4e5f6' };
  await db.insert(t.conventions).values([
    {
      ...base,
      rule: 'Wrap every public route handler in the rateLimit middleware',
      category: 'API',
      evidencePath: 'src/api/public/index.ts',
      evidenceSnippet: "router.get('/charges', rateLimit({ max: 100 }), listCharges);",
      evidenceStartLine: 23,
      evidenceEndLine: 23,
      confidence: 0.86,
    },
    {
      ...base,
      rule: 'Read configuration from src/config.ts, never from process.env directly',
      category: 'Configuration',
      evidencePath: 'src/config.ts',
      evidenceSnippet: 'export const config = {\n  port: Number(process.env.PORT ?? 3000),',
      evidenceStartLine: 8,
      evidenceEndLine: 9,
      confidence: 0.72,
    },
    {
      ...base,
      rule: 'Name middleware files after the function they export',
      category: 'Naming',
      evidencePath: 'src/middleware/ratelimit.ts',
      evidenceSnippet: 'export function rateLimit(opts: RateLimitOptions) {',
      evidenceStartLine: 25,
      evidenceEndLine: 25,
      confidence: 0.55,
    },
  ]);
}

/**
 * Test Quality Reviewer + its three skills (M3), in one transaction.
 *
 * Idempotent without resetting user edits:
 *  - a skill is matched by name, case-insensitively; an existing one is reused
 *    as it is (body, enabled flag and version untouched);
 *  - the agent is matched by name; an existing one is left alone;
 *  - skills are linked only when this run creates the agent. Re-seeding never
 *    re-links skills the user detached (the control experiment detaches them).
 *
 * Like the other seeded agents, the agent gets no agent_versions row here; the
 * first config or skill-link change snapshots v2.
 */
async function seedTestQualityReviewer(db: Db, workspaceId: string, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const skillIds: string[] = [];
    for (const s of TEST_QUALITY_SKILLS) skillIds.push(await ensureSkill(tx, workspaceId, s));

    const [existing] = await tx
      .select({ id: t.agents.id })
      .from(t.agents)
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.name, TEST_QUALITY_AGENT_NAME)));
    if (existing) return;

    const [agent] = await tx
      .insert(t.agents)
      .values({
        workspaceId,
        name: TEST_QUALITY_AGENT_NAME,
        description: 'Checks test quality: uncovered branches, missed corner cases, over-mocking, flaky patterns.',
        provider: DEFAULT_PROVIDER,
        model: DEFAULT_MODEL,
        systemPrompt: TEST_QUALITY_REVIEWER_PROMPT,
        enabled: true,
        version: 1,
        createdBy: userId,
      })
      .returning({ id: t.agents.id });
    await tx
      .insert(t.agentSkills)
      .values(skillIds.map((skillId, order) => ({ agentId: agent!.id, skillId, order })))
      .onConflictDoNothing();
  });
}

/** Find a skill by name (case-insensitive) or create it with its v1 snapshot. */
async function ensureSkill(tx: Tx, workspaceId: string, s: SeedSkill): Promise<string> {
  const [found] = await tx
    .select({ id: t.skills.id })
    .from(t.skills)
    .where(and(eq(t.skills.workspaceId, workspaceId), sql`lower(${t.skills.name}) = lower(${s.name})`))
    .limit(1);
  if (found) return found.id;

  const [created] = await tx
    .insert(t.skills)
    .values({
      workspaceId,
      name: s.name,
      description: s.description,
      type: s.type,
      source: 'manual',
      body: s.body,
      enabled: true,
      version: 1,
    })
    .returning({ id: t.skills.id });
  await tx.insert(t.skillVersions).values({ skillId: created!.id, version: 1, body: s.body });
  return created!.id;
}

// CLI entrypoint
if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  const handle = createDb(url);
  seed(handle.db)
    .then(async (r) => {
      console.log('✓ seeded', r);
      await handle.close();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('✗ seed failed:', err);
      await handle.close();
      process.exit(1);
    });
}
