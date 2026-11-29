/** Postgres `unique_violation`. */
const UNIQUE_VIOLATION = '23505';

/** True when `err`, or the driver error it wraps, violates the named unique constraint. */
export function isUniqueViolation(err: unknown, constraint: string): boolean {
  for (let e = err; typeof e === 'object' && e !== null; e = (e as { cause?: unknown }).cause) {
    const pg = e as { code?: unknown; constraint_name?: unknown };
    if (pg.code === UNIQUE_VIOLATION && pg.constraint_name === constraint) return true;
  }
  return false;
}
