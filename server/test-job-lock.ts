/**
 * Test support: MySQL's named locks, in memory, for tests of
 * server/lib/jobLock.ts and the jobs that use it.
 *
 * Only the parts the helper relies on: one session holds a name at a time, a
 * second session asking with no wait gets 0, a session that ends gives up every
 * lock it held, and a question left unanswered blocks its session the way the
 * driver does. Use it in place of the driver:
 *
 *   vi.mock("mysql2/promise", async () => ({
 *     default: (await import("../test-job-lock")).fakeLockMysql,
 *   }));
 *
 * The state sits on globalThis so two copies of a job module (two "servers",
 * loaded either side of vi.resetModules()) meet at the same lock.
 */

// The lock does nothing without an address, and an empty DATABASE_URL, which is
// how these tests are run on a machine that has a real one, counts as none.
// Nothing listens here.
process.env.DATABASE_URL ||= "mysql://nobody@127.0.0.1:1/none";

type FakeSession = { id: number; closed: boolean; stuck: boolean };
type FakeLockServer = {
  nextId: number;
  down: boolean;
  unanswered: RegExp | null;
  sessions: Map<number, FakeSession>;
  holders: Map<string, number>;
};

const KEY = Symbol.for("regen.test.fakeLockServer");
const fresh = (): FakeLockServer => ({ nextId: 1, down: false, unanswered: null, sessions: new Map(), holders: new Map() });
const box = globalThis as unknown as Record<symbol, FakeLockServer | undefined>;
const server = (): FakeLockServer => (box[KEY] ??= fresh());

function closeSession(id: number): void {
  const s = server();
  const session = s.sessions.get(id);
  if (session) session.closed = true;
  s.sessions.delete(id);
  for (const [name, holder] of s.holders) if (holder === id) s.holders.delete(name);
}

export const fakeLocks = {
  reset(): void {
    box[KEY] = fresh();
  },
  /** The database stops answering new connections. */
  setDown(down: boolean): void {
    server().down = down;
  },
  /** The database still takes connections, and never answers the questions this matches. */
  leaveUnanswered(questions: RegExp | null): void {
    server().unanswered = questions;
  },
  /** Another server takes this job's lock. Returns the way to let go. */
  holdElsewhere(job: string): () => void {
    const s = server();
    const id = s.nextId++;
    s.sessions.set(id, { id, closed: false, stuck: false });
    s.holders.set(`regen-job:${job}`, id);
    return () => closeSession(id);
  },
  isHeld(job: string): boolean {
    return server().holders.has(`regen-job:${job}`);
  },
  /** The holder's connection drops, as when a proxy cuts it. MySQL frees the lock at once. */
  dropHolder(job: string): void {
    const id = server().holders.get(`regen-job:${job}`);
    if (id != null) closeSession(id);
  },
  openSessions(): number {
    return server().sessions.size;
  },
};

export const fakeLockMysql = {
  async createConnection() {
    const s = server();
    if (s.down) throw Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
    const session: FakeSession = { id: s.nextId++, closed: false, stuck: false };
    s.sessions.set(session.id, session);
    return {
      on() {},
      destroy: () => closeSession(session.id),
      async query(q: { sql: string; values?: unknown[]; timeout?: number }) {
        await Promise.resolve();
        if (session.closed) throw Object.assign(new Error("connection closed"), { code: "PROTOCOL_CONNECTION_LOST" });
        // One question at a time, as in mysql2: one with no answer stays at the
        // head of the queue, so a later one is never sent, and `timeout`, which
        // counts from the sending, never ends it. Closing settles neither.
        if (session.stuck) return new Promise<never>(() => {});
        if (s.unanswered?.test(q.sql)) {
          session.stuck = true;
          return new Promise<never>((_, reject) => {
            if (q.timeout) setTimeout(() => reject(Object.assign(new Error("no answer"), { code: "PROTOCOL_SEQUENCE_TIMEOUT" })), q.timeout);
          });
        }
        const name = String(q.values?.[0] ?? "");
        const holder = s.holders.get(name);
        if (/GET_LOCK/.test(q.sql)) {
          if (holder != null && holder !== session.id) return [[{ answer: 0 }]];
          s.holders.set(name, session.id);
          return [[{ answer: 1 }]];
        }
        if (/IS_USED_LOCK/.test(q.sql)) return [[{ answer: holder == null ? null : Number(holder === session.id) }]];
        if (/RELEASE_LOCK/.test(q.sql)) {
          if (holder === session.id) s.holders.delete(name);
          return [[{ answer: holder === session.id ? 1 : 0 }]];
        }
        return [[]];
      },
    };
  },
};
