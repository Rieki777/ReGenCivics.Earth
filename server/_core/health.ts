/**
 * /health: what the host and the uptime monitor read.
 *
 * It used to say "db: connected" whenever the address was set, so it said so
 * through every database outage. Now it asks, with one small question.
 *
 * It always answers 200. The host restarts the server on anything else, and a
 * restart does not mend a database.
 */
import type { Request, Response } from "express";
import { isCacheAvailable } from "../cache";
import { getDb } from "../db";

export type DbHealth = {
  db: "connected" | "not answering";
  /** How long the question took, the wait for a connection included. Null with no database set. */
  dbMs: number | null;
};

/** Longer than this is not an answer, and the connection is handed back or closed. */
const LIMIT_MS = 2_000;
/** Asked at most this often, however often /health is read. */
const KEEP_MS = 5_000;

type PoolConnection = { query(sql: string): Promise<unknown>; release(): void; destroy(): void };
type Pool = { getConnection(): Promise<PoolConnection> };

let kept: { until: number; health: DbHealth } | null = null;
let asking: Promise<DbHealth> | null = null;

export function dbHealth(): Promise<DbHealth> {
  if (kept && Date.now() < kept.until) return Promise.resolve(kept.health);
  return (asking ??= askDatabase()
    .then((health) => {
      kept = { until: Date.now() + KEEP_MS, health };
      return health;
    })
    .finally(() => { asking = null; }));
}

async function askDatabase(): Promise<DbHealth> {
  const database = await getDb().catch(() => null);
  if (!database) return { db: "not answering", dbMs: null };
  const pool = (database as unknown as { $client: Pool }).$client;

  const from = performance.now();
  let gaveUp = false;
  let held: PoolConnection | null = null;
  const question = async (): Promise<boolean> => {
    try {
      const connection = await pool.getConnection();
      if (gaveUp) {
        // It came too late, with the pool full or the database slow to let us in.
        connection.release();
        return false;
      }
      held = connection;
      await connection.query("SELECT 1");
      if (gaveUp) return false; // already closed below
      held = null;
      connection.release();
      return true;
    } catch {
      closeHeld();
      return false;
    }
  };
  // Closed, not handed back: the next visitor would get a connection still
  // waiting for this answer.
  const closeHeld = () => {
    held?.destroy();
    held = null;
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => {
      gaveUp = true;
      closeHeld();
      resolve(false);
    }, LIMIT_MS);
  });
  const answered = await Promise.race([question(), limit]);
  clearTimeout(timer);
  return { db: answered ? "connected" : "not answering", dbMs: Math.round(performance.now() - from) };
}

export async function healthCheck(_req: Request, res: Response): Promise<void> {
  const { db, dbMs } = await dbHealth();
  res.json({
    status: "ok",
    db,
    dbMs,
    cache: isCacheAvailable() ? "connected" : "disconnected",
    ts: new Date().toISOString(),
  });
}
