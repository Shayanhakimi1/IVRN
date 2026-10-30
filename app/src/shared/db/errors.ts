/** PostgreSQL error inspection (drizzle wraps driver errors in `cause`). */
type PgError = { code?: string; constraint?: string; cause?: unknown };

function pgError(e: unknown): PgError | null {
  let cur: unknown = e;
  for (let i = 0; i < 4 && cur && typeof cur === "object"; i++) {
    const c = cur as PgError;
    if (typeof c.code === "string" && /^[0-9A-Z]{5}$/.test(c.code)) return c;
    cur = c.cause;
  }
  return null;
}

export function isUniqueViolation(e: unknown, constraint?: string): boolean {
  const pg = pgError(e);
  return pg?.code === "23505" && (!constraint || pg.constraint === constraint);
}

export function isForeignKeyViolation(e: unknown): boolean {
  return pgError(e)?.code === "23503";
}

export function isCheckViolation(e: unknown): boolean {
  return pgError(e)?.code === "23514";
}

/** EXCLUDE constraint violation (e.g. overlapping sessions of one therapist). */
export function isExclusionViolation(e: unknown, constraint?: string): boolean {
  const pg = pgError(e);
  return pg?.code === "23P01" && (!constraint || pg.constraint === constraint);
}
