import { db } from "./db";

export const MAX_FAILURES = 5;
export const LOCK_MINUTES = 5;

/** Seconds left on a lock, or null if not locked. State lives in Postgres so it works across server copies. */
export async function lockedSeconds(key: string): Promise<number | null> {
  const { rows } = await db.query(
    "SELECT CEIL(EXTRACT(EPOCH FROM locked_until - now())) AS s FROM login_attempts WHERE key=$1 AND locked_until > now()",
    [key],
  );
  return rows[0] ? Number(rows[0].s) : null;
}

export async function recordFailure(key: string) {
  const { rows } = await db.query(
    `INSERT INTO login_attempts (key, failures) VALUES ($1, 1)
     ON CONFLICT (key) DO UPDATE SET
       failures = CASE WHEN login_attempts.updated_at < now() - interval '15 minutes' THEN 1 ELSE login_attempts.failures + 1 END,
       updated_at = now()
     RETURNING failures`,
    [key],
  );
  if (rows[0].failures >= MAX_FAILURES) {
    await db.query("UPDATE login_attempts SET failures=0, locked_until = now() + make_interval(mins => $2) WHERE key=$1", [key, LOCK_MINUTES]);
  }
}

export const clearFailures = (key: string) => db.query("DELETE FROM login_attempts WHERE key=$1", [key]);

export const lockMessage = (seconds: number) => `Too many wrong attempts. Try again in ${Math.ceil(seconds / 60)} minute(s).`;
