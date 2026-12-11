const UNIQUE_VIOLATION = '23505';

/** True for a Postgres unique-constraint violation, whether raw or wrapped by Drizzle (`cause`). */
export function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === UNIQUE_VIOLATION || e?.cause?.code === UNIQUE_VIOLATION;
}
