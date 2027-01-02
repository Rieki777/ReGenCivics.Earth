/**
 * A stand-in for the database behind server/lib/recordQuestions.ts.
 *
 * The questions are real: Drizzle writes each SELECT, and this answers it at
 * the driver's edge, by the table it reads and the key it asks for. So a test
 * goes through everything but the connection. The SELECTs themselves run on a
 * real schema in server/record-questions.db.test.ts.
 */
import { drizzle } from "drizzle-orm/mysql-proxy";
import type { DatabaseFamily } from "../lib/recordQuestions";

type Row = Array<string | number | null>;
const WENT_LIVE = "2026-09-01 10:00:00";

export type RecordFixture = {
  route: DatabaseFamily;
  /** The table the question reads, with the joined one after a plus sign. */
  table: string;
  /** A name visitors can open. */
  real: string;
  /** Names of records that exist and are not public, by what hides them. */
  hidden: Record<string, string>;
  /** A name nobody has, different for each n. */
  madeUp: (n: number) => string;
  /** The rows by key, each in the order of the question's columns. */
  rows: Record<string, Row>;
};

const number = (n: number) => String(900_000_000 + n);
const slug = (n: number) => `zz-not-here-${n}`;

export const RECORDS: RecordFixture[] = [
  { route: "/bounties/:id", table: "bounties", real: "12", hidden: { "an example": "13" }, madeUp: number,
    rows: { 12: [12, null], 13: [13, "__demo__"], 14: [14, "Rieki777/ReGenCivics.Earth"] } },
  { route: "/events/:id", table: "events", real: "3", hidden: {}, madeUp: number,
    // A cancelled event keeps its page, and its name stays off the title.
    rows: { 3: [3, "upcoming", "Seed Swap by the River"], 4: [4, "cancelled", "A gathering called off"], 5: [5, "completed", "Harvest Supper"] } },
  { route: "/tools/:slug", table: "regen_tools", real: "gitcoin", hidden: { "waiting for review": "new-tool", "turned down": "old-tool" }, madeUp: slug,
    rows: { gitcoin: [1, "approved", "Gitcoin"], "new-tool": [2, "pending", "A tool in waiting"], "old-tool": [3, "rejected", "A tool turned down"] } },
  { route: "/plays/:slug", table: "plays", real: "the-kibbutz-play", hidden: { "waiting for review": "new-play", "turned down": "old-play" }, madeUp: slug,
    rows: { "the-kibbutz-play": [3, "approved", "The Kibbutz Play"], "new-play": [4, "pending", "A play in waiting"], "old-play": [5, "rejected", "A play turned down"] } },
  { route: "/community/post/:id", table: "forumPosts", real: "700", hidden: { "hidden by a moderator": "701" }, madeUp: number,
    rows: { 700: [700, 0], 701: [701, 1] } },
  { route: "/community/c/:slug", table: "forumCategories", real: "general", hidden: {}, madeUp: slug, rows: { general: [1, "General Discussion"] } },
  { route: "/community/user/:id", table: "users", real: "5", hidden: {}, madeUp: number, rows: { 5: [5] } },
  { route: "/gov/:slug", table: "governanceTenants", real: "cascadia", hidden: {}, madeUp: slug, rows: { cascadia: [1] } },
  { route: "/ship/inventory/:slug", table: "ship_inventory_items", real: "galley-kit", hidden: { "off the manifest": "spare-key" }, madeUp: slug,
    rows: { "galley-kit": [1, 1], "spare-key": [2, 0] } },
  { route: "/ship/log/:slug", table: "ship_bookings", real: "first-voyage", hidden: { "still sailing": "at-sea", "kept private by its crew": "quiet-voyage" }, madeUp: slug,
    rows: { "first-voyage": [1, "completed", 0], "at-sea": [2, "active", 0], "quiet-voyage": [3, "completed", 1] } },
  { route: "/project/:key", table: "applications", real: "31-hill-farm", hidden: { "in review": "32-quiet-farm" }, madeUp: (n) => `${number(n)}-made-up-farm`,
    rows: { 31: [31, "approved", 0], 32: [32, "under_review", 0], 33: [33, "under_review", 1], 34: [34, "active", 0], 35: [35, "rejected", 0] } },
  { route: "/project/:key", table: "campaigns+applications", real: "c82-rewild", hidden: { "a draft": "c83-draft", "cancelled before it opened": "c84-never-live", "of a project in review": "c85-linked" }, madeUp: (n) => `c${number(n)}-made-up-farm`,
    rows: {
      82: [82, "active", WENT_LIVE, WENT_LIVE, null, null, null, 0],
      83: [83, "draft", null, null, null, null, null, 0],
      84: [84, "cancelled", null, null, null, null, null, 0],
      85: [85, "draft", null, null, 32, 32, "under_review", 0],
      86: [86, "draft", null, null, 31, 31, "approved", 0], // its project has a page
      87: [87, "cancelled", WENT_LIVE, WENT_LIVE, null, null, null, 0],
      88: [88, "active", WENT_LIVE, WENT_LIVE, 33, 33, "under_review", 1],
      89: [89, "active", WENT_LIVE, WENT_LIVE, 39, null, null, 0], // its application is gone, and the page with it
    } },
  { route: "/campaign/:id", table: "campaigns", real: "82", hidden: { "a draft": "83", "in review": "81", "sent back": "80", "cancelled before it opened": "84" }, madeUp: number,
    rows: {
      80: [80, "rejected", null, null], 81: [81, "pending_review", null, null], 82: [82, "active", WENT_LIVE, WENT_LIVE],
      83: [83, "draft", null, null], 84: [84, "cancelled", null, null], 87: [87, "cancelled", WENT_LIVE, WENT_LIVE],
    } },
  // A member without a player profile has no page, and the join finds no row.
  { route: "/profile/:handle", table: "users+player_profiles", real: "river-otter", hidden: { "a member with no profile": "no-profile" }, madeUp: slug,
    rows: { "river-otter": [5, 9] } },
  { route: "/series/:season", table: "events", real: "Community Circles", hidden: {}, madeUp: slug, rows: { "Community Circles": [40] } },
  { route: "/blog/:slug", table: "published_articles", real: "a-composed-article", hidden: { "a preview": "a-draft", "taken down": "an-old-article" }, madeUp: slug,
    rows: { "a-composed-article": [1, "public"], "a-draft": [2, "preview"], "an-old-article": [3, "unpublished"] } },
];

export const addressOf = (route: string, name: string) => route.replace(/:\w+/, () => encodeURIComponent(name).replace(/%40/g, "@"));

/** The outer table, the joined one, and the end every question has: one indexed key, and one row. */
const QUESTION = / from `(\w+)`(?: (?:left|inner) join `(\w+)` on ([^?]+?))? where `(?:\w+`\.`)?(?:id|slug|publicSlug|handle|season)` = \? limit \?$/;

/** What each joined table is joined by. Any other join finds another record's row. */
const JOINED_BY: Record<string, string> = {
  applications: "`applications`.`id` = `campaigns`.`applicationId`",
  player_profiles: "`player_profiles`.`userId` = `users`.`id`",
};

export type Asked = { table: string; key: string; sql: string };

/** A database that answers from RECORDS. What it was asked is in `asked`, and `mode` says how it behaves. */
export function recordDatabase() {
  const state = { asked: [] as Asked[], mode: "answers" as "answers" | "fails" | "hangs" };
  let waiting: Array<() => void> = [];
  const rows = new Map(RECORDS.flatMap((r) => Object.entries(r.rows).map(([key, row]) => [`${r.table} ${key}`, row] as const)));

  const db = drizzle(async (sql, params) => {
    const [, from, joined, by] = QUESTION.exec(sql) ?? [];
    if (!from || params.at(-1) !== 1 || (joined && by !== JOINED_BY[joined])) throw new Error(`no record question: ${sql}`);
    const table = joined ? `${from}+${joined}` : from;
    const key = String(params.at(-2));
    state.asked.push({ table, key, sql });
    if (state.mode === "fails") throw Object.assign(new Error("gone"), { code: "ECONNRESET" });
    if (state.mode === "hangs") await new Promise<void>((done) => waiting.push(done));
    const row = rows.get(`${table} ${key}`);
    return { rows: row ? [row] : [] };
  });

  return Object.assign(state, {
    db,
    rows,
    /** Lets every question that hangs have its answer. */
    release: async () => {
      for (const done of waiting) done();
      waiting = [];
      await new Promise((done) => setImmediate(done));
    },
  });
}
