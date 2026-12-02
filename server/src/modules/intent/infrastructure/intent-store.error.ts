/** Identifiers Postgres reports (`postgres` field name → label). Never `message` or `detail`. */
const SAFE_FIELDS = {
  code: 'code',
  constraint_name: 'constraint',
  table_name: 'table',
  column_name: 'column',
} as const;

/**
 * A failed `pr_intent` write that is safe to log. Drizzle puts the statement
 * parameters (the model answer and author content) into its error, and Postgres
 * may quote values in its message: neither is kept, and there is no `cause`.
 */
export class IntentStoreError extends Error {
  constructor(failure: unknown) {
    const source = ((failure as { cause?: unknown } | null)?.cause ?? failure) as Record<
      string,
      unknown
    > | null;
    const facts = Object.entries(SAFE_FIELDS).flatMap(([field, label]) => {
      const value = source?.[field];
      return typeof value === 'string' ? [`${label} ${value}`] : [];
    });
    super(`Could not store the PR intent (${facts.join(', ') || 'unknown database error'})`);
    this.name = 'IntentStoreError';
  }
}
