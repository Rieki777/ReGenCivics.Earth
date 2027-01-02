/**
 * What a visitor is answered at the address of a record only the database
 * knows, over real HTTP through the page handler (serveStatic in
 * server/_core/vite.ts).
 *
 * The pages, the table and the questions are the real ones. The database is a
 * stand-in at the driver's edge (server/test-fixtures/record-database.ts). A
 * record that exists and is not public gets, to the last character, the answer
 * of one nobody has. The questions by themselves are in
 * server/record-questions.test.ts, and the families the code knows are in
 * server/made-up-records-served.test.ts.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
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
// Words that name the address they are for, so an answer that kept them gives itself away.
vi.mock("./_core/crawler-content", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./_core/crawler-content")>()),
  resolveCrawlerContent: async (address: string) =>
    matchesAppRoute(address)
      ? { title: `Words of ${address}`, description: `About ${address}`, bodyHtml: `<p>__words__ ${address}</p>`, jsonld: { "@id": address } }
      : null,
}));
// United Planet's edited words are another question to the database, and not one this file is about.
vi.mock("./lib/upWords", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./lib/upWords")>()),
  startUpWords: () => {},
  upWordsForPage: async () => null,
}));
import { serveStatic } from "./_core/vite";
import { campaignRedirectMiddleware } from "./lib/campaign-redirect";
import { RECORDS, addressOf, recordDatabase } from "./test-fixtures/record-database";
import { matchesAppRoute } from "@shared/appRoutes";
import { COOKIE_NAME } from "@shared/const";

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
  </head>
  <body><div id="root"></div></body>
</html>`;

const SITE = "https://regencivics.earth";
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
  buildDir = fs.mkdtempSync(path.join(os.tmpdir(), "database-records-"));
  fs.writeFileSync(path.join(buildDir, "index.html"), SHELL);
  const app = express();
  // The redirect stands ahead of the pages, as in server/_core/index.ts, and reads the same rows.
  app.use(campaignRedirectMiddleware(async (id) => {
    const row = database.rows.get(`campaigns ${id}`);
    if (!row) return null;
    const date = (value: string | number | null) => (value ? new Date(String(value)) : null);
    return { id, status: row[1] as "active", startedAt: date(row[2]), publishedAt: date(row[3]), applicationId: null, projectName: "A private name", title: "A private name" };
  }));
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
  if (server) await new Promise<void>((done) => server.close(() => done()));
  if (buildDir) fs.rmSync(buildDir, { recursive: true, force: true });
});

type Answer = { status: number; headers: Record<string, unknown>; body: string };

/** One GET, sent with the address exactly as written here. */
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

// A public campaign answers a redirect before the page is reached, except at an address that ends in a slash.
const openAddress = (route: string, real: string) => `${addressOf(route, real)}${route === "/campaign/:id" ? "/" : ""}`;

describe.each(RECORDS)("$route from $table", ({ route, real, hidden, madeUp }) => {
  it("answers 200 for a public record, in its own words", async () => {
    const own = addressOf(route, real);
    const addresses = [openAddress(route, real), `${own}/?ref=abc`, ...(route === "/campaign/:id" ? [] : [`${own}?ref=abc`])];
    for (const address of addresses) {
      for (const headers of [{}, CRAWLER, BROWSER]) {
        const res = await get(address, headers);
        expect(res.status, address).toBe(200);
        expect(res.body).toContain(`<link rel="canonical" href="${SITE}${own}"`);
        expect(res.body).toContain("__words__");
      }
    }
    expect(database.asked).toHaveLength(1);
  });

  it("answers a made-up name and every hidden record with the whole answer an unknown route gets", async () => {
    const nobody = addressOf(route, madeUp(fresh()));
    for (const headers of [{}, CRAWLER, BROWSER]) {
      const unknownRoute = await get(`${nobody}/made-up/made-up`, headers);
      expect(unknownRoute.status).toBe(404);
      expect(unknownRoute.body).toContain('<div id="root">');
      expect(unknownRoute.body).toContain(`<link rel="canonical" href="${SITE}"`);
      for (const [why, address] of [["made up", nobody], ["with a slash", `${nobody}/`], ...Object.entries(hidden).map(([w, name]) => [w, addressOf(route, name)])]) {
        expect(await get(address, headers), why).toEqual(unknownRoute);
      }
    }
    expect(database.asked).toHaveLength(1 + Object.keys(hidden).length);
  });

  it("answers 200 with no database, with one that fails and with one that is late", async () => {
    const address = () => addressOf(route, madeUp(fresh()));
    made.getDb = async () => null;
    expect((await get(address())).status).toBe(200);
    made.getDb = async () => database.db;
    database.mode = "fails";
    expect((await get(address())).status).toBe(200);
    database.mode = "hangs";
    const late = address();
    expect((await get(late, BROWSER)).status).toBe(200);
    // The answer that came late is there for the next visitor.
    await database.release();
    expect((await get(late, BROWSER)).status).toBe(404);
    expect(database.asked).toHaveLength(2);
  });

  it("asks nothing for a visitor with a session, or on the other two hosts", async () => {
    for (const name of [madeUp(fresh()), ...Object.values(hidden)]) {
      const address = addressOf(route, name);
      expect((await get(address, { cookie: `theme=dark; ${COOKIE_NAME}=made-up` })).status).toBe(200);
      expect((await get(address, { host: "up.regencivics.earth" })).status).toBe(404);
      expect((await get(address, { host: "core.regencivics.earth" })).status).toBe(301);
    }
    expect(database.asked).toEqual([]);
  });
});

describe("a campaign's old address", () => {
  it("leads a public campaign to its project, and tells a hidden one from a made-up one by nothing", async () => {
    const open = await get("/campaign/82?ref=abc");
    expect(open.status).toBe(301);
    const nobody = await get(`/campaign/${900_000_000 + fresh()}?ref=abc`);
    expect(nobody.status).toBe(404);
    for (const id of [80, 81, 83, 84]) expect(await get(`/campaign/${id}?ref=abc`)).toEqual(nobody);
    expect(nobody.body).not.toContain("A private name");
  });
});

describe("the share picture", () => {
  it.each([
    ["/community/post/700", "type=forum&amp;id=700", "/community/post/701"],
    ["/project/31-hill-farm", "type=project&amp;key=31-hill-farm", "/project/32-quiet-farm"],
  ])("%s has its own, and a missing one has its section's", async (real, card, missing) => {
    expect((await get(real)).body).toContain(`/api/og?${card}`);
    const gone = await get(missing);
    expect(gone.status).toBe(404);
    expect(gone.body).toMatch(/<meta property="og:image" content="[^"?]+"/);
  });
});

describe("an article in the database", () => {
  it("is not judged at an address with a preview token", async () => {
    for (const query of ["?preview=a-token", "?ref=abc&preview=wrong", "?preview"]) {
      expect((await get(`/blog/a-draft${query}`)).status, query).toBe(200);
      expect((await get(`/blog/a-draft/${query}`)).status, query).toBe(200);
    }
    expect(database.asked).toEqual([]);
    expect((await get("/blog/a-draft?previews=1")).status).toBe(404);
    // The token is the blog's alone.
    expect((await get("/tools/new-tool?preview=a-token")).status).toBe(404);
  });
});

describe("pages with an address of their own", () => {
  it.each(["/plays/submit", "/tools/submit", "/gov/create"])("%s answers 200 and nothing is asked", async (page) => {
    for (const address of [page, `${page}/`]) expect((await get(address)).status).toBe(200);
    expect(database.asked).toEqual([]);
  });
});

describe("a crowd of made-up addresses", () => {
  const made = () => `/events/${900_000_000 + fresh()}`;

  it("has four questions out at the most, and the fifth visitor gets the page at 200", async () => {
    database.mode = "hangs";
    const four = Array.from({ length: 4 }, made);
    for (const res of await Promise.all(four.map((address) => get(address, BROWSER)))) expect(res.status).toBe(200);
    expect(database.asked).toHaveLength(4);
    const fifth = made();
    expect((await get(fifth, CRAWLER)).status).toBe(200);
    expect(database.asked).toHaveLength(4);
    database.mode = "answers";
    await database.release();
    expect((await get(fifth, CRAWLER)).status).toBe(404);
    expect((await get(four[0], CRAWLER)).status).toBe(404);
    expect(database.asked).toHaveLength(5);
  });

  it("asks once for everyone at one address", async () => {
    const same = made();
    database.mode = "hangs";
    const waiting = Array.from({ length: 8 }, () => get(same, CRAWLER));
    // Time for all eight to arrive while the one question is out.
    await new Promise((done) => setTimeout(done, 300));
    await database.release();
    const answers = await Promise.all(waiting);
    expect(answers.map(({ status }) => status)).toEqual(Array(8).fill(404));
    expect(database.asked).toHaveLength(1);
  });

  it("finds a record thirty seconds after its address was missing", async () => {
    const id = 900_000_000 + fresh();
    expect((await get(`/events/${id}`)).status).toBe(404);
    database.rows.set(`events ${id}`, [id, "upcoming", "Made a moment ago"]);
    vi.setSystemTime(now + 29_999);
    expect((await get(`/events/${id}`)).status).toBe(404);
    vi.setSystemTime(now + 30_000);
    expect((await get(`/events/${id}`)).status).toBe(200);
    expect(database.asked).toHaveLength(2);
  });
});
