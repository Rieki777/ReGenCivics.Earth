/**
 * The questions server/lib/recordQuestions.ts asks the database, one family at
 * a time: what each one asks for, what it makes of the answer, how many are
 * out at once, and how long an answer is held. The database is a stand-in
 * (server/test-fixtures/record-database.ts). What a visitor is answered is in
 * server/database-records-served.test.ts, and the SELECTs run on a real schema
 * in server/record-questions.db.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { APP_ROUTE_PATTERNS } from "@shared/appRoutes";
import { SEASON_DESCRIPTIONS } from "@shared/eventSeries";

const made = vi.hoisted(() => ({ getDb: null as null | (() => Promise<unknown>) }));
vi.mock("./db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./db")>()),
  getDb: () => made.getDb!(),
}));
import { recordAnswer, recordStanding } from "./lib/recordExists";
import { DATABASE_FAMILIES, HOLD_MS, MOST_HELD, MOST_OUT, databaseAnswer, type DatabaseFamily } from "./lib/recordQuestions";
import { RECORDS, addressOf, recordDatabase } from "./test-fixtures/record-database";

const databaseStanding = async (route: DatabaseFamily, name: string) => (await databaseAnswer(route, name)).standing;

let database = recordDatabase();
/** A number no other question has used. */
let n = 0;
const fresh = () => (n += 1);

/** The clock stands still, an hour later in each test, so nothing held in one reaches the next. */
let now = Date.UTC(2027, 5, 1);

beforeEach(() => {
  now += 3_600_000;
  vi.useFakeTimers({ toFake: ["Date"], now });
  database = recordDatabase();
  made.getDb = async () => database.db;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(async () => {
  await database.release();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("the questions", () => {
  it("has a stand-in record for every family", () => {
    expect([...new Set(RECORDS.map((r) => r.route))].sort()).toEqual(Object.keys(DATABASE_FAMILIES).sort());
  });

  it.each(RECORDS)("$route from $table: a public record is there, a hidden and a made-up one are missing", async ({ route, table, real, hidden, madeUp, rows }) => {
    expect(await recordStanding(addressOf(route, real)), real).toBe("exists");
    for (const [why, name] of Object.entries(hidden)) expect(await recordStanding(addressOf(route, name)), why).toBe("missing");
    expect(await recordStanding(addressOf(route, madeUp(fresh())))).toBe("missing");
    // One SELECT each, and every hidden record but the one without a row was found and judged by its row.
    expect(database.asked).toHaveLength(2 + Object.keys(hidden).length);
    for (const { table: from, sql } of database.asked) {
      expect(from).toBe(table);
      expect(sql.match(/ from /g)!.length).toBe(route === "/project/:key" ? 2 : 1); // a project asks about its campaigns too
      expect(sql).not.toContain("*");
    }
    if (route !== "/profile/:handle") for (const name of Object.values(hidden)) expect(Object.keys(rows)).toContain(name.match(/^c?(\d+)/)?.[1] ?? name);
  });

  it("gives the name of a public event, tool, play and topic with its standing, and of nothing else", async () => {
    const names: Record<string, string> = {
      "/events/:id": "Seed Swap by the River", "/tools/:slug": "Gitcoin", "/plays/:slug": "The Kibbutz Play", "/community/c/:slug": "General Discussion",
    };
    for (const { route, real, hidden, madeUp } of RECORDS) {
      expect(await recordAnswer(addressOf(route, real)), route).toEqual(route in names ? { standing: "exists", name: names[route] } : { standing: "exists" });
      for (const name of [...Object.values(hidden), madeUp(fresh())]) expect(await recordAnswer(addressOf(route, name)), `${route} ${name}`).toEqual({ standing: "missing" });
    }
    expect(await recordAnswer("/events/4")).toEqual({ standing: "exists" }); // cancelled
    expect(await recordAnswer("/events/5")).toEqual({ standing: "exists", name: "Harvest Supper" }); // over, and still listed
  });

  it("holds a project to the page's rule: its application's standing, or one public campaign", async () => {
    for (const key of ["33", "34", "c86", "c87", "c88"]) expect(await recordStanding(`/project/${key}-any-words`), key).toBe("exists");
    for (const key of ["35", "c89"]) expect(await recordStanding(`/project/${key}-any-words`), key).toBe("missing");
    expect(await recordStanding("/campaign/87")).toBe("exists"); // cancelled after it had opened
    expect(await recordStanding("/bounties/14")).toBe("exists"); // from a repository that is no example
  });

  it("finds a project by its number, whatever name follows it", async () => {
    for (const key of ["31-hill-farm", "31", "31-", "31-the-name-it-had-before"]) expect(await recordStanding(`/project/${key}`), key).toBe("exists");
    expect(database.asked.map(({ key }) => key)).toEqual(["31"]);
    for (const key of ["31-Hill-Farm", "farm", "C82-rewild", "0", "31_hill", `31-${"x".repeat(120)}`]) expect(await recordStanding(`/project/${key}`), key).toBe("missing");
    expect(database.asked).toHaveLength(1);
  });

  it("knows a described series without asking, and decodes its name as the page does", async () => {
    for (const season of Object.keys(SEASON_DESCRIPTIONS)) expect(await recordStanding(`/series/${encodeURIComponent(season)}`)).toBe("exists");
    expect(await recordStanding("/series/Season%25202")).toBe("exists");
    expect(database.asked).toEqual([]);
    expect(await recordStanding("/series/Community%2520Circles")).toBe("exists");
    for (const name of ["constructor", "season%202"]) expect(await recordStanding(`/series/${name}`)).toBe("missing");
    expect(database.asked.map(({ key }) => key)).toEqual(["Community Circles", "constructor", "season 2"]);
    // The page's own decoding throws on this one, so nobody knows.
    expect(await recordStanding("/series/50%25-off")).toBe("unknown");
  });

  it("never asks about a page with an address of its own", async () => {
    const forms = Object.keys(DATABASE_FAMILIES).map((route) => new RegExp(`^${route.replace(/:\w+/, "[^/]+")}$`));
    const pages = APP_ROUTE_PATTERNS.filter((route) => !route.includes(":") && forms.some((form) => form.test(route)));
    expect([...pages].sort()).toEqual(["/gov/create", "/plays/submit", "/tools/submit"]);
    for (const page of pages) {
      for (const address of [page, `${page}/`, page.toUpperCase(), page.replace("s", "%73").replace("g", "%67")]) expect(await recordStanding(address), address).toBe("unknown");
    }
    expect(database.asked).toEqual([]);
    expect(await recordStanding("/plays/submitted")).toBe("missing");
  });

  it("says unknown for an address that cannot be decoded, and asks nothing", async () => {
    for (const address of ["/tools/%E0%A4%A", "/project/12%", "/series/%zz", "/profile/%C3"]) expect(await recordStanding(address), address).toBe("unknown");
    expect(database.asked).toEqual([]);
  });
});

describe("the names and the rules are the page's and its query's", () => {
  /** Each family with a number: its page, how the page reads the number, and the same reading here. */
  it.each([
    ["/bounties/:id", "BountyDetail", 'parseInt(params.id ?? "", 10)', (name: string) => parseInt(name, 10)],
    ["/events/:id", "EventDetail", "parseInt(params.id ?? '0', 10)", (name: string) => parseInt(name, 10)],
    ["/community/post/:id", "CommunityPost", "const postId = parseInt(id || '0');", (name: string) => parseInt(name)],
    ["/community/user/:id", "UserForumProfile", "parseInt(params.id || '0')", (name: string) => parseInt(name)],
    ["/campaign/:id", "CampaignRedirect", "Number(id)", (name: string) => Number(name)],
  ] as const)("%s reads a number as %s does", (route, page, written, reads) => {
    expect(source(`client/src/pages/${page}.tsx`)).toContain(written);
    for (const name of ["5", "05", "5-a-title", "0x10", "1e2", "+5", " 5", "5.9", "5.0", "abc", "", "0", "-3", "2147483647"]) {
      const id = reads(name);
      expect(DATABASE_FAMILIES[route](name)?.key ?? null, name).toBe(Number.isInteger(id) && id > 0 ? id : null);
    }
    // No row has a number past the largest INT.
    for (const name of ["2147483648", "99999999999999999999999"]) expect(DATABASE_FAMILIES[route](name)).toBeNull();
  });

  it("reads a handle as the profile page does", () => {
    expect(source("client/src/pages/PlayerProfileByHandle.tsx")).toContain('rawHandle.startsWith("@") ? rawHandle.slice(1) : rawHandle');
    const key = (name: string) => DATABASE_FAMILIES["/profile/:handle"](name)?.key ?? null;
    expect([key("@River-Otter"), key("river-otter"), key("@@river")]).toEqual(["river-otter", "river-otter", "@river"]);
    expect([key("ab"), key("@ab"), key("x".repeat(41))]).toEqual([null, null, null]);
  });

  it("holds each family to the rule its public query is written with", () => {
    // When one of these queries changes its filter, the question here has to change with it.
    for (const [file, rules] of Object.entries({
      "server/routes/bounties.ts": ["if (!bounty || isExampleBounty(bounty)) return null;", "z.object({ bountyId: z.number().int().positive() })"],
      "server/routes/events.ts": ['.where(eq(events.id, input.id))\n        .limit(1);\n      if (!event) throw new TRPCError({ code: "NOT_FOUND"', ".where(eq(events.season, input.season))",
        // The schedule lists no cancelled event, so no title names one.
        "? all.filter(e => !isCancelledStatus(e.status))\n        : all.filter(e => !isCancelledStatus(e.status) && e.status !== \"completed\");"],
      // The forum lists every topic for everybody.
      "server/routes/forum.ts": ["categories: publicProcedure.query(async () => {", "const categories = await db.listForumCategories();"],
      "server/routes/tools.ts": ["WHERE t.slug = ${input.slug} AND t.status = 'approved'"],
      "server/routes/plays.ts": ["WHERE p.slug = ${input.slug} AND p.status = 'approved'"],
      "server/db.ts": ["const rows = await db.select().from(forumCategories).orderBy(forumCategories.sortOrder);\n  return rows;", ": and(eq(forumPosts.id, id), eq(forumPosts.isHidden, false));", "from(forumCategories).where(eq(forumCategories.slug, slug)).limit(1)", "where(eq(users.handle, handle.toLowerCase())).limit(1)"],
      "server/routes/governance.ts": ["getTenantBySlug: publicProcedure\n    .input(z.object({ slug: z.string().min(2).max(80) }))", "from(governanceTenants).where(eq(governanceTenants.slug, input.slug)).limit(1);\n      if (rows.length === 0) return null;"],
      "server/routes/ship.ts": ['if (!b || b.status !== "completed" || b.homecomingHidden) return null;', "z.object({ slug: z.string().min(4).max(80) })", "and(eq(shipInventoryItems.slug, input.slug), eq(shipInventoryItems.isVisible, true))", "z.object({ slug: z.string().min(1).max(160) })"],
      "server/lib/project-page.ts": ["const appPublic = isPublicProject(app?.status);\n  if (!appPublic && visible.length === 0 && !isSteward) throw notFound();", "if (c.applicationId) applicationId = c.applicationId;", "if (!row) throw notFound();"],
      "server/routes/campaigns.ts": ["if (!(await canViewCampaign(ctx.user, campaign))) return null;"],
      "server/routes/players.ts": ["z.object({ handle: z.string().min(3).max(40) })", "const profile = await db.getPlayerProfileByUserId(user.id);\n      if (!profile) return null;"],
      "server/routes/knowledge.ts": ['if (article.status === "public") {', "z.object({ slug: z.string().max(200), previewToken"],
    })) {
      const text = source(file).replace(/\r\n/g, "\n");
      for (const rule of rules) expect(text, `${file}: ${rule}`).toContain(rule);
    }
  });
});

describe("when the database does not answer", () => {
  it.each(RECORDS)("$route from $table: no database and an error are unknown, and neither is held", async ({ route, madeUp, real }) => {
    const nobody = addressOf(route, madeUp(fresh()));
    for (const address of [nobody, addressOf(route, real)]) {
      made.getDb = async () => null;
      expect(await recordStanding(address)).toBe("unknown");
      made.getDb = () => { throw new Error("no address"); };
      expect(await recordStanding(address)).toBe("unknown");
      made.getDb = async () => database.db;
      database.mode = "fails";
      expect(await recordStanding(address)).toBe("unknown");
      database.mode = "answers";
    }
    expect(await recordStanding(nobody)).toBe("missing");
    expect(await recordStanding(addressOf(route, real))).toBe("exists");
  });

  it("writes the family and the code of a failure, and never the name somebody typed", async () => {
    database.mode = "fails";
    expect(await recordStanding(`/tools/a-private-word-${fresh()}`)).toBe("unknown");
    expect(vi.mocked(console.warn).mock.calls).toEqual([["[record-questions] /tools/:slug not answered:", "ECONNRESET"]]);
  });
});

describe("how many are out at once", () => {
  const turn = () => new Promise((done) => setImmediate(done));

  it("asks four, answers the fifth unknown, and asks again once one is back", async () => {
    database.mode = "hangs";
    const four = Array.from({ length: MOST_OUT }, () => databaseStanding("/events/:id", String(800_000 + fresh())));
    await turn();
    expect(MOST_OUT).toBe(4);
    expect(database.asked).toHaveLength(4);
    const fifth = String(800_000 + fresh());
    expect(await databaseStanding("/events/:id", fifth)).toBe("unknown");
    expect(await databaseStanding("/plays/:slug", `zz-${fresh()}`)).toBe("unknown"); // one limit for every family
    expect(database.asked).toHaveLength(4);
    database.mode = "answers";
    await database.release();
    expect(await Promise.all(four)).toEqual(Array(4).fill("missing"));
    expect(await databaseStanding("/events/:id", fifth)).toBe("missing");
  });

  it("asks once for everyone who wants the same record meanwhile, and counts it once", async () => {
    database.mode = "hangs";
    const same = 800_000 + fresh();
    const crowd = Array.from({ length: 20 }, (_, i) => recordStanding(`/project/${same}-name-${i}`));
    const others = Array.from({ length: 3 }, () => databaseStanding("/events/:id", String(800_000 + fresh())));
    await turn();
    expect(database.asked).toHaveLength(4);
    await database.release();
    expect(await Promise.all([...crowd, ...others])).toEqual(Array(23).fill("missing"));
  });

  it("gives the place back after a failure", async () => {
    database.mode = "fails";
    for (let i = 0; i < 10; i++) expect(await databaseStanding("/events/:id", String(800_000 + fresh()))).toBe("unknown");
    expect(database.asked).toHaveLength(10);
  });
});

describe("how long an answer is held", () => {
  const at = (ms: number) => vi.setSystemTime(now + ms);

  it("holds missing thirty seconds, so a record made a moment ago is found", async () => {
    const id = String(700_000 + fresh());
    expect(HOLD_MS).toEqual({ missing: 30_000, exists: 600_000 });
    expect(await databaseStanding("/events/:id", id)).toBe("missing");
    database.rows.set(`events ${id}`, [Number(id), "upcoming", "Made a moment ago"]);
    at(29_999);
    expect(await databaseStanding("/events/:id", id)).toBe("missing");
    expect(database.asked).toHaveLength(1);
    at(30_000);
    expect(await databaseStanding("/events/:id", id)).toBe("exists");
    expect(database.asked).toHaveLength(2);
  });

  it("holds exists ten minutes, counted from the answer", async () => {
    const id = String(700_000 + fresh());
    database.rows.set(`events ${id}`, [Number(id), "upcoming", "Made a moment ago"]);
    expect(await databaseStanding("/events/:id", id)).toBe("exists");
    database.rows.delete(`events ${id}`);
    at(599_999);
    expect(await databaseStanding("/events/:id", id)).toBe("exists");
    expect(database.asked).toHaveLength(1);
    at(600_000);
    expect(await databaseStanding("/events/:id", id)).toBe("missing");
  });

  it("holds five hundred, and the oldest leaves first", async () => {
    expect(MOST_HELD).toBe(500);
    const first = 600_000 + fresh() * 1_000;
    const ask = (i: number) => databaseStanding("/events/:id", String(first + i));
    for (let i = 0; i < MOST_HELD; i++) await ask(i);
    expect(database.asked).toHaveLength(500);
    await ask(0); // held still
    expect(database.asked).toHaveLength(500);
    await ask(500); // takes the place of the oldest
    await ask(1);
    expect(database.asked).toHaveLength(501);
    await ask(0);
    expect(database.asked).toHaveLength(502);
  });

  it("holds an address asked again as the newest", async () => {
    const first = 600_000 + fresh() * 1_000;
    const ask = (i: number) => databaseStanding("/events/:id", String(first + i));
    for (let i = 0; i < MOST_HELD; i++) await ask(i);
    at(HOLD_MS.missing);
    await ask(0); // no longer held, so asked again
    await ask(500); // one leaves, and it is the second
    expect(database.asked).toHaveLength(502);
    await ask(0);
    expect(database.asked).toHaveLength(502);
  });

  it("holds no name longer than a slug can be", async () => {
    expect(await databaseStanding("/tools/:slug", "x".repeat(300))).toBe("missing");
    expect(await databaseStanding("/tools/:slug", "x".repeat(301))).toBe("unknown");
    expect(database.asked).toHaveLength(1);
  });
});
