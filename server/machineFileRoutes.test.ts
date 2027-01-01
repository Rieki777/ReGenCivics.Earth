/**
 * Which host gets which file (server/lib/machineFileRoutes.ts), over real
 * HTTP: a bare express app set up as server/_core/index.ts sets its own, the
 * one register call with a fixed state and a fixed clock, then three handlers
 * standing where the hub's own robots.txt, sitemap and feed are registered.
 * No database, no build.
 *
 * Requests go through node:http, because fetch cannot set the Host header.
 */
import express from "express";
import { existsSync, readFileSync } from "node:fs";
import { request as httpRequest, type IncomingHttpHeaders, type Server } from "node:http";
import net from "node:net";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FOUNDER, ORG } from "@shared/entities";
import { LIVE_PAUSE_NOTICE, LIVE_PAUSE_ONE } from "@shared/livePause";
import { NUMBERS_LEAD } from "@shared/machinePages";
import { SITE_ORIGIN } from "@shared/siteContext";
import { UP_SITE_NAME } from "@shared/upMeta";
import { UP_ORIGIN } from "@shared/upRoutes";
import { questLineKey, type UpWords } from "@shared/upWords";
import { CORE_SITE_URL } from "@shared/villageOsOffer";
import { CORE_ROBOTS, CORE_SITEMAP } from "./lib/coreMachineFiles";
import { unknownFacts, type LiveFacts, type PublishedNumber } from "./lib/liveFacts";
import { HUB_LLMS_LAST_RESORT, renderHubLlms } from "./lib/llmsHub";
import {
  CORE_FILES_CACHE,
  EDGE_HOLD,
  HUB_LLMS_CACHE,
  SHORT_HOLD_CACHE,
  UP_FILES_CACHE,
  firstThatRenders,
  hostKindOf,
  registerMachineFileRoutes,
} from "./lib/machineFileRoutes";
import { UP_LLMS_LAST_RESORT, UP_SITEMAP_LAST_RESORT, renderUpLlms, renderUpRobots, renderUpSitemap } from "./lib/upMachineFiles";
import { shapeProblems } from "./test-fixtures/llmsTxt";

// United Planet's renders, which a test can make throw. Its files read no state and no clock, so nothing a
// request carries can do that.
const broken = vi.hoisted(() => ({ unitedPlanet: false }));
vi.mock("./lib/upMachineFiles", async (importOriginal) => {
  const real = await importOriginal<typeof import("./lib/upMachineFiles")>();
  const unlessBroken =
    <A extends unknown[]>(render: (...args: A) => string) =>
    (...args: A): string => {
      if (broken.unitedPlanet) throw new Error("made to throw by the test");
      return render(...args);
    };
  return { ...real, renderUpLlms: unlessBroken(real.renderUpLlms), renderUpSitemap: unlessBroken(real.renderUpSitemap) };
});

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

const HUB_HOST = "regencivics.earth";
const UP_HOST = "up.regencivics.earth";
const CHURCH_HOST = "core.regencivics.earth";

const NOW = new Date("2026-12-23T12:00:00Z");
/** Everything paused, examples only, no number, the code link off. */
const TODAY: LiveFacts = {
  series: { known: true, season2Paused: true, openAccessPaused: true },
  circle: { known: true, paused: true },
  campaigns: { known: true, examples: true, real: false, realOpen: false },
  numbers: [],
  villageOs: { repoUrl: null, setupPromptUrl: null, guideUrl: null, starterKitUrl: null },
};

// What the handler is given. Each test sets what it needs, and beforeEach puts these back.
let facts: () => Promise<LiveFacts>;
let clock: () => Date;
let upWords: () => Promise<UpWords | null>;
const asked = { facts: 0, upWords: 0 };

const SENTINEL = "answered by the handler registered after";
let server: Server;
let port = 0;

beforeAll(async () => {
  const app = express();
  // As server/_core/index.ts sets them.
  app.set("etag", "strong");
  app.set("trust proxy", 1);
  // What Express itself takes the host to be. With one proxy trusted it follows a forwarded-host header.
  app.get("/host-as-express-reads-it", (req, res) => {
    res.type("text/plain").send(req.hostname);
  });
  registerMachineFileRoutes(app, {
    readFacts: () => {
      asked.facts += 1;
      return facts();
    },
    now: () => clock(),
    readUpWords: () => {
      asked.upWords += 1;
      return upWords();
    },
  });
  for (const file of ["/robots.txt", "/sitemap.xml", "/feed.xml"]) {
    app.get(file, (_req, res) => {
      res.type("text/plain").send(`${SENTINEL}: ${file}`);
    });
  }
  app.use((_req, res) => {
    res.status(404).type("text/plain").send(`${SENTINEL}: nothing`);
  });
  await new Promise<void>((done) => {
    server = app.listen(0, "127.0.0.1", () => done());
  });
  const address = server.address();
  port = typeof address === "object" && address ? address.port : 0;
});

afterAll(async () => {
  if (server) await new Promise<void>((done) => server.close(() => done()));
});

beforeEach(() => {
  facts = async () => TODAY;
  clock = () => NOW;
  upWords = async () => null;
  asked.facts = 0;
  asked.upWords = 0;
  broken.unitedPlanet = false;
});

afterEach(() => {
  vi.restoreAllMocks();
});

type Answer = { status: number; headers: IncomingHttpHeaders; body: string };

/** One request, with the Host header a request to one of our hosts would carry. `at` is another server's port. */
function ask(
  pathname: string,
  opts: { host?: string; method?: "GET" | "HEAD"; headers?: Record<string, string>; at?: number } = {},
): Promise<Answer> {
  return new Promise((done, fail) => {
    const req = httpRequest(
      {
        host: "127.0.0.1",
        port: opts.at ?? port,
        path: pathname,
        method: opts.method ?? "GET",
        agent: false,
        headers: { ...(opts.host ? { host: opts.host } : {}), ...opts.headers },
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => {
          body += chunk;
        });
        res.on("end", () => done({ status: res.statusCode ?? 0, headers: res.headers, body }));
      },
    );
    req.on("error", fail);
    req.end();
  });
}

/** A request that carries no Host header at all, which HTTP/1.0 allows: the status line and the body. */
function askWithoutHost(pathname: string): Promise<{ statusLine: string; body: string }> {
  return new Promise((done, fail) => {
    const socket = net.connect(port, "127.0.0.1", () => {
      socket.write(`GET ${pathname} HTTP/1.0\r\n\r\n`);
    });
    let raw = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      raw += chunk;
    });
    socket.on("end", () => {
      const at = raw.indexOf("\r\n\r\n");
      done({ statusLine: raw.slice(0, raw.indexOf("\r\n")), body: at < 0 ? "" : raw.slice(at + 4) });
    });
    socket.on("error", fail);
  });
}

const firstLine = (text: string): string => text.split("\n")[0];
const hubFile = (state: LiveFacts = TODAY): string => renderHubLlms(state, NOW);
const churchFile = (state: LiveFacts = TODAY): string => renderHubLlms(state, NOW, { namesPeople: false });

describe("llms.txt, by host", () => {
  it("the hub's host gets the hub's file", async () => {
    const res = await ask("/llms.txt", { host: HUB_HOST });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(res.headers["cache-control"]).toBe(HUB_LLMS_CACHE);
    expect(res.headers["cdn-cache-control"]).toBe(EDGE_HOLD);
    expect(res.headers.etag).toMatch(/^"[^"]+"$/);
    expect(res.headers["last-modified"]).toBeUndefined();
    expect(res.headers["x-robots-tag"]).toBeUndefined();
    expect(firstLine(res.body)).toBe(`# ${ORG.name}`);
    expect(res.body).toBe(hubFile());
    expect(res.body).toContain(`${LIVE_PAUSE_NOTICE.heading}.`);
    expect(asked.facts).toBe(1);
    expect(asked.upWords).toBe(0);
  });

  it.each([UP_HOST, "up.localhost:3999", "UP.RegenCivics.Earth"])("United Planet's host gets its own file (%s)", async (host) => {
    const res = await ask("/llms.txt", { host });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(res.headers["cache-control"]).toBe(UP_FILES_CACHE);
    expect(res.headers["cdn-cache-control"]).toBeUndefined();
    expect(res.headers.etag).toMatch(/^"[^"]+"$/);
    expect(res.headers["last-modified"]).toBeUndefined();
    expect(firstLine(res.body)).toBe(`# ${UP_SITE_NAME}`);
    expect(res.body).toBe(renderUpLlms());
    // It reads no live state of the hub's.
    expect(asked.facts).toBe(0);
    expect(asked.upWords).toBe(1);
  });

  it("United Planet's file is in the words its pages show: an editor's, where there are any", async () => {
    const words = { [questLineKey("nutritious-food")]: "Food and soil, one life." };
    upWords = async () => words;
    const edited = await ask("/llms.txt", { host: UP_HOST });
    expect(edited.body).toBe(renderUpLlms(words));
    expect(edited.body).toContain("Food and soil, one life.");
    expect(edited.body).not.toBe(renderUpLlms());

    // Before the words were first read, and when they cannot be read, the file is in the words in the code.
    upWords = async () => null;
    expect((await ask("/llms.txt", { host: UP_HOST })).body).toBe(renderUpLlms());
    upWords = () => Promise.reject(new Error("no words"));
    const unread = await ask("/llms.txt", { host: UP_HOST });
    expect(unread.status).toBe(200);
    expect(unread.body).toBe(renderUpLlms());
    upWords = () => {
      throw new Error("no words");
    };
    expect((await ask("/llms.txt", { host: UP_HOST })).body).toBe(renderUpLlms());
  });

  it("the church's host gets the hub's file without the one link to a person's own site", async () => {
    const res = await ask("/llms.txt", { host: CHURCH_HOST });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe(HUB_LLMS_CACHE);
    expect(res.headers["cdn-cache-control"]).toBe(EDGE_HOLD);
    expect(firstLine(res.body)).toBe(`# ${ORG.name}`);
    expect(res.body).toBe(churchFile());
    expect(res.body).not.toContain(FOUNDER.site);
    expect(res.body).not.toContain(new URL(FOUNDER.site).hostname);
    const hub = (await ask("/llms.txt", { host: HUB_HOST })).body;
    expect(hub).toContain(FOUNDER.site);
    expect(res.body).toBe(
      hub
        .split("\n")
        .filter((line) => !line.includes(FOUNDER.site))
        .join("\n"),
    );
  });

  it.each([
    ["www.regencivics.earth", "/llms.txt"],
    ["regencivics.earth:443", "/llms.txt"],
    ["localhost:3000", "/llms.txt"],
    [HUB_HOST, "/LLMS.TXT"],
    [HUB_HOST, "/llms.txt/"],
    [HUB_HOST, "/llms.txt?from=somewhere"],
  ])("another name for the same file gets the hub's file (%s%s)", async (host, pathname) => {
    const res = await ask(pathname, { host });
    expect(res.status).toBe(200);
    expect(res.body).toBe(hubFile());
  });

  it("a request with no Host header gets the hub's file", async () => {
    const res = await askWithoutHost("/llms.txt");
    expect(res.statusLine).toMatch(/ 200 /);
    expect(res.body).toBe(hubFile());
  });
});

describe("llms.txt always answers", () => {
  it("with nothing read: a shorter true file, kept half a minute", async () => {
    facts = async () => unknownFacts();
    const res = await ask("/llms.txt", { host: HUB_HOST });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe(SHORT_HOLD_CACHE);
    expect(res.headers["cdn-cache-control"]).toBe(EDGE_HOLD);
    expect(res.body).toBe(hubFile(unknownFacts()));
    expect(res.body).not.toContain(LIVE_PAUSE_NOTICE.heading);
    expect(res.body).not.toContain(LIVE_PAUSE_ONE.season2);
    expect(res.body).not.toContain(LIVE_PAUSE_ONE.open_access);
    expect(res.body).not.toContain(".ics");
    expect(res.body.length).toBeLessThan(hubFile().length);
    expect(shapeProblems(res.body)).toEqual([]);
  });

  const SERIES_NOT_READ: LiveFacts = { ...TODAY, series: { known: false } };
  const CIRCLE_NOT_READ: LiveFacts = { ...TODAY, circle: { known: false } };
  const CAMPAIGNS_NOT_READ: LiveFacts = { ...TODAY, campaigns: { known: false } };
  const ONE_PART_NOT_READ: Array<[part: string, state: LiveFacts]> = [
    ["the two series", SERIES_NOT_READ],
    ["the Circle's switch", CIRCLE_NOT_READ],
    ["the campaigns", CAMPAIGNS_NOT_READ],
  ];

  it.each(ONE_PART_NOT_READ)("with %s not read: the short hold, and the file for exactly that state", async (_part, state) => {
    facts = async () => state;
    const res = await ask("/llms.txt", { host: HUB_HOST });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe(SHORT_HOLD_CACHE);
    expect(res.body).toBe(hubFile(state));
  });

  it("a reader that throws still answers, with the file for nothing read", async () => {
    for (const failing of [
      () => Promise.reject(new Error("no answer")),
      () => {
        throw new Error("no answer");
      },
    ]) {
      facts = failing;
      for (const host of [HUB_HOST, CHURCH_HOST]) {
        const res = await ask("/llms.txt", { host });
        expect(res.status).toBe(200);
        expect(res.headers["cache-control"]).toBe(SHORT_HOLD_CACHE);
        expect(res.body).toBe(host === HUB_HOST ? hubFile(unknownFacts()) : churchFile(unknownFacts()));
      }
    }
  });

  it("a bad number falls back one step only: the same file without its numbers", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const badRow: PublishedNumber = {
      key: "bad",
      get label(): string {
        throw new Error("a label that cannot be read");
      },
      display: "14",
      asOf: null,
    };
    const state: LiveFacts = { ...TODAY, numbers: [badRow] };
    expect(() => renderHubLlms(state, NOW)).toThrow("a label that cannot be read");
    facts = async () => state;
    const res = await ask("/llms.txt", { host: HUB_HOST });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe(SHORT_HOLD_CACHE);
    expect(res.body).toBe(hubFile({ ...TODAY, numbers: [] }));
    expect(res.body).toContain(`${LIVE_PAUSE_NOTICE.heading}.`);
    expect(res.body).not.toContain(NUMBERS_LEAD);
    expect(logged.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it("a generator that throws on every render still answers, with the text built at the start", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    // A date that is no date makes the date line throw in each of the three renders.
    for (const failing of [
      () => new Date(Number.NaN),
      () => {
        throw new Error("no clock");
      },
    ]) {
      clock = failing;
      for (const host of [HUB_HOST, CHURCH_HOST, "www.regencivics.earth"]) {
        const res = await ask("/llms.txt", { host });
        expect(res.status).toBe(200);
        expect(res.headers["content-type"]).toBe("text/plain; charset=utf-8");
        expect(res.headers["cache-control"]).toBe(SHORT_HOLD_CACHE);
        expect(res.headers["cdn-cache-control"]).toBe(EDGE_HOLD);
        expect(res.body).toBe(HUB_LLMS_LAST_RESORT);
      }
    }
    expect(shapeProblems(HUB_LLMS_LAST_RESORT)).toEqual([]);
  });

  it("on United Planet's host too: words that cannot be read give the words in the code, and renders that throw give the text built at the start", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    // Words that throw when a page's description is built from them. A promise looks for `then` on what it
    // is given, so that one key answers as any other object would.
    upWords = async () =>
      new Proxy<Record<string, string>>(
        {},
        {
          get(_target, key) {
            if (key === "then") return undefined;
            throw new Error("words that cannot be read");
          },
        },
      );
    const unreadable = await upWords();
    if (!unreadable) throw new Error("this test's words are missing");
    expect(() => renderUpLlms(unreadable)).toThrow("words that cannot be read");
    const inCodeWords = await ask("/llms.txt", { host: UP_HOST });
    expect(inCodeWords.status).toBe(200);
    expect(inCodeWords.body).toBe(renderUpLlms());

    broken.unitedPlanet = true;
    const llms = await ask("/llms.txt", { host: UP_HOST });
    expect(llms.status).toBe(200);
    expect(llms.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(llms.headers["cache-control"]).toBe(UP_FILES_CACHE);
    expect(llms.body).toBe(UP_LLMS_LAST_RESORT);
    const sitemap = await ask("/sitemap.xml", { host: UP_HOST });
    expect(sitemap.status).toBe(200);
    expect(sitemap.headers["content-type"]).toBe("application/xml; charset=utf-8");
    expect(sitemap.body).toBe(UP_SITEMAP_LAST_RESORT);
    // The hub's file is another generator, and stands.
    expect((await ask("/llms.txt", { host: HUB_HOST })).body).toBe(hubFile());
  });
});

describe("/llms-full.txt", () => {
  it.each([HUB_HOST, CHURCH_HOST, "www.regencivics.earth"])("on %s answers a redirect to /llms.txt on the same host", async (host) => {
    const res = await ask("/llms-full.txt", { host });
    expect(res.status).toBe(301);
    // Relative, so the reader stays on the host it asked.
    expect(res.headers.location).toBe("/llms.txt");
    expect(res.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(res.headers["cache-control"]).toBe("public, max-age=300");
    expect(res.body).toBe("Moved to /llms.txt");
    expect(asked.facts).toBe(0);
  });

  it("on United Planet's host is no file", async () => {
    const res = await ask("/llms-full.txt", { host: UP_HOST });
    expect(res.status).toBe(404);
    expect(res.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(res.headers["cache-control"]).toBe("public, max-age=300");
    expect(res.body).toBe("Not found");
  });
});

describe("robots.txt, the sitemap and the feed", () => {
  it("United Planet's host gets its own robots.txt and sitemap, and has no feed", async () => {
    const robots = await ask("/robots.txt", { host: UP_HOST });
    expect(robots.status).toBe(200);
    expect(robots.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(robots.headers["cache-control"]).toBe(UP_FILES_CACHE);
    expect(robots.body).toBe(renderUpRobots());
    expect(robots.body).toContain(`Sitemap: ${UP_ORIGIN}/sitemap.xml`);

    const sitemap = await ask("/sitemap.xml", { host: UP_HOST });
    expect(sitemap.status).toBe(200);
    expect(sitemap.headers["content-type"]).toBe("application/xml; charset=utf-8");
    expect(sitemap.headers["cache-control"]).toBe(UP_FILES_CACHE);
    expect(sitemap.body).toBe(renderUpSitemap());

    const feed = await ask("/feed.xml", { host: UP_HOST });
    expect(feed.status).toBe(404);
    expect(feed.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(feed.body).toBe("Not found");

    // None of the five reaches a handler registered after this one.
    for (const file of ["/llms.txt", "/llms-full.txt", "/robots.txt", "/sitemap.xml", "/feed.xml"]) {
      expect((await ask(file, { host: UP_HOST })).body, file).not.toContain(SENTINEL);
    }
    expect(asked.facts).toBe(0);
  });

  it.each([CHURCH_HOST, "core.localhost:3999", "CORE.RegenCivics.Earth"])("the church's host gets its own robots.txt and sitemap (%s)", async (host) => {
    const robots = await ask("/robots.txt", { host });
    expect(robots.status).toBe(200);
    expect(robots.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(robots.headers["cache-control"]).toBe(CORE_FILES_CACHE);
    expect(robots.body).toBe(CORE_ROBOTS);
    expect(robots.body).toContain(`Sitemap: ${CORE_SITE_URL}/sitemap.xml`);

    const sitemap = await ask("/sitemap.xml", { host });
    expect(sitemap.status).toBe(200);
    expect(sitemap.headers["content-type"]).toBe("application/xml; charset=utf-8");
    expect(sitemap.headers["cache-control"]).toBe(CORE_FILES_CACHE);
    expect(sitemap.body).toBe(CORE_SITEMAP);
    expect(sitemap.body).not.toContain(`${SITE_ORIGIN}/`);
    expect(asked.facts).toBe(0);
  });

  it("the church has no blog, so its feed address leads to the hub's feed", async () => {
    const feed = await ask("/feed.xml", { host: CHURCH_HOST });
    expect(feed.status).toBe(301);
    expect(feed.headers.location).toBe(`${SITE_ORIGIN}/feed.xml`);
    expect(feed.headers["cache-control"]).toBe("public, max-age=300");
    expect(feed.body).not.toContain(SENTINEL);
  });

  it.each([HUB_HOST, "www.regencivics.earth"])("on %s the three pass on to the handlers registered after", async (host) => {
    for (const file of ["/robots.txt", "/sitemap.xml", "/feed.xml"]) {
      const res = await ask(file, { host });
      expect(res.status, file).toBe(200);
      expect(res.body, file).toBe(`${SENTINEL}: ${file}`);
    }
    expect(asked.facts).toBe(0);
  });
});

describe("the Host header chooses the file, and nothing else does", () => {
  it("a forwarded-host header moves nothing, though Express itself follows it", async () => {
    const forwardedToUp = { "x-forwarded-host": UP_HOST };
    const forwardedToHub = { "x-forwarded-host": HUB_HOST };
    // The app trusts one proxy, so what Express takes the host to be follows the header.
    expect((await ask("/host-as-express-reads-it", { host: HUB_HOST, headers: forwardedToUp })).body).toBe(UP_HOST);

    const hub = await ask("/llms.txt", { host: HUB_HOST, headers: forwardedToUp });
    expect(hub.body).toBe(hubFile());
    const up = await ask("/llms.txt", { host: UP_HOST, headers: forwardedToHub });
    expect(up.body).toBe(renderUpLlms());
    expect((await ask("/robots.txt", { host: HUB_HOST, headers: forwardedToUp })).body).toBe(`${SENTINEL}: /robots.txt`);
    expect((await ask("/robots.txt", { host: UP_HOST, headers: forwardedToHub })).body).toBe(renderUpRobots());
    expect((await ask("/llms-full.txt", { host: HUB_HOST, headers: forwardedToUp })).status).toBe(301);
  });

  it("the Host header is never printed, in a body or in a header", async () => {
    for (const [host, file] of [
      ["up.example.invalid", renderUpLlms()],
      ["core.example.invalid", churchFile()],
      ["somewhere.example.invalid", hubFile()],
    ] as const) {
      const res = await ask("/llms.txt", { host });
      expect(res.body).toBe(file);
      expect(res.body).not.toContain("example.invalid");
      expect(JSON.stringify(res.headers)).not.toContain("example.invalid");
    }
    for (const file of ["/robots.txt", "/sitemap.xml", "/llms-full.txt", "/feed.xml"]) {
      const res = await ask(file, { host: "up.example.invalid" });
      expect(res.body, file).not.toContain("example.invalid");
      expect(JSON.stringify(res.headers), file).not.toContain("example.invalid");
    }
    for (const file of ["/robots.txt", "/sitemap.xml", "/feed.xml"]) {
      const res = await ask(file, { host: "core.example.invalid" });
      expect(res.body, file).not.toContain("example.invalid");
      expect(JSON.stringify(res.headers), file).not.toContain("example.invalid");
    }
    const moved = await ask("/llms-full.txt", { host: "somewhere.example.invalid" });
    expect(moved.headers.location).toBe("/llms.txt");
    expect(moved.body).not.toContain("example.invalid");
  });

  it("names each host for what it is", () => {
    for (const host of ["up.regencivics.earth", "up.localhost:3202", "UP.regencivics.earth", "up.example.invalid"]) {
      expect(hostKindOf(host), host).toBe("up");
    }
    for (const host of ["core.regencivics.earth", "core.localhost:3202", "Core.regencivics.earth:443"]) {
      expect(hostKindOf(host), host).toBe("core");
    }
    for (const host of ["regencivics.earth", "www.regencivics.earth", "localhost:3000", "127.0.0.1:3999", "[::1]:3000", "startup.example", "encore.example", ""]) {
      expect(hostKindOf(host), host).toBe("hub");
    }
    expect(hostKindOf(undefined)).toBe("hub");
    expect(hostKindOf(null)).toBe("hub");
  });
});

describe("what a reader that already holds the file gets", () => {
  it.each([HUB_HOST, UP_HOST])("a matching If-None-Match gets 304 with no body (%s)", async (host) => {
    const first = await ask("/llms.txt", { host });
    const etag = String(first.headers.etag);
    expect(etag).toMatch(/^"[^"]+"$/);
    const again = await ask("/llms.txt", { host, headers: { "if-none-match": etag } });
    expect(again.status).toBe(304);
    expect(again.body).toBe("");
    expect(again.headers.etag).toBe(etag);
    expect(again.headers["cache-control"]).toBe(first.headers["cache-control"]);
    const other = await ask("/llms.txt", { host, headers: { "if-none-match": '"another-text"' } });
    expect(other.status).toBe(200);
    expect(other.body).toBe(first.body);
  });

  it("a changed state changes the ETag, so the same reader gets the new text", async () => {
    const paused = await ask("/llms.txt", { host: HUB_HOST });
    facts = async () => ({ ...TODAY, circle: { known: true, paused: false } });
    const running = await ask("/llms.txt", { host: HUB_HOST, headers: { "if-none-match": String(paused.headers.etag) } });
    expect(running.status).toBe(200);
    expect(running.headers.etag).not.toBe(paused.headers.etag);
    expect(running.body).not.toBe(paused.body);
  });

  it.each([HUB_HOST, UP_HOST, CHURCH_HOST])("HEAD answers like GET, with no body (%s)", async (host) => {
    const got = await ask("/llms.txt", { host });
    const head = await ask("/llms.txt", { host, method: "HEAD" });
    expect(head.status).toBe(200);
    expect(head.body).toBe("");
    for (const header of ["content-type", "cache-control", "cdn-cache-control", "etag", "content-length"]) {
      expect(head.headers[header], header).toBe(got.headers[header]);
    }
    expect(Number(head.headers["content-length"])).toBe(Buffer.byteLength(got.body));
  });

  it("the holds are the ones the handler's own words name", () => {
    expect(HUB_LLMS_CACHE).toBe("public, max-age=240, must-revalidate");
    expect(SHORT_HOLD_CACHE).toBe("public, max-age=30, must-revalidate");
    expect(UP_FILES_CACHE).toBe("public, max-age=300, must-revalidate");
    expect(EDGE_HOLD).toBe("no-store");
  });
});

describe("the first render that works", () => {
  it("is the first one, and each later one only when every one before it threw", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const throws = (): string => {
      throw new Error("a render that throws");
    };
    expect(firstThatRenders([() => "one", () => "two"], "start")).toEqual({ text: "one", step: 0 });
    expect(firstThatRenders([throws, () => "two"], "start")).toEqual({ text: "two", step: 1 });
    expect(firstThatRenders([throws, throws, () => "three"], "start")).toEqual({ text: "three", step: 2 });
    expect(firstThatRenders([throws, throws], "start")).toEqual({ text: "start", step: 2 });
    expect(firstThatRenders([], "start")).toEqual({ text: "start", step: 0 });
    // An empty text is no answer.
    expect(firstThatRenders([() => "", () => "two"], "start")).toEqual({ text: "two", step: 1 });
  });
});

// The register call as the server makes it, with no reader handed in. With no
// database every reader of live state comes back with nothing, so the hub's
// file is the one for nothing read, and United Planet's is in the words in
// the code.
describe.skipIf(Boolean(process.env.DATABASE_URL))("with the server's own readers, and no database", () => {
  let own: Server;
  let ownPort = 0;

  beforeAll(async () => {
    // What the readers load on first use, loaded here so that no request waits for it.
    await Promise.all([
      import("./db"),
      import("./_core/crawler-content"),
      import("./_core/env"),
      import("./funding/metrics"),
      import("./lib/upWords"),
      import("./routes/villageOs"),
    ]);
    const app = express();
    app.set("etag", "strong");
    app.set("trust proxy", 1);
    registerMachineFileRoutes(app);
    await new Promise<void>((done) => {
      own = app.listen(0, "127.0.0.1", () => done());
    });
    const address = own.address();
    ownPort = typeof address === "object" && address ? address.port : 0;
  }, 120_000);

  afterAll(async () => {
    if (own) await new Promise<void>((done) => own.close(() => done()));
  });

  it("the hub's host gets the file for nothing read", async () => {
    const res = await ask("/llms.txt", { host: HUB_HOST, at: ownPort });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe(SHORT_HOLD_CACHE);
    expect(res.headers["cdn-cache-control"]).toBe(EDGE_HOLD);
    expect(firstLine(res.body)).toBe(`# ${ORG.name}`);
    expect(shapeProblems(res.body)).toEqual([]);
    // The date line names the day alone, and nothing is said about any series.
    expect(res.body).toMatch(/^The server wrote this file on \d{4}-\d{2}-\d{2} \(UTC\)\.$/m);
    expect(res.body).not.toContain(LIVE_PAUSE_NOTICE.heading);
    expect(res.body).not.toContain(LIVE_PAUSE_ONE.season2);
    expect(res.body).not.toContain(".ics");
  }, 30_000);

  it("United Planet's host gets its own file, in the words in the code", async () => {
    const res = await ask("/llms.txt", { host: UP_HOST, at: ownPort });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe(UP_FILES_CACHE);
    expect(res.body).toBe(renderUpLlms());
    expect((await ask("/robots.txt", { host: UP_HOST, at: ownPort })).body).toBe(renderUpRobots());
    expect((await ask("/sitemap.xml", { host: UP_HOST, at: ownPort })).body).toBe(renderUpSitemap());
  }, 30_000);
});

describe("where the handler sits in the real server", () => {
  const index = read("server/_core/index.ts");
  const at = (pattern: RegExp): number => index.search(pattern);

  it("is registered once, from the module that holds it", () => {
    expect(index).toContain('import { registerMachineFileRoutes } from "../lib/machineFileRoutes";');
    expect(index.split("registerMachineFileRoutes(app)")).toHaveLength(2);
  });

  it("sits above the handlers it passes on to, and above the files and pages", () => {
    const call = index.indexOf("registerMachineFileRoutes(app)");
    expect(call).toBeGreaterThan(0);
    for (const later of [
      /app\.get\(\s*['"]\/sitemap\.xml['"]/,
      /app\.get\(\s*['"]\/robots\.txt['"]/,
      /app\.get\(\s*['"]\/feed\.xml['"]/,
      /serveStatic\(app\)/,
      /setupVite\(app, server\)/,
    ]) {
      expect(at(later), String(later)).toBeGreaterThan(call);
    }
  });

  it("is the one place that answers the two llms addresses", () => {
    const registersLlms = /app\.(?:get|use|all|head)\(\s*['"`]\/llms(?:-full)?\.txt/;
    expect(registersLlms.test(index)).toBe(false);
    expect(registersLlms.test(read("server/_core/vite.ts"))).toBe(false);
    expect(index).not.toMatch(/servePublicFile\(\s*['"]llms/);
    const routes = read("server/lib/machineFileRoutes.ts");
    for (const file of ["/llms.txt", "/llms-full.txt", "/robots.txt", "/sitemap.xml", "/feed.xml"]) {
      expect(routes, file).toContain(`app.get("${file}"`);
    }
  });

  it("the sitemap lists llms.txt, and leaves out the address that redirects to it", () => {
    expect(index).toMatch(/\{ loc: '\/llms\.txt',/);
    expect(index).not.toContain("llms-full.txt");
  });
});

describe("no committed copy remains", () => {
  it("client/public holds neither file", () => {
    expect(existsSync(path.join(ROOT, "client/public/llms.txt"))).toBe(false);
    expect(existsSync(path.join(ROOT, "client/public/llms-full.txt"))).toBe(false);
  });

  it("the build adds nothing to a copy", () => {
    const prerender = read("scripts/prerender-blog.mjs");
    expect(prerender).not.toContain("llms.txt");
    expect(prerender).not.toContain("ensureLlmsIndex");
    // The feed is still the build's to write.
    expect(prerender).toContain("ensureFeed(posts)");
  });
});
