/**
 * One server at a time for a scheduled job that sends or credits anything.
 *
 * Railway starts the new server before it stops the old one, so for a few
 * minutes after a deploy two copies of every timer are alive. A job that reads
 * "what is due", sends, then records it lets both copies through: the weekly
 * round-up went out twice on 16 November and 23 December 2026 that way.
 *
 * Use it like this, with the due check INSIDE the work, because whatever was
 * read before the lock may be out of date by the time it is held:
 *
 *   const run = await withJobLock("weekly-digest", async (lock) => {
 *     if (!(await isDue())) return "not due";
 *     for (const person of people) {
 *       if (!(await lock.stillHeld())) break;
 *       await send(person);
 *     }
 *   });
 *   if (!run.ran) return; // another server has it, or the database is down
 *
 * Why a MySQL named lock (GET_LOCK) and not a claimed row. A named lock belongs
 * to a connection, so a server that is killed mid-job gives it up by dying. A
 * claimed row outlives its server and needs a lease: too short and a slow send
 * is doubled, too long and the week is lost. Where a row is already claimed one
 * by one before each send (server/lib/reminderClaim.ts, campaign-cancel.ts,
 * newsletter-issue-email.ts) that job is safe as it is and needs no lock.
 *
 * The lock says who may work. It does not say who already got a letter: keep
 * reading that from email_logs or the job's own stamp.
 *
 * What it does when things go wrong:
 *
 * - Database down, or no DATABASE_URL: the work does not run. Late beats twice.
 * - MySQL takes the connection and then goes quiet: every question ends after
 *   ten seconds, so a run always comes back and the next one can try.
 * - The connection drops mid-send: MySQL frees the lock, stillHeld() turns
 *   false for good, and the job stops before the next letter. The one letter
 *   already on its way is the most that can be doubled.
 * - A proxy that closes quiet connections: the heartbeat keeps this one busy
 *   while the job waits on a mail provider or a model.
 * - A server that vanishes without closing its connection: MySQL would keep
 *   the lock for wait_timeout, eight hours by default. This session asks for
 *   two minutes. A live holder speaks every 20 seconds, so it always learns
 *   the lock is gone well before another server can be given it.
 * - The pool: the lock has its own connection, outside getDb()'s pool. Inside
 *   it, a pool of one would wait on itself for ever, and a connection handed
 *   back after a failed release would hold the lock until the next deploy.
 */
import mysql from "mysql2/promise";
import { logger } from "../_core/logger";

const log = logger("job-lock");

const HEARTBEAT_MS = 20_000;
const ANSWER_MS = 10_000;
/** MySQL ends this session, and frees its lock, after this much silence. */
const SILENT_SESSION_SECONDS = 120;

export interface JobLock {
  /**
   * Ask before each letter, post or credit. False means another server may be
   * doing this work now: stop, and leave the rest due. It never turns true again.
   */
  stillHeld(): Promise<boolean>;
}

/** busy: another run has it. unavailable: the database could not be asked. */
export type JobNotRun = "busy" | "unavailable";

export type JobLockRun<T> = { ran: true; value: T } | { ran: false; reason: JobNotRun };

export async function withJobLock<T>(
  job: string,
  work: (lock: JobLock) => Promise<T>,
  /** Timers leave this at 0. Set it when a caller needs the work done, by someone, before it goes on. */
  opts: { waitSeconds?: number } = {},
): Promise<JobLockRun<T>> {
  const uri = process.env.DATABASE_URL;
  if (!uri) return { ran: false, reason: "unavailable" };
  const name = `regen-job:${job}`;
  const waitSeconds = opts.waitSeconds ?? 0;

  let conn: mysql.Connection;
  try {
    conn = await mysql.createConnection({ uri, connectTimeout: ANSWER_MS });
  } catch (err) {
    log.error("no lock connection, job not run", undefined, { job, code: codeOf(err) });
    return { ran: false, reason: "unavailable" };
  }

  let lost = false;
  // Without a listener, a dropped connection is an uncaught exception, and
  // those end the whole server (server/cacheInit.ts).
  conn.on("error", () => { lost = true; });
  conn.on("end", () => { lost = true; });

  // A deadline of its own for every question, from the moment it is asked. The
  // driver's `timeout` counts from the moment one is sent, and a question that
  // got no answer holds up all later ones, so the next would wait for ever.
  const ask = async (sql: string, values: unknown[] = [], withinMs = ANSWER_MS): Promise<number> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error("no answer"), { code: "NO_ANSWER" })), withinMs);
    });
    try {
      const [rows] = await Promise.race([conn.query<mysql.RowDataPacket[]>({ sql, values }), deadline]);
      return Number(rows[0]?.answer);
    } finally {
      clearTimeout(timer);
    }
  };
  const check = async (): Promise<boolean> => {
    if (lost) return false;
    try {
      if ((await ask("SELECT IS_USED_LOCK(?) = CONNECTION_ID() AS answer", [name])) === 1) return true;
      log.error("lock lost mid-job", undefined, { job });
    } catch (err) {
      log.error("lock connection lost mid-job", undefined, { job, code: codeOf(err) });
    }
    lost = true;
    return false;
  };
  // The heartbeat and the job share the question in flight.
  let checking: Promise<boolean> | null = null;
  const stillHeld = (): Promise<boolean> => (checking ??= check().finally(() => { checking = null; }));

  let heartbeat: ReturnType<typeof setInterval> | undefined;
  try {
    let got: number;
    try {
      await ask(`SET SESSION wait_timeout = ${SILENT_SESSION_SECONDS}`);
      got = await ask("SELECT GET_LOCK(?, ?) AS answer", [name, waitSeconds], ANSWER_MS + waitSeconds * 1000);
    } catch (err) {
      log.error("could not ask for the lock, job not run", undefined, { job, code: codeOf(err) });
      lost = true; // closing the connection gives up whatever it may have been given
      return { ran: false, reason: "unavailable" };
    }
    if (got !== 1) {
      log.info("another run has this job, leaving it", { job });
      return { ran: false, reason: "busy" };
    }
    heartbeat = setInterval(() => void stillHeld(), HEARTBEAT_MS);
    heartbeat.unref?.();
    return { ran: true, value: await work({ stillHeld }) };
  } finally {
    clearInterval(heartbeat);
    // Closing the connection frees the lock on its own. Releasing first means
    // it is free by the time this returns.
    if (!lost) await ask("SELECT RELEASE_LOCK(?) AS answer", [name]).catch(() => undefined);
    conn.destroy();
  }
}

/** The driver's error code only: its message can name the database user and host. */
function codeOf(err: unknown): string {
  return String((err as { code?: unknown } | null)?.code ?? "unknown");
}
