/**
 * The job lock against a real MySQL. Runs in CI's integration job, which sets
 * DATABASE_URL to its own throwaway server; skipped everywhere else.
 *
 * It opens connections and named locks and touches no table, so there is
 * nothing to seed or clean up. The fake in server/test-job-lock.ts stands in
 * for this behaviour in the fast tests, so what it assumes is checked here.
 */
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withJobLock } from "./lib/jobLock";

const skipIfNoDb = !process.env.DATABASE_URL;
const TIMEOUT = 30_000;
const JOB = `test-${process.pid}-${Date.now()}`;

function gate() {
  let open!: () => void;
  const opened = new Promise<void>((r) => { open = r; });
  return { open, opened };
}

describe.skipIf(skipIfNoDb)("job lock on a real MySQL", () => {
  let other: mysql.Connection;
  beforeAll(async () => { other = await mysql.createConnection({ uri: process.env.DATABASE_URL }); }, TIMEOUT);
  afterAll(async () => { await other?.end(); });

  /** The connection id of whoever holds the job, or null. */
  async function holderOf(job: string): Promise<number | null> {
    const [rows] = await other.query<mysql.RowDataPacket[]>("SELECT IS_USED_LOCK(?) AS id", [`regen-job:${job}`]);
    return rows[0].id === null ? null : Number(rows[0].id);
  }

  it("lets one of two overlapping runs work, and the next run after it", async () => {
    const job = `${JOB}-overlap`;
    const { open, opened } = gate();
    const started = gate();
    const first = withJobLock(job, async (lock) => {
      started.open();
      await opened;
      return lock.stillHeld();
    });
    await started.opened;

    let secondWorked = false;
    expect(await withJobLock(job, async () => { secondWorked = true; })).toEqual({ ran: false, reason: "busy" });
    expect(secondWorked).toBe(false);

    open();
    expect(await first).toEqual({ ran: true, value: true });
    expect(await holderOf(job)).toBeNull();
    expect(await withJobLock(job, async () => "next")).toEqual({ ran: true, value: "next" });
  }, TIMEOUT);

  it("gives the lock back when the work throws", async () => {
    const job = `${JOB}-throws`;
    await expect(withJobLock(job, async () => { throw new Error("no"); })).rejects.toThrow("no");
    expect(await holderOf(job)).toBeNull();
  }, TIMEOUT);

  it("waits its turn when asked to", async () => {
    const job = `${JOB}-wait`;
    const order: string[] = [];
    const started = gate();
    const first = withJobLock(job, async () => {
      started.open();
      await new Promise((r) => setTimeout(r, 300));
      order.push("first");
    });
    await started.opened;
    const second = await withJobLock(job, async () => { order.push("second"); }, { waitSeconds: 10 });
    await first;
    expect(second.ran).toBe(true);
    expect(order).toEqual(["first", "second"]);
  }, TIMEOUT);

  it("tells the holder when its connection is gone, and lets another run in", async () => {
    const job = `${JOB}-killed`;
    const run = await withJobLock(job, async (lock) => {
      const before = await lock.stillHeld();
      await other.query(`KILL ${Number(await holderOf(job))}`);
      const after = await lock.stillHeld();
      const next = await withJobLock(job, async () => "taken over", { waitSeconds: 5 });
      // Another run had it in between, and this one is told no for good.
      return { before, after, next, later: await lock.stillHeld() };
    });
    expect(run).toEqual({
      ran: true,
      value: { before: true, after: false, next: { ran: true, value: "taken over" }, later: false },
    });
  }, TIMEOUT);

  it("asks MySQL to end a silent session in minutes, not hours", async () => {
    const job = `${JOB}-silent`;
    await withJobLock(job, async () => {
      const [rows] = await other.query<mysql.RowDataPacket[]>(
        `SELECT v.VARIABLE_VALUE AS seconds
           FROM performance_schema.variables_by_thread v
           JOIN performance_schema.threads t ON t.THREAD_ID = v.THREAD_ID
          WHERE t.PROCESSLIST_ID = ? AND v.VARIABLE_NAME = 'wait_timeout'`,
        [await holderOf(job)],
      );
      expect(Number(rows[0].seconds)).toBeLessThanOrEqual(120);
    });
  }, TIMEOUT);
});
