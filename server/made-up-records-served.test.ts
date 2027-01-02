/**
 * What a visitor is answered at the address of a record nobody has, over real
 * HTTP through the page handler (serveStatic in server/_core/vite.ts).
 *
 * A made-up song, board, film or quest gets the answer an unknown route gets:
 * status 404, the app in the body, and a head that names the home page. A real
 * one is served as before. server/record-exists.test.ts holds the table of
 * records; this file holds the answer, and who is asked about. The families the
 * database knows are in server/database-records-served.test.ts.
 *
 * It brings a small shell of its own, as server/not-found-serving.test.ts
 * does, so it needs no build.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import { get as httpGet, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// The real table, behind a spy: some cases below ask whether it was asked at
// all, and some answer in its place.
vi.mock("./lib/recordExists", async (importOriginal) => {
  const real = await importOriginal<typeof import("./lib/recordExists")>();
  return { ...real, recordAnswer: vi.fn(real.recordAnswer) };
});
// The page's words and the limit, each the real one behind a spy, for the cases
// about how long a visitor waits.
vi.mock("./_core/crawler-content", async (importOriginal) => {
  const real = await importOriginal<typeof import("./_core/crawler-content")>();
  return { ...real, resolveCrawlerContent: vi.fn(real.resolveCrawlerContent) };
});
vi.mock("./lib/timeLimit", async (importOriginal) => {
  const real = await importOriginal<typeof import("./lib/timeLimit")>();
  return { ...real, withLimit: vi.fn(real.withLimit) };
});
import { recordAnswer } from "./lib/recordExists";
import { resolveCrawlerContent } from "./_core/crawler-content";
import { withLimit } from "./lib/timeLimit";
import { serveStatic } from "./_core/vite";
import { COOKIE_NAME } from "@shared/const";

const asked = vi.mocked(recordAnswer);
const words = vi.mocked(resolveCrawlerContent);
const limits = vi.mocked(withLimit);

const SHELL_MARKER = 'name="fixture-shell"';
const SHELL = `<!doctype html>
<html lang="en">
  <head>
    <meta ${SHELL_MARKER} content="yes" />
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
const CHURCH_HOST = "core.regencivics.earth";
const UP_HOST = "up.regencivics.earth";
const CRAWLER = "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)";
const BROWSER = { "sec-fetch-mode": "navigate", "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36" };

let server: Server;
let port = 0;
let buildDir = "";

beforeAll(async () => {
  // No database stands behind this file, also where the run has one: getDb reads the address when it is asked.
  vi.stubEnv("DATABASE_URL", "");
  buildDir = fs.mkdtempSync(path.join(os.tmpdir(), "made-up-records-"));
  fs.writeFileSync(path.join(buildDir, "index.html"), SHELL);
  const app = express();
  serveStatic(app, buildDir);
  await new Promise<void>((done) => {
    server = app.listen(0, "127.0.0.1", () => done());
  });
  port = (server.address() as AddressInfo).port;
});

afterEach(() => {
  for (const spy of [asked, words, limits]) spy.mockClear();
});

afterAll(async () => {
  vi.unstubAllEnvs();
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

/** Each family: an address of a real record, a made-up one, and an address no route fits in the same corner of the site. */
const FAMILIES = [
  { family: "a week's board", real: "/season2/week/4", madeUp: "/season2/week/99", noRoute: "/season2/week/99/made-up" },
  { family: "a film", real: "/watch/dQw4w9WgXcQ", madeUp: "/watch/999999991", noRoute: "/watch/999999991/made-up" },
  { family: "a song", real: "/hymn-book/we-are-the-land", madeUp: "/hymn-book/zz-not-here", noRoute: "/hymn-book/zz-not-here/made-up" },
  { family: "a quest", real: "/quest/saving-seeds", madeUp: "/quest/zz-not-here", noRoute: "/quest/zz-not-here/made-up" },
];

describe.each(FAMILIES)("$family", ({ real, madeUp, noRoute }) => {
  it("answers 200 for a real one, which names its own address", async () => {
    for (const address of [real, `${real}/`, `${real}?ref=abc`]) {
      const res = await get(address);
      expect(res.status, address).toBe(200);
      expect(res.body).toContain(`<link rel="canonical" href="${SITE}${real}"`);
      expect(res.body).toContain('<div id="root">');
    }
  });

  it("answers 404 for a made-up one, with the app in the body", async () => {
    for (const address of [madeUp, `${madeUp}/`, `${madeUp}?ref=abc`]) {
      const res = await get(address);
      expect(res.status, address).toBe(404);
      expect(res.body).toContain(SHELL_MARKER);
      expect(res.body).toContain('<div id="root">');
    }
  });

  it("gives a made-up one the whole answer an unknown route gets", async () => {
    const readers: Record<string, string>[] = [{}, { "user-agent": CRAWLER }, BROWSER];
    for (const headers of readers) {
      const unknownRoute = await get(noRoute, headers);
      expect(unknownRoute.status).toBe(404);
      expect(unknownRoute.body).toContain(`<link rel="canonical" href="${SITE}"`);
      expect(await get(madeUp, headers)).toEqual(unknownRoute);
      expect(unknownRoute.body).not.toContain("__crawler_content__");
    }
  });

  it("answers 200 for both with a session cookie, valid or not, and asks nothing", async () => {
    for (const cookie of [`${COOKIE_NAME}=made-up`, `theme=dark; ${COOKIE_NAME}=made-up`, `${COOKIE_NAME}=`]) {
      expect((await get(madeUp, { cookie })).status, cookie).toBe(200);
      expect((await get(real, { cookie })).status, cookie).toBe(200);
    }
    expect(asked).not.toHaveBeenCalled();
    // A cookie that is no session changes nothing.
    expect((await get(madeUp, { cookie: `theme=dark; not_${COOKIE_NAME}=1` })).status).toBe(404);
  });

  it("leaves United Planet's host and the church's to their own rules", async () => {
    const onUp = await get(madeUp, { host: UP_HOST });
    expect(onUp.status).toBe(404);
    expect((await get(real, { host: UP_HOST })).status).toBe(404);
    for (const address of [madeUp, real]) {
      const onChurch = await get(address, { host: CHURCH_HOST });
      expect(onChurch.status).toBe(301);
      expect(onChurch.headers.location).toBe(`${SITE}${address}`);
    }
    expect((await get(`/up${madeUp}`)).status).toBe(404);
    expect(asked).not.toHaveBeenCalled();
  });
});

describe("the other two sites", () => {
  it("serve their own pages with no question asked", async () => {
    expect((await get("/games", { host: UP_HOST })).status).toBe(200);
    expect((await get("/up/games")).status).toBe(200);
    expect((await get("/faith", { host: CHURCH_HOST })).status).toBe(200);
    expect(asked).not.toHaveBeenCalled();
    // The hub's own page is asked about, so the silence above means something.
    expect((await get("/glossary")).status).toBe(200);
    expect(asked).toHaveBeenCalledTimes(1);
  });
});

describe("how the address is written", () => {
  it("reads an encoded name as the page does", async () => {
    expect((await get("/hymn-book/we%2Dare%2Dthe%2Dland")).status).toBe(200);
    expect((await get("/season2/week/%34")).status).toBe(200);
    expect((await get("/season2/week/%39%39")).status).toBe(404);
    // The playlist's names are in small letters, and the player asks for the name as written.
    expect((await get("/hymn-book/We-Are-The-Land")).status).toBe(404);
  });

  it("asks nothing about an address that cannot be decoded", async () => {
    // The static middleware answers these 400, ahead of the page handler.
    // The table says unknown for them as well (server/record-exists.test.ts).
    for (const address of ["/hymn-book/%E0%A4%A", "/watch/%zz", "/quest/made-up%"]) {
      expect((await get(address)).status, address).toBe(400);
    }
    expect(asked).not.toHaveBeenCalled();
  });
});

describe("families whose standing is unknown: nobody judges them, or there is no database to ask", () => {
  it.each([
    "/blog/made-up-post",
    "/tools/made-up-tool",
    "/events/999999991",
    "/checkin/made-up-token",
    "/bridge/hypha/made-up-key",
    "/community/tag/made-up-tag",
  ])("answers 200 for %s", async (address) => {
    expect((await get(address)).status).toBe(200);
  });
});

describe("the question itself", () => {
  const late = () => new Promise<never>(() => {});

  it("is asked with the address alone, and never for a route the app lacks", async () => {
    await get("/watch/999999991/?ref=abc");
    expect(asked.mock.calls).toEqual([["/watch/999999991"]]);
    asked.mockClear();
    for (const address of ["/totally-made-up-route", "/404", "/learn/made-up-article"]) expect((await get(address)).status).toBe(404);
    expect(asked).not.toHaveBeenCalled();
  });

  it("leaves the page at 200 when it fails", async () => {
    asked.mockRejectedValueOnce(new Error("no answer"));
    expect((await get("/watch/999999991")).status).toBe(200);
  });

  it("leaves the page at 200 when it is late, alone or with the page's words", async () => {
    asked.mockImplementationOnce(late);
    expect((await get("/watch/999999991", BROWSER)).status).toBe(200);
    asked.mockImplementationOnce(late);
    words.mockImplementationOnce(late);
    expect((await get("/watch/999999991", BROWSER)).status).toBe(200);
  });

  it("is asked side by side with the page's words, so nobody waits for one and then the other", async () => {
    // Each question looks, before it answers, whether the other was asked too.
    const turn = () => new Promise<void>((done) => setImmediate(done));
    const seen: string[] = [];
    words.mockImplementationOnce(async () => {
      await turn();
      if (asked.mock.calls.length === 1) seen.push("the words saw the record asked about");
      return null;
    });
    asked.mockImplementationOnce(async () => {
      await turn();
      if (words.mock.calls.length === 1) seen.push("the record saw the words asked for");
      return { standing: "missing" };
    });
    expect((await get("/watch/999999991", BROWSER)).status).toBe(404);
    expect(seen.sort()).toEqual(["the record saw the words asked for", "the words saw the record asked about"]);
  });

  it.each([
    ["a person's browser a tenth of a second", BROWSER, 100],
    ["a program four seconds", { "user-agent": CRAWLER }, 4_000],
  ])("has the same limit as the page's words: %s", async (_who, headers, ms) => {
    // The limits are read from the calls, so a busy machine changes nothing.
    words.mockResolvedValueOnce(null);
    expect((await get("/watch/999999991", headers)).status).toBe(404);
    expect(limits.mock.calls.map(([limit]) => limit)).toEqual([ms, ms]);
  });

  it("takes the page's own words, picture and canonical away when the record is missing", async () => {
    // /season2 has all three. Its record cannot be missing, so the answer is given here in the table's place.
    const headers = { "user-agent": CRAWLER };
    const there = await get("/season2", headers);
    expect(there.status).toBe(200);
    expect(there.body).toContain("__crawler_content__");
    expect(there.body).toContain("/season2/hero.jpg");
    expect(there.body).toContain(`<link rel="canonical" href="${SITE}/season2"`);
    asked.mockResolvedValueOnce({ standing: "missing" });
    const gone = await get("/season2", headers);
    expect(gone.status).toBe(404);
    expect(gone.body).not.toContain("__crawler_content__");
    expect(gone.body).not.toContain("/season2/hero.jpg");
    expect(gone.body).not.toContain("application/ld+json");
    expect(gone.body).toContain(`<link rel="canonical" href="${SITE}"`);
    expect(gone.body).toContain('<div id="root">');
  }, 30_000);
});
