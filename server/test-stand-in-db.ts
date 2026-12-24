/**
 * Test support: a stand-in for MySQL that counts how many questions had to
 * wait for one another.
 *
 * Why: some visitors are served far from the database, and every question a
 * page asks before it can ask the next one costs them a full trip there. Ten
 * questions asked together cost one trip. Ten in a row cost ten. A test that
 * only checks the answer never sees the difference.
 *
 * How it counts: every question takes the same time. Whatever is waiting is
 * answered together, once nobody has asked anything new for a while, and that
 * is one round. The rounds an answer took are the questions it asked in a row.
 * Nothing here looks at a clock, so a slow machine counts the same as a fast one.
 *
 * The app's own queries run, on SQLite in memory with the tables from
 * drizzle/schema.ts. It is for reads and plain writes: it knows no MySQL
 * locking, no collations and no time zones (stored times are UTC). Anything
 * about those belongs in a *.db.test.ts on real MySQL.
 *
 * Use it in place of the driver, before the app is imported:
 *
 *   vi.mock("mysql2/promise", async () => ({ default: (await import("./test-stand-in-db")).standInMysql }));
 *   import { countRounds, standInDb } from "./test-stand-in-db";
 *
 *   await standInDb().insert(events).values([...]);
 *   const { value, rounds } = await countRounds(() => caller.events.list());
 *
 * Redis is not here: without REDIS_URL the app skips it.
 */
import { is, SQL } from "drizzle-orm";
import { getTableConfig, MySqlTable } from "drizzle-orm/mysql-core";
import { drizzle } from "drizzle-orm/mysql2";
import * as schema from "../drizzle/schema";

// getDb() makes a pool only when there is an address. Nothing listens here.
process.env.DATABASE_URL ||= "mysql://nobody@127.0.0.1:1/none";

const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
type Sqlite = InstanceType<typeof DatabaseSync>;
type Value = string | number | null;

const tables = new Map(
  (Object.values(schema) as unknown[])
    .filter((t): t is MySqlTable => is(t, MySqlTable))
    .map((t) => [getTableConfig(t).name, getTableConfig(t)] as const),
);

function emptyDatabase(): Sqlite {
  const db = new DatabaseSync(":memory:");
  db.function("UNIX_TIMESTAMP", (at) => Math.floor(Date.parse(`${String(at).replace(" ", "T")}Z`) / 1000));
  for (const [name, table] of tables) {
    const parts = table.columns.map((c) => `\`${c.name}\`${c.primary ? (c.getSQLType() === "int" ? " INTEGER PRIMARY KEY" : " PRIMARY KEY") : ""}`);
    if (table.columns.filter((c) => c.primary).length > 1) continue; // none of the tables tested here
    for (const c of table.columns) if (c.isUnique) parts.push(`UNIQUE (\`${c.name}\`)`);
    for (const u of table.uniqueConstraints) parts.push(`UNIQUE (${u.columns.map((c) => `\`${c.name}\``).join(", ")})`);
    db.exec(`CREATE TABLE \`${name}\` (${parts.join(", ")})`);
  }
  // Read with plain SQL (server/game/index.ts), so drizzle/schema.ts does not know it.
  db.exec("CREATE TABLE game_variables (`key` PRIMARY KEY, value, isActive)");
  return db;
}

let sqlite = emptyDatabase();

/** Start again with every table empty, and nothing held back. */
export function resetStandIn(): void {
  sqlite = emptyDatabase();
  toHold = null;
}

const stamp = (at: Date) => at.toISOString().slice(0, 23).replace("T", " ");
const bind = (v: unknown): Value =>
  v == null ? null : v instanceof Date ? stamp(v) : typeof v === "boolean" ? Number(v) : typeof v === "object" ? JSON.stringify(v) : (v as Value);

/** What MySQL would put where drizzle writes `default`. */
function defaultOf(table: string, column: string): string {
  const value = tables.get(table)?.columns.find((c) => c.name === column)?.default;
  if (value === undefined) return "NULL";
  if (is(value, SQL)) return `'${stamp(new Date())}'`; // defaultNow() is the only one in use
  return typeof value === "string" ? `'${value.replace(/'/g, "''")}'` : String(bind(value));
}

/** The things drizzle writes for MySQL that SQLite does not read. Nobody else is ever here, so holding a row for update is only reading it. */
function forSqlite(question: string): string {
  const insert = question.match(/^insert (?:ignore )?into `(\w+)` \(([^)]*)\) values /);
  if (!insert) return question.replace(/ for update$/, "");
  const [head, table, list] = insert;
  const columns = list!.split(", ").map((c) => c.replace(/`/g, ""));
  const [values = "", onDuplicate] = question.slice(head.length).split(" on duplicate key update ");
  const rows = values.slice(1, -1).split("), (").map((row) =>
    `(${row.split(", ").map((v, i) => (v === "default" ? defaultOf(table!, columns[i]!) : v)).join(", ")})`);
  return `${head.replace("insert ignore", "insert or ignore")}${rows.join(", ")}${onDuplicate ? ` on conflict do update set ${onDuplicate}` : ""}`;
}

function answer(question: string, params: unknown[], asArrays: boolean): unknown {
  if (/^\s*create table/i.test(question)) return { affectedRows: 0 };
  // server/lib/jobLock.ts: nobody else ever holds a lock here.
  if (/^SET SESSION|(GET_LOCK|IS_USED_LOCK|RELEASE_LOCK)\(/.test(question)) return [{ answer: 1 }];
  if (/^\s*select 1\b/i.test(question)) return [{ 1: 1 }];
  const statement = sqlite.prepare(forSqlite(question));
  const bound = params.map(bind);
  if (!/^\s*select/i.test(question)) {
    const { lastInsertRowid, changes } = statement.run(...bound);
    return { insertId: Number(lastInsertRowid), affectedRows: Number(changes) };
  }
  // mysql2 hands back JSON columns already read.
  const json = statement.columns().map((c) => tables.get(c.table ?? "")?.columns.find((t) => t.name === c.column)?.getSQLType() === "json");
  statement.setReturnArrays(true);
  const names = statement.columns().map((c) => c.name);
  const rows = (statement.all(...bound) as unknown as Value[][]).map((row) =>
    row.map((v, i) => (json[i] && typeof v === "string" ? JSON.parse(v) : v)));
  return asArrays ? rows : rows.map((row) => Object.fromEntries(row.map((v, i) => [names[i], v])));
}

// ─── The rounds ──────────────────────────────────────────────────────────────

/** Turns of the event loop with nothing new asked before a round is answered. */
const QUIET_TURNS = 25;
const nextTurn = globalThis.setImmediate; // taken now, so fake timers never stop it
let waiting: Array<() => void> = [];
let asked: string[] = [];
let round = 0;
let quiet = 0;
let turning = false;
let toHold: { pattern: RegExp; hold: (deliver: () => void) => void } | null = null;

/**
 * The next question that matches gets no answer until you call what this
 * returns. Then it gets the answer it had when it was asked. For a connection
 * that goes quiet: every other question is answered as usual.
 */
export function holdNextAnswer(pattern: RegExp): () => void {
  let held: (() => void) | undefined;
  toHold = { pattern, hold: (deliver) => { held = deliver; } };
  return () => {
    if (!held) throw new Error(`no question matched ${pattern}`);
    held();
  };
}

function turn(): void {
  if (++quiet < QUIET_TURNS) return void nextTurn(turn);
  turning = false;
  round += 1;
  const all = waiting;
  waiting = [];
  for (const settle of all) settle();
}

function ask(q: string | { sql: string; rowsAsArray?: boolean; values?: unknown[] }, params?: unknown[]): Promise<[unknown, unknown[]]> {
  const { sql, rowsAsArray = false, values = [] } = typeof q === "string" ? { sql: q } : q;
  asked.push(sql);
  if (toHold?.pattern.test(sql)) {
    const { hold } = toHold;
    toHold = null;
    const late = answer(sql, params ?? values, rowsAsArray);
    return new Promise((resolve) => hold(() => resolve([late, []])));
  }
  quiet = 0;
  return new Promise((resolve, reject) => {
    waiting.push(() => {
      try {
        resolve([answer(sql, params ?? values, rowsAsArray), []]);
      } catch (err) {
        reject(new Error(`stand-in database: ${String(err)}\n${sql}`));
      }
    });
    if (!turning) {
      turning = true;
      nextTurn(turn);
    }
  });
}

export type Counted<T> = {
  value: T;
  /** Questions asked one after another before the answer was ready. */
  rounds: number;
  /** Every question asked meanwhile, by anybody. */
  questions: string[];
};

/** Run a piece of work and count the rounds it waited for. */
export async function countRounds<T>(work: () => Promise<T>): Promise<Counted<T>> {
  const from = round;
  asked = [];
  const value = await work();
  return { value, rounds: round - from, questions: [...asked] };
}

/** Wait until nobody is asking anything, for work that goes on after an answer. */
export async function untilQuiet(): Promise<void> {
  for (let turns = 0; turns < QUIET_TURNS * 2; turns += 1) {
    if (turning) turns = 0;
    await new Promise<void>((resolve) => void nextTurn(() => resolve()));
  }
}

const connection = () => ({ query: ask, execute: ask, on() {}, release() {}, destroy() {}, end: async () => {} });

/** In place of mysql2/promise. */
export const standInMysql = {
  createPool: () => ({ ...connection(), getConnection: async () => connection() }),
  createConnection: async () => connection(),
};

/** Put a game variable in. */
export function setStandInVariable(key: string, value: number): void {
  sqlite.prepare("INSERT OR REPLACE INTO game_variables VALUES (?, ?, 1)").run(key, value);
}

/** The same database, for putting rows in and looking at what was written. */
export const standInDb = () => drizzle(standInMysql.createPool() as any, { schema, mode: "default" });
