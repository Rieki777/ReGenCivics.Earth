/**
 * Whether the database refused a row because one like it is there already.
 *
 * Drizzle wraps the driver's error, so the code sits one level down. Looked
 * for only at the top, "already there" read as a fault: whoever cancelled an
 * event could never sign up again, and a vote could not be changed (found
 * 2026-12-23). This is the one place that knows where to look.
 */
export function isDuplicate(err: unknown): boolean {
  for (let e = err as { code?: string; errno?: number; cause?: unknown } | null | undefined, deep = 0; e && deep < 4; e = e.cause as typeof e, deep++) {
    if (e.code === "ER_DUP_ENTRY" || e.errno === 1062) return true;
  }
  return false;
}
