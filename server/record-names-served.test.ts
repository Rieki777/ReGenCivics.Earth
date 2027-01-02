/**
 * The title an event, a tool, a play and a forum topic answer with before the
 * app runs, over real HTTP through the page handler (serveStatic in
 * server/_core/vite.ts).
 *
 * A public record answers with its own name, in the title its page sets once
 * it has loaded. The name comes with the one question that is asked whether
 * the record is there (server/lib/recordQuestions.ts). A cancelled event, a
 * record that is not public and a name nobody has answer without it, and so
 * does every address when the database gives no answer in time.
 *
 * The handler, the questions and the page's words are the real ones. The
 * database is a stand-in at the driver's edge
 * (server/test-fixtures/record-database.ts).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { getTableColumns } from "drizzle-orm";
import { get as httpGet, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const made = vi.hoisted(() => ({ getDb: async (): Promise<unknown> => null }));
vi.mock("./db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./db")>()),
  getDb: () => made.getDb(),
}));
// United Planet's edited words are another question to the database, and not one this file is about.
vi.mock("./lib/upWords", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./lib/upWords")>()),
  startUpWords: () => {},
  upWordsForPage: async () => null,
}));
import { serveStatic } from "./_core/vite";
import { LONGEST_TITLE, pageHead } from "./lib/pageHead";
import { recordAnswer } from "./lib/recordExists";
import { RECORDS, addressOf, recordDatabase } from "./test-fixtures/record-database";
import { events, forumCategories, plays, recordings, regenTools } from "../drizzle/schema";
import { COOKIE_NAME } from "@shared/const";
import { fullPageTitle, RECORD_HEADS } from "@shared/pageHeads";

const SHELL = `<!doctype html>
<html lang="en">
  <head>
    <title>Fixture shell</title>
    <meta name="description" content="Fixture shell." />
    <link rel="canonical" href="https://regencivics.earth/" />
    <meta property="og:url" content="https://regencivics.earth/" />
    <meta property="og:title" content="Fixture shell" />
    <meta property="og:description" content="Fixture shell." />
    <meta property="og:image" content="https://regencivics.earth/og-default.jpg" />
    <meta name="twitter:title" content="Fixture shell" />
    <meta name="twitter:description" content="Fixture shell." />
    <script nonce="{{NONCE}}">1</script>
  </head>
  <body><div id="root"></div></body>
</html>`;

const NONCE = "nonce-of-this-answer";
const CRAWLER = { "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)" };
const BROWSER = { "sec-fetch-mode": "navigate", "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36" };

let server: Server;
let port = 0;
let buildDir = "";
let database = recordDatabase();
let n = 0;
const fresh = () => (n += 1);
/** The clock stands still, an hour later in each test, so nothing held in one reaches the next. */
let now = Date.UTC(2027, 5, 1);

beforeAll(async () => {
  // No database stands behind this file, also where the run has one.
  vi.stubEnv("DATABASE_URL", "");
  buildDir = fs.mkdtempSync(path.join(os.tmpdir(), "record-names-"));
  fs.writeFileSync(path.join(buildDir, "index.html"), SHELL);
  const app = express();
  app.use((_req, res, next) => {
    res.locals.nonce = NONCE;
    next();
  });
  serveStatic(app, buildDir);
  await new Promise<void>((done) => {
    server = app.listen(0, "127.0.0.1", () => done());
  });
  port = (server.address() as AddressInfo).port;
  // The questions are loaded on first use. A browser waits a tenth of a second, and loading them here takes longer.
  await get("/tools/first-of-all");
}, 60_000);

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

afterAll(async () => {
  vi.unstubAllEnvs();
  if (server) await new Promise<void>((done) => server.close(() => done()));
  if (buildDir) fs.rmSync(buildDir, { recursive: true, force: true });
});

type Answer = { status: number; headers: Record<string, unknown>; body: string };

function get(pathname: string, headers: Record<string, string> = {}): Promise<Answer> {
  return new Promise((done, fail) => {
    httpGet({ host: "127.0.0.1", port, path: pathname, agent: false, headers }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => {
        body += chunk;
      });
      res.on("end", () => {
        const { date: _date, ...rest } = res.headers;
        done({ status: res.statusCode ?? 0, headers: rest, body });
      });
    }).on("error", fail);
  });
}

/** As the served file spells it, escapes and all. */
const rawTitle = ({ body }: Answer) => /<title>([^<]*)<\/title>/.exec(body)?.[1];
const unescape = (s = "") => s.replace(/&#123;/g, "{").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const title = (answer: Answer) => unescape(rawTitle(answer));
const meta = ({ body }: Answer, key: string) =>
  unescape(new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`).exec(body)?.[1]);

const source = (file: string) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8").replace(/\s+/g, " ");

/** Each family: where its name is, a public record, and what follows the name in the title. */
const NAMED = [
  { route: "/events/:id", key: "events", columns: "`id`, `status`, `title`", address: "/events/3", name: "Seed Swap by the River", after: " | ReGen Civics" },
  { route: "/tools/:slug", key: "regen_tools", columns: "`id`, `status`, `name`", address: "/tools/gitcoin", name: "Gitcoin", after: " | Tools Library | ReGen Civics" },
  { route: "/plays/:slug", key: "plays", columns: "`id`, `status`, `name`", address: "/plays/the-kibbutz-play", name: "The Kibbutz Play", after: " | Plays | ReGen Civics" },
  { route: "/community/c/:slug", key: "forumCategories", columns: "`id`, `name`", address: "/community/c/general", name: "General Discussion", after: " | ReGen Civics Community" },
] as const;
type Named = (typeof NAMED)[number];

/** A public record with this name, at an address nobody has opened. */
function recordNamed({ route, key }: Named, name: string): string {
  const id = route === "/events/:id" ? String(700_000 + fresh()) : `zz-named-${fresh()}`;
  database.rows.set(`${key} ${id}`, route === "/events/:id" ? [Number(id), "upcoming", name] : route === "/community/c/:slug" ? [1, name] : [1, "approved", name]);
  return route.replace(/:\w+/, id);
}

describe.each(NAMED)("$route", (family) => {
  const { route, key, columns, address, name, after } = family;
  const ofTheFamily = { title: fullPageTitle(RECORD_HEADS[route].title), description: RECORD_HEADS[route].description };

  it("answers with the record's name in the tab and on a shared link's card, and asks once", async () => {
    for (const headers of [{}, CRAWLER, BROWSER]) {
      for (const at of [address, `${address}/`, `${address}?ref=abc`]) {
        const res = await get(at, headers);
        expect(res.status).toBe(200);
        for (const words of [title(res), meta(res, "og:title"), meta(res, "twitter:title")]) expect(words).toBe(`${name}${after}`);
        for (const words of ["description", "og:description", "twitter:description"]) expect(meta(res, words)).toBe(ofTheFamily.description);
        expect(res.body.split("<title>")).toHaveLength(2);
      }
    }
    expect(database.asked).toHaveLength(1);
    expect(database.asked[0].sql).toBe(`select ${columns} from \`${key}\` where ${`\`${key}\`.\`${route === "/events/:id" ? "id" : "slug"}\``} = ? limit ?`);
  });

  it("escapes a name once, whatever somebody wrote in it", async () => {
    const written = {
      "<script>alert(1)</script>": "&lt;script&gt;alert(1)&lt;/script&gt;",
      '</title><base href="//x">': "&lt;/title&gt;&lt;base href=&quot;//x&quot;&gt;",
      "{{NONCE}} $& $' $1": "&#123;&#123;NONCE}} $&amp; $' $1",
      "Oak &amp; Ash": "Oak &amp; Ash",
      "Oak & Ash": "Oak &amp; Ash",
      "It&#39;s &quot;on&quot;": "It's &quot;on&quot;",
      "&amp;lt;b&amp;gt;": "&amp;lt;b&amp;gt;",
      " Two\r\nlines\tand\u0000 more ": "Two lines and more",
      "\u202Egnp\u202C.exe": "gnp.exe",
    };
    for (const [raw, served] of Object.entries(written)) {
      const res = await get(recordNamed(family, raw), CRAWLER);
      expect(rawTitle(res), raw).toBe(`${served}${after}`);
      for (const property of ["og:title", "twitter:title"]) expect(res.body).toContain(`="${property}" content="${served}${after}"`);
      // The shell's one script and the page's own, and no element a name made.
      expect(res.body).not.toMatch(/<script>alert|<base /);
      expect(res.body.split('<link rel="canonical"')).toHaveLength(2);
      const nonces = res.body.split(NONCE).length;
      expect(nonces).toBe((await get(address, CRAWLER)).body.split(NONCE).length);
    }
  });

  it("cuts a long name at a word, and keeps the title under 65 characters", async () => {
    const room = LONGEST_TITLE - after.length;
    expect(LONGEST_TITLE).toBe(64);
    const whole = `${"ab ".repeat(40)}`.slice(0, room - 1).trimEnd().padEnd(room, "x");
    expect(title(await get(recordNamed(family, whole), CRAWLER))).toBe(`${whole}${after}`);

    const words = "Regenerating the watershed together, one garden and one spring at a time, for everybody who lives along it";
    const cut = title(await get(recordNamed(family, words), CRAWLER));
    const kept = cut.slice(0, -after.length);
    expect(cut.length).toBeLessThan(65);
    expect(kept).toMatch(/\w…$/);
    expect(kept.length).toBeGreaterThan(room / 2);
    expect(words.startsWith(kept.slice(0, -1))).toBe(true);
    expect(words[kept.length - 1]).toMatch(/[ ,]/); // a word's end

    // One word with no end in sight, and letters that take two places each: none is cut through.
    expect(title(await get(recordNamed(family, "x".repeat(300)), CRAWLER))).toBe(`${"x".repeat(room - 1)}…${after}`);
    expect(title(await get(recordNamed(family, "\u{1F331}".repeat(75)), CRAWLER))).toBe(`${"\u{1F331}".repeat(room - 1)}…${after}`);
    // An entity counts as the one letter it stands for, and the cut never falls inside it.
    expect(title(await get(recordNamed(family, "&amp;".repeat(room)), CRAWLER))).toBe(`${"&".repeat(room)}${after}`);
  });

  it("keeps the family's title when a name has nothing to read in it", async () => {
    // A zero-width space, and marks alone that are cut down to the ellipsis.
    const unseen = String.fromCharCode(0x200b);
    for (const empty of ["", "  ", "\u202E", unseen, `${unseen} ${unseen}`, "-".repeat(60), "&amp;".repeat(60)]) {
      expect(title(await get(recordNamed(family, empty), CRAWLER)), JSON.stringify(empty)).toBe(ofTheFamily.title);
    }
    // A short name of marks prints, and its page shows it.
    expect(title(await get(recordNamed(family, "?!"), CRAWLER))).toBe(`?!${after}`);
  });

  it("keeps the family's title with no database, one that fails and one that is late", async () => {
    const open = recordNamed(family, "A name that comes late");
    made.getDb = async () => null;
    expect(title(await get(open))).toBe(ofTheFamily.title);
    made.getDb = async () => database.db;
    database.mode = "fails";
    expect(title(await get(open))).toBe(ofTheFamily.title);
    database.mode = "hangs";
    const late = await get(open, BROWSER);
    expect([late.status, title(late), late.body.includes("comes late")]).toEqual([200, ofTheFamily.title, false]);
    // The answer that came late has the name for the next visitor, and nothing more is asked.
    await database.release();
    expect(title(await get(open, BROWSER))).toBe(`A name that comes late${after}`);
    expect(database.asked).toHaveLength(2);
  });

  it("holds the name as long as the answer it came with, which is ten minutes", async () => {
    const open = recordNamed(family, "The first name");
    const row = database.rows.get(`${key} ${open.split("/").at(-1)}`)!;
    expect(title(await get(open))).toBe(`The first name${after}`);
    row[row.length - 1] = "The second name";
    vi.setSystemTime(now + 599_999);
    expect(title(await get(open))).toBe(`The first name${after}`);
    expect(database.asked).toHaveLength(1);
    vi.setSystemTime(now + 600_000);
    expect(title(await get(open))).toBe(`The second name${after}`);
    expect(database.asked).toHaveLength(2);
  });

  it("asks nothing for a visitor with a session, who gets the family's title", async () => {
    const res = await get(address, { cookie: `theme=dark; ${COOKIE_NAME}=made-up` });
    expect([res.status, title(res)]).toEqual([200, ofTheFamily.title]);
    for (const host of ["up.regencivics.earth", "core.regencivics.earth"]) expect((await get(address, { host })).body).not.toContain(name);
    expect(database.asked).toEqual([]);
  });
});

describe("a record that is not public", () => {
  it.each(["/tools/new-tool", "/tools/old-tool", "/plays/new-play", "/plays/old-play"])("%s answers like a name nobody has, to the last byte", async (address) => {
    const [, space, slug] = address.split("/");
    const name = String(database.rows.get(`${space === "tools" ? "regen_tools" : "plays"} ${slug}`)![2]);
    expect(name).toMatch(/^A (tool|play) /);
    for (const headers of [{}, CRAWLER, BROWSER]) {
      const nobody = await get(`/${space}/zz-nobody-has-this`, headers);
      const hidden = await get(address, headers);
      expect(nobody.status).toBe(404);
      expect(hidden).toEqual(nobody);
      expect(JSON.stringify(hidden)).not.toContain(name);
    }
    expect(database.asked.map(({ key }) => key)).toEqual(["zz-nobody-has-this", slug]);
  });

  it("a cancelled event answers 200 with the family's words, as it does when nothing is known about it", async () => {
    for (const headers of [{}, CRAWLER, BROWSER]) {
      made.getDb = async () => null;
      vi.setSystemTime(now += 3_600_000);
      const unknown = await get("/events/4", headers);
      made.getDb = async () => database.db;
      const cancelled = await get("/events/4", headers);
      expect(cancelled.status).toBe(200);
      expect(cancelled).toEqual(unknown);
      expect(title(cancelled)).toBe(RECORD_HEADS["/events/:id"].title);
      expect(JSON.stringify(cancelled)).not.toContain("called off");
    }
    expect(database.asked).toHaveLength(3);
  });

  it("the name leaves the title when an event is cancelled or a tool is taken down", async () => {
    expect(title(await get("/events/3"))).toContain("Seed Swap");
    expect(title(await get("/tools/gitcoin"))).toContain("Gitcoin");
    database.rows.set("events 3", [3, "cancelled", "Seed Swap by the River"]);
    database.rows.set("regen_tools gitcoin", [1, "rejected", "Gitcoin"]);
    vi.setSystemTime(now + 600_000);
    const event = await get("/events/3");
    expect([event.status, title(event)]).toEqual([200, RECORD_HEADS["/events/:id"].title]);
    const tool = await get("/tools/gitcoin");
    expect([tool.status, tool.body.includes("Gitcoin")]).toEqual([404, false]);
  });
});

describe("the families that keep their own title", () => {
  const withNames = new Set<string>(NAMED.map(({ route }) => route));

  it.each(RECORDS.filter(({ route }) => !withNames.has(route)))("$route from $table: no name is asked for", async ({ route, real }) => {
    // A public campaign's own address is a redirect, and its project's page has a title from its words.
    const res = await get(addressOf(route, real), CRAWLER);
    expect(res.status).toBe(200);
    if (RECORD_HEADS[route]) expect(title(res)).toBe(fullPageTitle(RECORD_HEADS[route].title));
    // The question alone: a project's words ask for their own. An hour later nothing is held.
    database.asked.length = 0;
    vi.setSystemTime(now + 3_600_000);
    expect(await recordAnswer(addressOf(route, real))).toEqual({ standing: "exists" });
    expect(database.asked).toHaveLength(1);
    const [{ sql }] = database.asked;
    expect(sql.slice(0, sql.indexOf(" from "))).not.toMatch(/title|name|description/i);
  });

  it("a video is known by the form of its id alone, so nothing is asked and nothing is named", async () => {
    for (const id of ["IiGZBOB8QlM", "dQw4w9WgXcQ"]) {
      const res = await get(`/watch/${id}`, CRAWLER);
      expect([res.status, title(res)]).toEqual([200, RECORD_HEADS["/watch/:videoId"].title]);
    }
    expect(database.asked).toEqual([]);
    // The page sets no title, and a recording's row does not say whether its video is listed.
    expect(source("client/src/pages/Watch.tsx")).not.toMatch(/<SEO |document\.title/);
    expect(Object.keys(getTableColumns(recordings)).filter((column) => /visib|hidden|private|privacy|listed|public/i.test(column))).toEqual([]);
  });

  it("a name that is handed in for another family's address is left out", () => {
    for (const route of Object.keys(RECORD_HEADS).filter((r) => !withNames.has(r))) {
      expect(pageHead(route.replace(/:\w+\??/, "zz-some-name"), "A member's name"), route).toEqual(
        { ...RECORD_HEADS[route], title: fullPageTitle(RECORD_HEADS[route].title) },
      );
    }
    expect(pageHead("/tools/submit", "A member's name")?.title).toBe("Submit a Tool | ReGen Civics");
  });
});

describe("the pages and the tables the titles are held to", () => {
  it("the title is the one the page sets once it has loaded", () => {
    expect(source("client/src/pages/EventDetail.tsx")).toContain("<SEO title={`${event.title} | ReGen Civics`}");
    expect(source("client/src/pages/ToolDetail.tsx")).toContain("<SEO title={`${tool.name} | Tools Library | ReGen Civics`}");
    expect(source("client/src/pages/PlayDetail.tsx")).toContain("<SEO title={`${play.name} | Plays | ReGen Civics`}");
    // A topic's page sets none: its heading is the topic's name, and a post in it ends its title this way.
    const topic = source("client/src/pages/CommunityCategory.tsx");
    expect(topic).not.toMatch(/<SEO |document\.title/);
    expect(topic).toContain("> {category.name} </h1>");
    expect(source("client/src/pages/CommunityPost.tsx")).toContain("title={`${decodeEntities(post.title)} | ReGen Civics Community`}");
  });

  it("no table has a column that hides a row in another way than the status the question reads", () => {
    // A column added here for members alone, or for a private gathering, has to come into the question too.
    for (const table of [events, forumCategories, regenTools, plays]) {
      expect(Object.keys(getTableColumns(table)).filter((column) => /visib|hidden|private|privacy|member|listed|public|draft|access|demo/i.test(column))).toEqual([]);
    }
    expect(events.status.enumValues).toEqual(["upcoming", "live", "completed", "cancelled"]);
    for (const { status } of [regenTools, plays]) expect(status.enumValues).toEqual(["pending", "approved", "rejected"]);
  });
});
