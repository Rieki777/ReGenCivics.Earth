/**
 * The whole audit, run against a made-up site.
 *
 * Run: node --test scripts/llm-audit/
 *
 * lib.test.mjs tests each rule alone. These tests run audit.mjs from start to
 * finish, with every request answered from a table in this file and every
 * wait made instant. No request leaves the machine. Each test changes one
 * thing about a healthy site and says what the audit must then report, so a
 * check that the runner forgets to call, or an exit code that reads as a pass
 * when nothing was measured, fails here.
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "./audit.mjs";
import * as lib from "./lib.mjs";

// A stand-in for the repository: the two files the audit reads as text.
const REPO = mkdtempSync(join(tmpdir(), "llm-audit-repo-"));
mkdirSync(join(REPO, "shared"));
writeFileSync(
  join(REPO, "shared", "appRoutes.ts"),
  `export const APP_ROUTE_PATTERNS: readonly string[] = [\n  "/",\n  "/404",\n  "/about",\n  "/checkin/:token",\n  "/post/:id",\n  "/sign-in",\n] as const;\nexport const SERVER_RENDERED_PREFIXES: readonly string[] = ["/embed"] as const;\n`,
);
writeFileSync(join(REPO, "shared", "villageOsOffer.ts"), `export const VILLAGE_OS_RELEASE = "1.0.0";\nexport const VILLAGE_OS_REPO_URL = "https://github.com/example/village-os";\n`);
after(() => rmSync(REPO, { recursive: true, force: true }));

const WORDS = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");

function html({ title = "A page", description = "What the page is.", canonical, body = `<main><p>${WORDS}</p></main>`, head = "" }) {
  const link = canonical ? `<link rel="canonical" href="${canonical}">` : "";
  return `<!doctype html><html><head><title>${title}</title><meta name="description" content="${description}">${link}${head}</head><body><nav><a href="/">Home</a> <a href="/about">About</a></nav>${body}<footer>Main, in the footer</footer></body></html>`;
}
const json = (value, status = 200) => ({ status, type: "application/json", body: JSON.stringify(value) });
const text = (body, type = "text/plain; charset=utf-8") => ({ type, body });
const NOINDEX = `<meta name="robots" content="noindex">`;

/** A healthy site and the services beside it. Every test starts from a fresh copy and changes one thing. */
function healthy() {
  const main = {
    "/": { body: html({ title: "Main", description: "The main site.", canonical: "https://main.test/", body: `<main><h1>Welcome to Main</h1><p>${WORDS}</p></main>` }) },
    "/about": { body: html({ title: "About Main", description: "About the main site.", canonical: "https://main.test/about" }) },
    "/post/1": { body: html({ title: "The first post", description: "A post.", canonical: "https://main.test/post/1" }) },
    // A private screen: blank, and it says so.
    "/sign-in": { body: html({ title: "Sign in", body: `<div id="root"></div>`, head: NOINDEX }) },
    // A made-up token on a private route: a screen that asks not to be indexed.
    "/checkin/zz-llm-audit-not-here": { body: html({ title: "Check in", body: `<div id="root"></div>`, head: NOINDEX }) },
    "/robots.txt": text("User-agent: *\nAllow: /\nSitemap: https://main.test/sitemap.xml\n"),
    "/sitemap.xml": text(
      `<?xml version="1.0"?><urlset><url><loc>https://main.test/</loc><lastmod>2026-12-01</lastmod></url><url><loc>https://main.test/about</loc><lastmod>2026-11-02</lastmod></url><url><loc>https://main.test/post/1</loc><lastmod>2026-10-03</lastmod></url></urlset>`,
      "application/xml",
    ),
    "/llms.txt": text("# Main\n\n> The main site.\n\n- [Home](https://main.test/)\n- [About](https://main.test/about)\n"),
    "/api/pause": json({ paused: true }),
    "/api/campaigns": json({ rows: [] }),
    "/api/games.json": json({ games: [] }),
  };
  const github = {
    "/repos/example/village-os/releases/latest": json({ tag_name: "v1.0.0" }),
    "/repos/example/village-os/releases": json([{ tag_name: "v1.0.0" }]),
  };
  return { "main.test": main, "api.github.com": github };
}

/** A village running the platform, as the platform publishes it. */
function village(name = "vill.test") {
  return {
    "/": { body: html({ title: "Our village", canonical: `https://${name}/`, body: `<div id="root"></div>` }) },
    "/robots.txt": text(`User-agent: *\nAllow: /api/agent/v1/openapi.json\nAllow: /api/agent/v1/skills\nAllow: /api/platform/\nDisallow: /api/\nSitemap: https://${name}/sitemap.xml\n`),
    "/sitemap.xml": text(`<urlset><url><loc>https://${name}/</loc></url></urlset>`, "application/xml"),
    "/.well-known/village.json": json({ protocol: "village/1", links: { humanHome: "/", platformInfo: "/api/platform/info" } }),
    "/api/agent/v1/openapi.json": json({ openapi: "3.1.0" }),
    "/api/agent/v1/skills": json({ skills: [] }),
    "/api/platform/info": json({ product: "Village OS", version: "1.0.0" }),
  };
}

function facts() {
  const rule = (id, pattern, more = {}) => ({ id, at: "*", pattern, flags: "i", reason: `The rule ${id}.`, fault: `It breaks the rule ${id}.`, added: "2026-12-23", ...more });
  return {
    limits: { pageNeedsCharacters: 200, sampleForCrawlers: 2, requestsPerHost: 150, requestsPerRun: 400, outsideAddresses: 2 },
    states: {
      "series-paused": { url: "https://main.test/api/pause", path: "paused", holds: "truthy", whenTrue: "The series is paused.", whenFalse: "The series is running." },
    },
    exampleCampaigns: { url: "https://main.test/api/campaigns", path: "rows", flag: "isDemo", title: "title", id: "id", mustSay: "(?<!\\bfor\\s+)\\bexamples?\\b", near: 200, pages: ["^/project/c{id}(?:-|$)"] },
    villageOs: {
      repository: "https://github.com/example/village-os",
      latestRelease: "https://api.github.com/repos/example/village-os/releases/latest",
      releases: "https://api.github.com/repos/example/village-os/releases",
      pin: { file: "shared/villageOsOffer.ts", release: "VILLAGE_OS_RELEASE", repository: "VILLAGE_OS_REPO_URL" },
    },
    everywhere: {
      neverSay: [
        rule("join-while-paused", "\\bjoin the live series\\b", { onlyWhile: "series-paused", test: "D" }),
        rule("paused-while-running", "\\bthe series is paused\\b", { onlyWhileNot: "series-paused", test: "D" }),
        rule("plain-untruth", "\\bwe are a bank\\b"),
        rule("about-money", "\\b12% return\\b", { sensitive: true }),
      ],
      namedWith: [{ id: "tool-full-name", at: "*", name: "the Village Tool", whenNames: "\\bVillage Tool\\b", mustSay: "Village Tool by Main", orLinks: "https://main.test/tool", reason: "The full name or a link." }],
    },
    hosts: [
      {
        id: "main",
        name: "Main",
        home: "https://main.test",
        description: "The main site.",
        expects: { robots: true, sitemap: true, llms: true, llmsFull: false, feed: null },
        routes: { file: "shared/appRoutes.ts", constant: "APP_ROUTE_PATTERNS" },
        mayBePrivate: ["/sign-in", "/checkin/:token"],
        mustAnswer404: ["/404"],
        routeExamples: { "/post/:id": "/post/1" },
        crawlerSample: ["/", "/about"],
        extraAddresses: [],
        mustContain: [{ id: "home-welcome", at: "/", phrase: "Welcome to Main", reason: "The home page greets." }],
        neverSay: [],
      },
    ],
    villages: {
      list: "https://main.test/api/games.json",
      listPath: "games",
      urlField: "url",
      statusField: "status",
      audit: ["live"],
      label: "A village",
      description: "A village.",
      expects: { robots: false, sitemap: false, llms: false, llmsFull: false, feed: null },
      extraAddresses: [],
      documents: {
        discovery: "/.well-known/village.json",
        discoveryLinks: "links",
        counted: ["/.well-known/village.json", "/api/agent/v1/openapi.json", "/api/agent/v1/skills"],
        info: "/api/platform/info",
        versionField: "version",
        productField: "product",
        product: "Village OS",
      },
      mustContain: [],
      neverSay: [],
    },
  };
}

/**
 * A stand-in clock. A wait ends when the clock reaches its time, and the clock
 * jumps to the next wait once everything else has had its turn, so a run that
 * paces itself over minutes takes milliseconds and still keeps its order.
 */
function standInClock(start) {
  let clock = start;
  const waits = [];
  const asked = [];
  let pumping = false;
  const pump = () => {
    if (pumping) return;
    pumping = true;
    setImmediate(() => {
      pumping = false;
      if (waits.length === 0) return;
      waits.sort((a, b) => a.at - b.at);
      const next = waits.shift();
      clock = Math.max(clock, next.at);
      next.done();
      pump();
    });
  };
  return {
    now: () => clock,
    asked,
    sleep: (ms) =>
      new Promise((done) => {
        asked.push(ms);
        waits.push({ at: clock + ms, done });
        pump();
      }),
  };
}

/** Runs the audit with every request answered from the table, and no real waiting. */
async function run(sites, { args = [], factsFile = facts(), env = {}, gate = null, historyBefore = null } = {}) {
  const time = standInClock(Date.parse("2026-12-23T10:00:00Z"));
  const log = [];
  const sleeps = time.asked;
  const printed = [];
  const notes = [];
  const fetch = async (url, options) => {
    const u = new URL(url);
    log.push({ url: String(url), host: u.host, path: u.pathname + u.search, method: options.method, headers: { ...options.headers }, at: time.now() });
    const site = sites[u.host];
    if (!site) throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } });
    let entry = typeof site === "function" ? site(u, options) : (site[u.pathname + u.search] ?? site[u.pathname] ?? site["*"]);
    if (typeof entry === "function") entry = entry(u, options);
    if (entry === undefined) entry = { status: 404, type: "text/plain", body: "Not found" };
    if (entry.fails) throw Object.assign(new TypeError("fetch failed"), { cause: { code: entry.fails } });
    return new Response(entry.body ?? "", { status: entry.status ?? 200, headers: { "content-type": entry.type ?? "text/html; charset=utf-8", ...(entry.headers ?? {}) } });
  };
  const out = mkdtempSync(join(tmpdir(), "llm-audit-out-"));
  const argv = ["--out", out, ...args];
  if (historyBefore !== null) {
    writeFileSync(join(out, "history-before.txt"), historyBefore);
    argv.push("--history", join(out, "history-before.txt"));
  }
  const io = {
    fetch,
    sleep: time.sleep,
    now: time.now,
    env,
    print: (line) => printed.push(line),
    note: (line) => notes.push(line),
    facts: factsFile,
    // "load" lets the audit read the gate from the repository, as a real run does.
    ...(gate === "load" ? {} : { gate }),
    repo: REPO,
  };
  try {
    const code = await main(argv, io);
    const read = (name) => {
      try {
        return readFileSync(join(out, name), "utf8");
      } catch {
        return null;
      }
    };
    const audit = read("audit.json");
    return { code, audit: audit ? JSON.parse(audit) : null, md: read("audit.md"), summaryMd: read("summary.md"), history: read("history.txt"), summary: printed.join("\n"), notes: notes.join("\n"), log, sleeps };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

const failing = (audit, check) => audit.findings.filter((f) => f.level === "fail" && (!check || f.check === check));
const found = (audit, check, level = "fail") => audit.findings.filter((f) => f.check === check && f.level === level).map((f) => new URL(f.address).pathname);
const lastLine = (summary) => summary.trim().split("\n").at(-1);

// ==== A healthy site ====

test("runner: a healthy site passes every check, and the audit is a polite reader", async () => {
  const r = await run(healthy());
  assert.equal(r.code, 0, r.summary);
  assert.deepEqual(failing(r.audit).map((f) => `${f.check} ${f.address}`), []);
  assert.deepEqual(r.audit.findings.filter((f) => f.level === "unmeasured"), []);
  assert.equal(r.audit.complete, true);
  assert.match(lastLine(r.summary), /^Exit 0\. Nothing fails\./);
  // Checks ran: a zero here is a pass, not an empty cell.
  const row = r.audit.scoreboard.rows.find((x) => x.host === "main.test");
  assert.ok(row.ran.A > 20 && row.ran.B > 2 && row.ran.C > 5 && row.ran.D > 0, JSON.stringify(row.ran));
  // The private screen was excused, and the made-up token under the private route too.
  assert.equal(r.audit.hosts[0].pageCounts.private, 1);
  assert.match(r.md, /Made-up addresses under 1 private route answered with a page that asks not to be indexed, which is allowed there: \/checkin\/:token\./);

  // Every request is a GET that says who it is, and no two start less than half a second apart.
  assert.ok(r.log.length > 20);
  for (const request of r.log) {
    assert.equal(request.method, "GET");
    assert.equal(request.headers["x-regen-llm-audit"], "1");
  }
  const plain = r.log.filter((request) => request.headers["user-agent"] === lib.READER_USER_AGENT);
  const asCrawlers = r.log.filter((request) => request.headers["user-agent"] !== lib.READER_USER_AGENT);
  assert.equal(asCrawlers.length, 2 * lib.CRAWLERS.length, "two sample pages, once as each crawler");
  assert.ok(plain.length > 15);
  const starts = r.log.map((request) => request.at).sort((a, b) => a - b);
  for (let i = 1; i < starts.length; i++) assert.ok(starts[i] - starts[i - 1] >= 500, "two requests a second at most");
  // Each address is asked once as a plain reader.
  const asked = plain.map((request) => request.url);
  assert.equal(new Set(asked).size, asked.length);
});

test("runner: no made-up address is asked under a route that is never judged, and the report names the route", async () => {
  const listed = facts();
  listed.hosts[0].neverJudged = { "/checkin/:token": "A status of its own would tell a stranger which tokens are real.", "/gone/:id": "A route the site no longer has." };
  const r = await run(healthy(), { factsFile: listed });
  assert.equal(r.code, 0, r.summary);
  assert.deepEqual(r.log.filter((request) => request.path.startsWith("/checkin/")), []);
  // The other family is asked as before.
  assert.equal(r.log.filter((request) => request.path === "/post/999999991").length, 1);
  assert.match(r.md, /No made-up address was asked under 1 route that facts\.json lists as never judged, each with its reason: \/checkin\/:token\./);
});

test("runner: --help prints the options and asks nothing, and an unknown option is exit 2", async () => {
  const help = await run(healthy(), { args: ["--help"] });
  assert.equal(help.code, 0);
  assert.match(help.summary, /--history <file>/);
  assert.equal(help.log.length, 0);
  const bad = await run(healthy(), { args: ["--no-such-option"] });
  assert.equal(bad.code, 2);
  assert.equal(bad.log.length, 0);
  // A facts file that does not hold together stops the run before any request.
  const broken = facts();
  broken.villageOs.latestRelease = "https://elsewhere.example/latest";
  const refused = await run(healthy(), { factsFile: broken, env: { GITHUB_TOKEN: "a-token" } });
  assert.equal(refused.code, 2);
  assert.equal(refused.log.length, 0);
  assert.match(refused.notes, /villageOs\.latestRelease: must be an https address on api\.github\.com/);
});

// ==== Nothing measured is never a pass ====

test("runner: a bot challenge on every host exits 2, and never says the audit passed", async () => {
  const challenged = () => ({ status: 403, headers: { "cf-mitigated": "challenge" }, body: "<html><title>Just a moment...</title></html>" });
  const r = await run({ "main.test": challenged, "api.github.com": challenged });
  assert.equal(r.code, 2, "the first version exited 0 here");
  assert.equal(/Nothing fails/.test(r.summary), false);
  assert.match(lastLine(r.summary), /^Exit 2\. No host could be measured, so the run could not finish\./);
  assert.equal(r.audit.complete, false);
  assert.deepEqual(r.audit.unmeasuredHosts.map((h) => h.host), ["main.test"]);
  // The host's row shows no check as run.
  const row = r.audit.scoreboard.rows.find((x) => x.host === "main.test");
  assert.deepEqual(row.ran, { A: 0, B: 0, C: 0, D: 0 });
  assert.match(r.summary, /main\.test: The host could not be measured \(bot challenge \(403\)\), so none of its checks ran\./);
});

test("runner: a rate limit on every answer exits 2, and the audit stops asking instead of asking again", async () => {
  const limited = () => ({ status: 429, headers: { "retry-after": "3600" }, body: "slow down" });
  const r = await run({ "main.test": limited, "api.github.com": json({ tag_name: "v1.0.0" }) });
  assert.equal(r.code, 2);
  assert.equal(/Nothing fails/.test(r.summary), false);
  // Three rate limits in a row, and the host is left alone: no retry, and no fourth request.
  const toMain = r.log.filter((request) => request.host === "main.test");
  assert.equal(toMain.length, lib.PACE.stopAfterRateLimits, toMain.map((request) => request.path).join(" "));
  assert.equal(new Set(toMain.map((request) => request.url)).size, toMain.length, "no address was asked twice");
  assert.match(r.md, /The audit stopped asking main\.test after 3 rate limits in a row\./);
});

test("runner: a rate limit that starts midway stops the host and lists the rest as could not measure", async () => {
  const sites = healthy();
  let served = 0;
  const pages = sites["main.test"];
  sites["main.test"] = (u) => {
    served++;
    // The site answers its first requests, then limits every later one and asks for ten minutes.
    if (served > 12) return { status: 429, headers: { "retry-after": "600" }, body: "slow down" };
    return pages[u.pathname];
  };
  const r = await run(sites);
  const limited = r.log.filter((request) => request.host === "main.test").length - 12;
  assert.equal(limited, lib.PACE.stopAfterRateLimits, "the first version went on for hundreds of requests");
  // No wait was shorter than the site asked for, because no rate-limited address was asked again.
  assert.equal(r.sleeps.some((ms) => ms === 3000 || ms === 10000), false);
  assert.ok(r.audit.findings.some((f) => f.level === "unmeasured" && /rate limit/.test(f.message)));
  assert.equal(r.audit.complete, false);
  assert.notEqual(r.code, 0);
});

test("runner: a short rate limit is waited out as long as the site asked, then asked once more", async () => {
  const sites = healthy();
  let first = true;
  const about = sites["main.test"]["/about"];
  sites["main.test"]["/about"] = () => {
    if (!first) return about;
    first = false;
    return { status: 429, headers: { "retry-after": "4" }, body: "slow down" };
  };
  const r = await run(sites);
  assert.equal(r.code, 0, r.summary);
  assert.ok(r.sleeps.includes(4000), "it waited the four seconds the site asked for");
  assert.equal(r.log.filter((request) => request.path === "/about" && request.headers["user-agent"] === lib.READER_USER_AGENT).length, 2);
});

test("runner: a host that does not answer fails once, shows dashes for the rest, and names the lost coverage", async () => {
  const sites = healthy();
  const f = facts();
  f.hosts.push({ id: "second", name: "Second", home: "https://second.test", description: "A second site.", expects: { robots: true, sitemap: true, llms: true, llmsFull: false, feed: null }, extraAddresses: [], mustContain: [], neverSay: [] });
  sites["second.test"] = () => ({ fails: "ECONNREFUSED" });
  const r = await run(sites, { factsFile: f });
  // Failures elsewhere would exit 1. Here the other host is healthy, so the down host's own failure does.
  assert.equal(r.code, 1);
  assert.deepEqual(failing(r.audit).map((x) => `${x.host} ${x.check}`), ["second.test page-status"]);
  const row = r.audit.scoreboard.rows.find((x) => x.host === "second.test");
  assert.deepEqual([lib.boardCell(row, "A"), lib.boardCell(row, "B"), lib.boardCell(row, "C"), lib.boardCell(row, "D")], ["1/1", "-", "-", "-"]);
  // The first version printed "Every address on the list was fetched."
  assert.equal(/Every address on the list was/.test(r.md), false);
  assert.match(r.md, /Lost in this run:\n\n- second\.test: The host did not answer \(no answer \(ECONNREFUSED\), on two tries 20 seconds apart\), so none of its other checks ran\./);
  assert.match(lastLine(r.summary), /^Exit 1\. 1 check fails\. 0 warnings\. Not measured: second\.test\.$/);
  assert.equal(r.audit.complete, false);
  // The one retry waited twenty seconds, on the stand-in clock.
  assert.ok(r.sleeps.includes(20000));
});

// ==== A noindex mark ====

test("runner: when every public page asks not to be indexed, the count of failing checks goes up", async () => {
  const before = await run(healthy());
  const sites = healthy();
  const pages = sites["main.test"];
  // The header the plan's route guard will add, put on every page by mistake.
  for (const path of ["/", "/about", "/post/1"]) pages[path] = { ...pages[path], headers: { "x-robots-tag": "noindex" } };
  const after = await run(sites);
  assert.equal(failing(before.audit).length, 0);
  assert.deepEqual(found(after.audit, "public-noindex").sort(), ["/", "/about", "/post/1"]);
  assert.equal(after.code, 1);
  // The pages were still measured: none of them was excused.
  assert.equal(after.audit.hosts[0].pageCounts.private, 1, "only the sign-in screen is private");
  assert.equal(after.audit.hosts[0].pageCounts.publicNoIndex, 3);
  assert.equal(after.audit.hosts[0].pageCounts.inPage, 3);
});

test("runner: a blank public page does not get better by asking not to be indexed", async () => {
  const sites = healthy();
  sites["main.test"]["/about"] = { body: html({ title: "About Main", canonical: "https://main.test/about", body: `<div id="root"></div>`, head: NOINDEX }) };
  const r = await run(sites);
  assert.deepEqual(failing(r.audit).filter((f) => new URL(f.address).pathname === "/about").map((f) => f.check).sort(), ["blank-page", "public-noindex"]);
});

test("runner: a private screen in the sitemap fails, and one without the mark is checked like any page", async () => {
  const listed = healthy();
  listed["main.test"]["/sitemap.xml"] = text(`<urlset><url><loc>https://main.test/</loc></url><url><loc>https://main.test/about</loc></url><url><loc>https://main.test/post/1</loc></url><url><loc>https://main.test/sign-in</loc></url></urlset>`, "application/xml");
  assert.deepEqual(found((await run(listed)).audit, "listed-noindex"), ["/sign-in"]);

  const unmarked = healthy();
  unmarked["main.test"]["/sign-in"] = { body: html({ title: "Sign in", canonical: "https://main.test/sign-in", body: `<div id="root"></div>` }) };
  assert.deepEqual(found((await run(unmarked)).audit, "blank-page"), ["/sign-in"]);
});

test("runner: a made-up record under a public route must answer 404, whatever the page asks of crawlers", async () => {
  const sites = healthy();
  // The app's shell with a noindex mark: the first version let this pass.
  sites["main.test"]["/post/999999991"] = { body: html({ title: "Main", body: `<div id="root"></div>`, head: NOINDEX }) };
  sites["main.test"]["/embed/zz-llm-audit-not-here"] = { body: html({ title: "Main", body: `<div id="root"></div>`, head: NOINDEX }) };
  const r = await run(sites);
  assert.deepEqual(found(r.audit, "false-found").sort(), ["/embed/zz-llm-audit-not-here", "/post/999999991"]);
  assert.match(failing(r.audit, "false-found").find((f) => f.address.endsWith("/post/999999991")).message, /A made-up address under \/post\/ \(the route \/post\/:id\) answers 200/);
  // The address that says a page is missing answers 404 itself.
  const soft = healthy();
  soft["main.test"]["/404"] = { body: html({ title: "Not found" }) };
  assert.deepEqual(found((await run(soft)).audit, "false-found"), ["/404"]);
});

// ==== The sitemap, the titles, the canonical address ====

test("runner: a sitemap that lists nothing fails, and the report says the coverage that was lost", async () => {
  const sites = healthy();
  sites["main.test"]["/sitemap.xml"] = text("<urlset></urlset>", "application/xml");
  const r = await run(sites);
  assert.equal(r.code, 1, "the first version exited 0 with no finding");
  assert.deepEqual(found(r.audit, "sitemap-file"), ["/sitemap.xml"]);
  assert.equal(/Every address on the list was/.test(r.md), false);
  assert.match(r.md, /Lost in this run:\n\n- main\.test: The sitemap gave no address on this host/);
  assert.equal(r.audit.complete, false);

  const dead = healthy();
  dead["main.test"]["/sitemap.xml"] = text(`<sitemapindex><sitemap><loc>https://main.test/sitemap-pages.xml</loc></sitemap><sitemap><loc>https://other.test/s.xml</loc></sitemap></sitemapindex>`, "application/xml");
  const d = await run(dead);
  assert.deepEqual(found(d.audit, "sitemap-file").sort(), ["/sitemap-pages.xml", "/sitemap.xml"]);
  assert.deepEqual(found(d.audit, "sitemap-other-host"), ["/s.xml"]);
  // A sitemap on someone else's host is named and never fetched.
  assert.equal(d.log.some((request) => request.host === "other.test"), false);
});

test("runner: two pages that share a title fail, though neither carries the home page's", async () => {
  const sites = healthy();
  sites["main.test"]["/post/1"] = { body: html({ title: "About Main", description: "A post.", canonical: "https://main.test/post/1" }) };
  const r = await run(sites);
  assert.deepEqual(found(r.audit, "own-title"), ["/post/1"]);
  assert.match(failing(r.audit, "own-title")[0].message, /The page carries the title of \/about\. 2 pages on this host share it\./);
});

test("runner: a page must name its own address, and that address must answer", async () => {
  const sites = healthy();
  // Another page on the same host: a warning in the first version.
  sites["main.test"]["/about"] = { body: html({ title: "About Main", canonical: "https://main.test/" }) };
  assert.deepEqual(found((await run(sites)).audit, "canonical"), ["/about"]);

  // A page reached with a query string names the plain address, and the plain address is gone.
  const gone = healthy();
  gone["main.test"]["/llms.txt"] = text("# Main\n\n- [Home](https://main.test/)\n- [Letter](https://main.test/letter?path=interest)\n");
  gone["main.test"]["/letter?path=interest"] = { body: html({ title: "A letter", canonical: "https://main.test/letter" }) };
  const g = await run(gone);
  assert.deepEqual(failing(g.audit, "canonical").map((f) => f.message), ["The page names https://main.test/letter as its address, and that address answers 404."]);
});

test("runner: a page whose only visible words are the menu and the footer has no words of its own", async () => {
  const sites = healthy();
  const menu = `<nav>${WORDS}</nav><div id="root"></div><footer>${WORDS}</footer>`;
  sites["main.test"]["/about"] = { body: `<!doctype html><html><head><title>About Main</title><meta name="description" content="About."><link rel="canonical" href="https://main.test/about"></head><body>${menu}</body></html>` };
  const r = await run(sites);
  assert.deepEqual(found(r.audit, "blank-page"), ["/about"]);
  assert.match(failing(r.audit, "blank-page")[0].message, /^0 characters of text in the page itself \(\d+ more sit in the menu, the footer or a dialog/);
});

// ==== llms files, and other people's sites ====

test("runner: an address on someone else's site is asked once, never followed, and only so many a run", async () => {
  const sites = healthy();
  sites["main.test"]["/llms.txt"] = text(
    "# Main\n\n- [Home](https://main.test/)\n- [Chat](https://chat.test/invite)\n- [Video](https://video.test/watch)\n- [Third](https://third.test/a)\n- [Fourth](https://fourth.test/b)\n",
  );
  // The chat site redirects to its app, which would redirect again. The video site turns the audit away.
  sites["chat.test"] = { "/invite": { status: 301, headers: { location: "https://app.chat.test/join" } } };
  sites["app.chat.test"] = { "/join": { body: "the app" } };
  sites["video.test"] = () => ({ status: 403, body: "Forbidden" });
  sites["third.test"] = { "/a": { body: "fine" } };
  sites["fourth.test"] = { "/b": { body: "fine" } };
  const r = await run(sites);
  const outside = r.log.filter((request) => !["main.test", "api.github.com"].includes(request.host));
  // The facts file allows two a run. Two were asked, once each, and the redirect was not followed.
  assert.deepEqual(outside.map((request) => request.host).sort(), ["chat.test", "video.test"]);
  assert.equal(r.log.some((request) => request.host === "app.chat.test"), false, "a redirect that leaves our hosts is where the audit stops");
  // A redirect counts as an answer. A refusal is could not measure, never a dead link of ours.
  assert.deepEqual(failing(r.audit, "advertised-dead"), []);
  assert.deepEqual(r.audit.findings.filter((f) => f.check === "advertised-dead" && f.level === "unmeasured").map((f) => f.address), ["https://video.test/watch"]);
  assert.match(r.md, /2 addresses on other sites, named in an llms file, were not asked: the audit asks at most 2 such addresses a run\./);
  // The cap is how the audit is set up, so it does not hold a clean day back. The refusal does.
  assert.equal(r.audit.notCovered.every((item) => item.kind === "standing"), true);

  // A link of ours that is gone on the other site is a dead link.
  const dead = healthy();
  dead["main.test"]["/llms.txt"] = text("# Main\n\n- [Home](https://main.test/)\n- [Gone](https://third.test/gone)\n");
  dead["third.test"] = {};
  assert.deepEqual(failing((await run(dead)).audit, "advertised-dead").map((f) => f.address), ["https://third.test/gone"]);
});

test("runner: a redirect on our own host to someone else's site is not followed", async () => {
  const sites = healthy();
  sites["main.test"]["/sitemap.xml"] = text(`<urlset><url><loc>https://main.test/</loc></url><url><loc>https://main.test/about</loc></url><url><loc>https://main.test/post/1</loc></url><url><loc>https://main.test/away</loc></url></urlset>`, "application/xml");
  sites["main.test"]["/away"] = { status: 302, headers: { location: "https://elsewhere.test/landing" } };
  sites["elsewhere.test"] = { "/landing": { status: 302, headers: { location: "https://second-hop.test/" } } };
  const r = await run(sites);
  assert.equal(r.log.some((request) => request.host === "elsewhere.test" || request.host === "second-hop.test"), false);
  assert.match(r.audit.findings.find((f) => f.check === "listed-redirect").message, /sends the reader to https:\/\/elsewhere\.test\/landing/);
});

test("runner: a host that serves another host's llms file fails under B and under C", async () => {
  const sites = healthy();
  const f = facts();
  f.hosts.push({ id: "second", name: "Second", home: "https://second.test", description: "A second site.", expects: { robots: true, sitemap: true, llms: true, llmsFull: false, feed: null }, extraAddresses: [], mustContain: [], neverSay: [] });
  sites["second.test"] = {
    "/": { body: html({ title: "Second", description: "The second site.", canonical: "https://second.test/" }) },
    "/robots.txt": text("User-agent: *\nAllow: /\nSitemap: https://second.test/sitemap.xml\n"),
    "/sitemap.xml": text(`<urlset><url><loc>https://second.test/</loc></url></urlset>`, "application/xml"),
    // The main site's file, byte for byte.
    "/llms.txt": sites["main.test"]["/llms.txt"],
  };
  const r = await run(sites, { factsFile: f });
  const second = failing(r.audit).filter((x) => x.host === "second.test").map((x) => `${x.check}:${x.test}`);
  assert.deepEqual(second.sort(), ["llms-copy:C", "llms-file:B"]);
  const row = r.audit.scoreboard.rows.find((x) => x.host === "second.test");
  assert.equal(row.B, 1, "the first version read B 0 for a host with no llms file of its own");
  assert.equal(row.C, 1);
});

test("runner: a village's llms.txt cannot send the audit anywhere", async () => {
  const sites = healthy();
  sites["main.test"]["/api/games.json"] = json({ games: [{ id: "vill", url: "https://vill.test", status: "live" }] });
  sites["vill.test"] = village();
  sites["vill.test"]["/llms.txt"] = text(`# A village\n\n${Array.from({ length: 50 }, (_, i) => `- [x](https://victim.test/page-${i})`).join("\n")}\n`);
  const r = await run(sites);
  assert.equal(r.log.some((request) => request.host === "victim.test"), false, "the first version made hundreds of requests to the other site");
  assert.match(r.md, /\/llms\.txt is served and the facts file does not expect it here, so the addresses it names were not followed\./);
});

// ==== Villages ====

test("runner: a village's counted documents are asked first, and its pages are never fetched as each crawler", async () => {
  const sites = healthy();
  sites["main.test"]["/api/games.json"] = json({ games: [{ id: "vill", url: "https://vill.test", status: "live" }, { id: "soon", url: "https://soon.test", status: "building" }] });
  sites["vill.test"] = village();
  const r = await run(sites);
  assert.equal(r.code, 0, r.summary);
  // The platform's documents come before any page of any host.
  const firstPage = r.log.findIndex((request) => request.host === "main.test" && request.path === "/");
  for (const path of ["/api/platform/info", "/.well-known/village.json", "/api/agent/v1/openapi.json", "/api/agent/v1/skills"]) {
    const at = r.log.findIndex((request) => request.host === "vill.test" && request.path === path);
    assert.ok(at >= 0 && at < firstPage, `${path} is asked before the hosts are read`);
  }
  // The releases are read before any host too, so the request cap can never cost them.
  assert.ok(r.log.findIndex((request) => request.host === "api.github.com") < firstPage);
  // A village limits how often it may be asked: one reader, no crawler names.
  assert.equal(r.log.filter((request) => request.host === "vill.test").every((request) => request.headers["user-agent"] === lib.READER_USER_AGENT), true);
  // Its blank home page is reported and never counted.
  assert.deepEqual(r.audit.findings.filter((f) => f.host === "vill.test" && f.level === "note").map((f) => f.check), ["blank-page"]);
  // A game the list marks as still being built is named and left alone.
  assert.equal(r.log.some((request) => request.host === "soon.test"), false);
  assert.match(r.summary.replace(/\n\s*/g, " "), /soon\.test: The hub's list marks this game "building"\. It is listed, still being built, and was not audited\./);
  assert.deepEqual(r.audit.versions.villages, [{ host: "vill.test", version: "1.0.0" }]);
});

test("runner: a village's robots.txt that closes its documents for assistants fails for each, the skills too", async () => {
  const sites = healthy();
  sites["main.test"]["/api/games.json"] = json({ games: [{ id: "vill", url: "https://vill.test", status: "live" }] });
  sites["vill.test"] = village();
  // The platform's default today: everything under /api/ is closed.
  sites["vill.test"]["/robots.txt"] = text("User-agent: *\nDisallow: /api/\n");
  sites["vill.test"]["/api/agent/v1/skills"] = { status: 404, type: "text/plain", body: "Not found" };
  const r = await run(sites);
  // The two agent documents, and the address the discovery document links.
  assert.deepEqual(found(r.audit, "agent-docs-blocked").sort(), ["/api/agent/v1/openapi.json", "/api/agent/v1/skills", "/api/platform/info"]);
  assert.match(failing(r.audit, "agent-docs-blocked").find((f) => f.address.endsWith("/api/platform/info")).message, /^Named in the discovery document \(links\.platformInfo\)\./);
  assert.deepEqual(found(r.audit, "agent-docs"), ["/api/agent/v1/skills"]);
  const row = r.audit.scoreboard.rows.find((x) => x.host === "vill.test");
  assert.deepEqual([row.A, row.B], [3, 1]);
});

test("runner: a listed game that is not a Village OS village is not audited as one, and a village that is down is not a pass", async () => {
  const sites = healthy();
  sites["main.test"]["/api/games.json"] = json({ games: [{ id: "other", url: "https://other.test", status: "live" }, { id: "down", url: "https://down.test", status: "live" }] });
  sites["other.test"] = { "/": { body: html({ title: "Another game" }) }, "/api/platform/info": json({ product: "Something else", version: "9" }) };
  sites["down.test"] = () => ({ fails: "ENOTFOUND" });
  const r = await run(sites);
  assert.match(r.md, /other\.test: The hub lists this host as a live game, and its \/api\/platform\/info does not say it runs Village OS\. It was not audited as a village\./);
  assert.equal(r.log.filter((request) => request.host === "other.test").length, 1, "only the question of what it runs was asked");
  // The village that is down: its counted documents could not be measured, and the run is not a pass.
  assert.equal(r.audit.findings.filter((f) => f.host === "down.test" && f.check === "agent-docs" && f.level === "unmeasured").length, 3);
  assert.deepEqual(r.audit.unmeasuredHosts.map((h) => h.host), ["down.test"]);
  assert.equal(r.code, 2);
  assert.match(lastLine(r.summary), /^Exit 2\. No check fails, and 1 host could not be measured: down\.test\. That is not a pass\.$/);
});

// ==== Facts rules, live state and the things we run ====

test("runner: a rule tied to a switch runs in both directions, and counts under D", async () => {
  const paused = healthy();
  paused["main.test"]["/about"] = { body: html({ title: "About Main", canonical: "https://main.test/about", body: `<main><p>Come and join the live series. ${WORDS}</p></main>` }) };
  const a = await run(paused);
  assert.deepEqual(failing(a.audit).map((f) => `${f.check}:${f.test}:${f.detail.rule}`), ["stale-words:D:join-while-paused"]);
  assert.equal(a.audit.scoreboard.rows[0].D, 1);
  assert.equal(a.audit.scoreboard.rows[0].C, 0);
  assert.match(a.md, /- `series-paused`: The series is paused\./);

  // The series resumes and a page still says it is paused: the first version had no rule that could see this.
  const resumed = healthy();
  resumed["main.test"]["/api/pause"] = json({ paused: false });
  resumed["main.test"]["/about"] = { body: html({ title: "About Main", canonical: "https://main.test/about", body: `<main><p>Sorry, the series is paused. Come and join the live series. ${WORDS}</p></main>` }) };
  const b = await run(resumed);
  assert.deepEqual(failing(b.audit).map((f) => f.detail.rule), ["paused-while-running"]);
  assert.match(b.md, /- `series-paused`: The series is running\./);
  assert.equal(/does not hold/.test(b.md), false);

  // The switch cannot be read: neither rule ran, and that is said, not passed over.
  const unread = healthy();
  unread["main.test"]["/api/pause"] = { status: 503, body: "" };
  const c = await run(unread);
  assert.match(c.audit.findings.find((f) => f.check === "stale-words" && f.level === "unmeasured").message, /"series-paused" could not be read, so 2 rules that depend on it were not run: join-while-paused, paused-while-running\./);
  assert.equal(c.audit.complete, false);
});

test("runner: the example campaign check says when it could not run", async () => {
  const down = healthy();
  down["main.test"]["/api/campaigns"] = { status: 500, body: "" };
  const a = await run(down);
  assert.match(a.audit.findings.find((f) => f.check === "example-unlabelled" && f.level === "unmeasured").message, /the campaign list could not be read/);
  assert.equal(a.audit.complete, false);

  // The title field was renamed: the rows are still examples, and nothing can be looked for.
  const renamed = healthy();
  renamed["main.test"]["/api/campaigns"] = json({ rows: [{ id: 7, name: "Harmony Valley Ecovillage", isDemo: 1 }] });
  const b = await run(renamed);
  assert.match(b.audit.findings.find((f) => f.check === "example-unlabelled" && f.level === "unmeasured").message, /Could not measure 1 example campaign/);

  // A page that names an example and says "for example" elsewhere still fails, and an example's own page may be private.
  const named = healthy();
  named["main.test"]["/api/campaigns"] = json({ rows: [{ id: 7, title: "Harmony Valley Ecovillage", isDemo: 1 }] });
  named["main.test"]["/about"] = { body: html({ title: "About Main", canonical: "https://main.test/about", body: `<main><p>Harmony Valley Ecovillage is open. ${WORDS} For example, share this page.</p></main>` }) };
  named["main.test"]["/project/c7-harmony-valley"] = { body: html({ title: "Example: Harmony Valley Ecovillage", body: `<main><p>Example campaign: Harmony Valley Ecovillage.</p></main>`, head: NOINDEX }) };
  named["main.test"]["/llms.txt"] = text("# Main\n\n- [Home](https://main.test/)\n- [About](https://main.test/about)\n- [A campaign](https://main.test/project/c7-harmony-valley)\n");
  const c = await run(named);
  assert.deepEqual(found(c.audit, "example-unlabelled"), ["/about"]);
  // The example's own page asks not to be indexed, which is right, so it is no public-noindex failure.
  assert.deepEqual(found(c.audit, "public-noindex"), []);
  // It is listed in llms.txt, which a private page should not be.
  assert.deepEqual(found(c.audit, "listed-noindex"), ["/project/c7-harmony-valley"]);
});

test("runner: a page that names one of our things without its full name or a link fails", async () => {
  const sites = healthy();
  sites["main.test"]["/about"] = { body: html({ title: "About Main", canonical: "https://main.test/about", body: `<main><p>We also make the Village Tool. ${WORDS}</p></main>` }) };
  sites["main.test"]["/post/1"] = { body: html({ title: "The first post", canonical: "https://main.test/post/1", body: `<main><p>The Village Tool is <a href="/tool">described here</a>. ${WORDS}</p></main>` }) };
  const r = await run(sites);
  assert.deepEqual(found(r.audit, "named-with"), ["/about"]);
  assert.equal(failing(r.audit, "named-with")[0].test, "C");
  assert.match(failing(r.audit, "named-with")[0].message, /^The address names the Village Tool, and it never says "Village Tool by Main" and never links https:\/\/main\.test\/tool\./);
});

test("runner: files in a repository are read as plain text and held to the same rules", async () => {
  const sites = healthy();
  const f = facts();
  f.hosts.push({
    id: "repo", kind: "files", name: "Tool repository", home: "https://raw.test/example/tool/main", description: "The tool's repository.",
    files: ["/README.md", "/GUIDE.md", "/MISSING.md"], mustContain: [], neverSay: [],
  });
  sites["raw.test"] = {
    "/example/tool/main/README.md": text("# Village Tool\n\nVillage Tool by Main is free software.\n"),
    "/example/tool/main/GUIDE.md": text("# Guide\n\nThe Village Tool runs on a laptop. Remember: we are a bank.\n"),
  };
  const r = await run(sites, { factsFile: f });
  const mine = failing(r.audit).filter((x) => x.host === "Tool repository").map((x) => `${x.check} ${new URL(x.address).pathname.split("/").at(-1)}`);
  assert.deepEqual(mine.sort(), ["named-with GUIDE.md", "never-say GUIDE.md", "page-status MISSING.md"]);
  // The row is shown by the name the facts file gives it.
  assert.ok(r.audit.scoreboard.rows.some((row) => row.host === "Tool repository"));
  assert.match(r.md, /## Tool repository\n\nFiles read as plain text\./);
  assert.match(r.md, /### Every file read\n\n\| file \| status \|\n\|---\|---\|\n\| https:\/\/raw\.test\/example\/tool\/main\/README\.md \| 200 \|/);
  assert.match(r.md, /\| https:\/\/raw\.test\/example\/tool\/main\/MISSING\.md \| 404 \|/);
});

test("runner: each thing we run gets a row, and each no is a failing check under B", async () => {
  const sites = healthy();
  const f = facts();
  f.offerings = [
    { id: "about", name: "The about page", host: "main", pages: ["/about"], description: { kind: "llms" } },
    { id: "post", name: "The posts", host: "main", pages: ["/post/1"], description: { kind: "jsonLdType", type: "Article" } },
    { id: "facts", name: "Facts and history", host: "main", pages: ["/facts"], description: { kind: "file", address: "/api/catalog" } },
    { id: "tools", name: "The tools", host: "main", pages: ["/"], description: { kind: "none", waitsOn: "plan row 3.8" } },
    { id: "villages", name: "The agent documents", host: "main", pages: ["/"], description: { kind: "villageDocuments" } },
  ];
  sites["main.test"]["/api/catalog"] = { body: html({ title: "Main" }) };
  const r = await run(sites, { factsFile: f });
  const cells = Object.fromEntries(r.audit.offerings.map((row) => [row.id, row.cells]));
  assert.deepEqual(cells.about, { words: "yes", linked: "yes", described: "yes", open: "yes" });
  // The post page is sound and llms.txt does not link it, and it carries no Article.
  assert.deepEqual(cells.post, { words: "yes", linked: "no", described: "no", open: "none" });
  // A page that is still to be written, with a description that answers as a web page.
  assert.deepEqual(cells.facts, { words: "no", linked: "no", described: "no", open: "none" });
  assert.deepEqual(cells.tools, { words: "yes", linked: "yes", described: "no", open: "none" });
  // No village was audited, so its documents could not be measured.
  assert.equal(cells.villages.described, "unmeasured");
  const b = failing(r.audit).filter((x) => x.test === "B").map((x) => `${x.check}:${x.detail.offering}`);
  assert.deepEqual(b.sort(), ["offering-described:facts", "offering-described:post", "offering-described:tools", "offering-linked:facts", "offering-linked:post", "offering-page:facts"]);
  assert.equal(r.audit.scoreboard.rows[0].B, 6);
  // A page that is still to be written is on no list but ours: its row reports it, once, and Test A does not.
  assert.deepEqual(failing(r.audit).filter((x) => x.test === "A"), []);
  assert.match(failing(r.audit, "offering-described").find((x) => x.detail.offering === "facts").message, /its description for machines is the file at https:\/\/main\.test\/api\/catalog, which answers 200 with a web page in place of the file\./);
  assert.match(r.md, /\| Facts and history \| main\.test\/facts \| NO \| NO \| NO \(file\) \| - \|/);
});

// ==== The public copy, the token and the history ====

test("runner: the run's token goes to GitHub's API and to no other host", async () => {
  const sites = healthy();
  // GitHub sends the audit on to another host, as it does for a renamed repository.
  sites["api.github.com"]["/repos/example/village-os/releases/latest"] = { status: 301, headers: { location: "https://main.test/api/latest" } };
  sites["main.test"]["/api/latest"] = json({ tag_name: "v1.0.0" });
  const r = await run(sites, { env: { GITHUB_TOKEN: "a-token" } });
  const withToken = r.log.filter((request) => "authorization" in request.headers);
  assert.ok(withToken.length >= 1);
  assert.deepEqual([...new Set(withToken.map((request) => request.host))], ["api.github.com"]);
  assert.equal(r.log.filter((request) => request.host === "main.test").some((request) => "authorization" in request.headers), false);
  assert.equal(JSON.stringify(r.audit).includes("a-token"), false);
});

test("runner: the public copy holds back a finding about money, in a row of its own", async () => {
  const sites = healthy();
  sites["main.test"]["/about"] = { body: html({ title: "About Main", canonical: "https://main.test/about", body: `<main><p>Members earn a 12% return. Also, we are a bank. ${WORDS}</p></main>` }) };
  const open = await run(sites);
  assert.deepEqual(failing(open.audit).map((f) => f.detail.rule).sort(), ["about-money", "plain-untruth"]);
  const pub = await run(sites, { args: ["--public"] });
  assert.equal(pub.code, 1);
  assert.deepEqual(failing(pub.audit).map((f) => f.detail.rule), ["plain-untruth"]);
  assert.deepEqual(pub.audit.heldBack, { total: 1, failing: 1 });
  const everything = `${JSON.stringify(pub.audit)}\n${pub.md}\n${pub.summary}\n${pub.summaryMd}`;
  for (const secret of ["about-money", "12% return", "we are a bank", "Members earn"]) assert.equal(everything.includes(secret), false, secret);
  assert.deepEqual(pub.audit.scoreboard.rows.map((row) => `${row.host} ${row.C}`), ["main.test 1", "held back 1"]);
  assert.match(pub.summary.replace(/\n\s*/g, " "), /1 finding is held back from this public report\. They are about money, the cooperative or a person\. Nobody is sent them/);
  assert.match(pub.summary, /Full report: the file audit\.md in the artifact llm-audit-report/);
  assert.equal(/[A-Z]:\\|\/tmp\//.test(pub.summary), false, "a public summary names no path on the machine that made it");
});

test("runner: the history counts the days in a row and says what is new", async () => {
  const first = await run(healthy(), { historyBefore: "" });
  assert.match(first.summary, /Days in a row with A, B and D at zero and everything measured: 1 of 14\./);
  assert.match(first.history, /^<!-- llm-audit-history: \{"days":\[\{"day":"2026-12-23","A":0,"B":0,"D":0,"ok":true\}\]/);

  // The line as the issue would hold it, with a clean day before today.
  const earlier = lib.historyLine(lib.updateHistory({ days: [], last: null }, { day: "2026-12-22", A: 0, B: 0, D: 0, complete: true, kinds: {} }));
  const second = await run(healthy(), { historyBefore: `The audit found failing checks.\n\n${earlier}\n` });
  assert.match(second.summary, /Days in a row with A, B and D at zero and everything measured: 2 of 14\./);
  assert.match(second.summary, /New since the last run \(2026-12-22\): nothing\./);

  // A new failure today ends the row and is named, in the public copy too.
  const sites = healthy();
  sites["main.test"]["/about"] = { body: html({ title: "About Main", canonical: "https://main.test/about", body: `<main><p>Members earn a 12% return. ${WORDS}</p></main>`, head: NOINDEX }) };
  const third = await run(sites, { historyBefore: earlier, args: ["--public"] });
  assert.match(third.summary, /Days in a row with A, B and D at zero and everything measured: 0 of 14\./);
  assert.match(third.summary.replace(/\n\s*/g, " "), /New since the last run \(2026-12-22\): 2 new kinds of failure: main\.test \| public-noindex \(1\); held back \(1\)\./);
  assert.equal(third.audit.history.heldBackRose, true);
  assert.equal(third.history.includes("about-money"), false);

  // A run by hand with no history file says nothing about days in a row, and writes no history.
  const byHand = await run(healthy());
  assert.equal(/Days in a row/.test(byHand.summary), false);
  assert.equal(byHand.history, null);
  // A run of one host is a partial reading: it never counts as a day.
  const partial = await run(healthy(), { historyBefore: "", args: ["--host", "main"] });
  assert.match(partial.summary, /Days in a row with A, B and D at zero and everything measured: 0 of 14\./);
});

test("runner: without the crawler sample no request carries a crawler's name, and the report says it was left out", async () => {
  const r = await run(healthy(), { args: ["--no-matrix"] });
  assert.equal(r.code, 0);
  assert.equal(r.log.every((request) => request.headers["user-agent"] === lib.READER_USER_AGENT), true);
  assert.match(r.summary.replace(/\n\s*/g, " "), /every host: The sample pages were not fetched again as each crawler: --no-matrix was given\./);
  // The crawler sample is no part of the plan's pass condition for Test A, so the day still counts.
  assert.equal(r.audit.complete, true);
});

test("runner: the fund-claims gate's lists run over what is served", async () => {
  const sites = healthy();
  sites["main.test"]["/about"] = { body: html({ title: "About Main", canonical: "https://main.test/about", body: `<main><p>The fund is open to accredited investors. ${WORDS}</p></main>` }) };
  const f = facts();
  f.fundClaimsGate = { file: "scripts/check-fund-claims.mjs", added: "2026-12-23", skip: [], hosts: { main: { phrases: { at: "*" } } } };
  const gate = { RETIRED: ["fund is open"], G5_RULES: [{ label: "accredited investor", re: /\baccredited\s+investors?\b/gi }], TRACTION_RULE: { re: /\b\d+\s+players\b/gi } };
  const r = await run(sites, { factsFile: f, gate });
  assert.deepEqual(failing(r.audit).map((x) => x.detail.rule).sort(), ["gate-phrase-accredited-investor", "gate-retired-fund-is-open"]);
  assert.equal(failing(r.audit).every((x) => x.detail.sensitive === true && x.test === "C"), true);
  // With no gate to read, the audit says its rules did not run.
  f.fundClaimsGate.file = "scripts/no-such-gate.mjs";
  const missing = await run(sites, { factsFile: f, gate: "load" });
  assert.match(missing.audit.findings.find((x) => x.check === "source-unread").message, /Could not read the fund-claims gate's lists/);
  assert.equal(missing.audit.complete, false);
});

// ==== What the run could not reach ====

test("runner: addresses left out by a cap or by --max are named, and the run does not count as a passing day", async () => {
  const sites = healthy();
  const many = Array.from({ length: 40 }, (_, i) => `/post/${i + 1}`);
  for (const path of many) sites["main.test"][path] = { body: html({ title: `Post ${path}`, description: `About ${path}.`, canonical: `https://main.test${path}` }) };
  sites["main.test"]["/sitemap.xml"] = text(
    `<urlset>${["/", "/about", ...many].map((path, i) => `<url><loc>https://main.test${path}</loc><lastmod>2026-11-${String((i % 28) + 1).padStart(2, "0")}</lastmod></url>`).join("")}</urlset>`,
    "application/xml",
  );
  // Everything fits: the run is whole.
  const whole = await run(sites, { args: ["--no-matrix"] });
  assert.equal(whole.code, 0, whole.summary);
  assert.equal(whole.audit.complete, true);

  // --max leaves addresses out, and says which.
  const capped = await run(sites, { args: ["--no-matrix", "--max", "5"] });
  const left = capped.audit.notCovered.find((item) => /--max 5 was given/.test(item.what));
  assert.ok(left && left.kind === "lost");
  // The home page, /about, /sign-in and forty posts, less the five that were fetched.
  assert.equal(left.addresses.length, 40 + 3 - 5, "every address left out is listed");
  assert.equal(capped.audit.complete, false);
  assert.match(lastLine(capped.summary), /not count as a passing day\.$/);

  // The cap for one host is reached: the rest of its addresses are named as lost.
  const f = facts();
  f.limits.requestsPerHost = 30;
  const tight = await run(sites, { args: ["--no-matrix"], factsFile: f });
  // Thirty for the host itself, and three questions about live state asked before any host.
  const asked = tight.log.filter((request) => request.host === "main.test").length;
  assert.ok(asked <= 30 + 3 && asked >= 25, `the cap binds: ${asked} requests`);
  const lost = tight.audit.notCovered.filter((item) => item.kind === "lost" && /request cap was reached/.test(item.what));
  assert.ok(lost.length >= 1 && lost[0].addresses.length > 5);
  assert.equal(tight.audit.complete, false);

  // The cap for the whole run is reached before a host is asked at all: that host was not measured.
  const g = facts();
  g.limits.requestsPerRun = 12;
  g.hosts.push({ id: "second", name: "Second", home: "https://second.test", description: "A second site.", expects: { robots: true, sitemap: true, llms: true, llmsFull: false, feed: null }, extraAddresses: [], mustContain: [], neverSay: [] });
  sites["second.test"] = { "/": { body: html({ title: "Second", canonical: "https://second.test/" }) } };
  const cut = await run(sites, { args: ["--no-matrix"], factsFile: g });
  assert.ok(cut.log.length <= 12);
  assert.deepEqual(cut.audit.unmeasuredHosts.map((h) => h.host), ["second.test"]);
  assert.equal(cut.log.some((request) => request.host === "second.test"), false);
  assert.notEqual(cut.code, 0);
});

test("runner: a crawler that gets another answer than a plain reader fails, twice over, and one bad answer is a warning", async () => {
  const sites = healthy();
  const about = sites["main.test"]["/about"];
  let flaky = 0;
  sites["main.test"]["/about"] = (u, options) => {
    const agent = options.headers["user-agent"];
    // One crawler is turned away every time, one gets another page, one stumbles once.
    if (/GPTBot/.test(agent)) return { status: 503, body: "" };
    if (/ClaudeBot\//.test(agent)) return { body: html({ title: "About Main", canonical: "https://main.test/about", body: "<main><p>A page for crawlers only.</p></main>" }) };
    // The client asks once more by itself after a 502, so the stumble has to outlast both of those tries.
    if (/CCBot/.test(agent) && flaky++ < 2) return { status: 502, body: "bad gateway" };
    return about;
  };
  const r = await run(sites);
  const differs = failing(r.audit, "crawler-differs");
  assert.deepEqual(differs.map((f) => f.detail.crawler).sort(), ["ClaudeBot", "GPTBot"]);
  assert.equal(differs.find((f) => f.detail.crawler === "GPTBot").message, "As GPTBot the address answers 503. A plain reader gets 200.");
  assert.match(differs.find((f) => f.detail.crawler === "ClaudeBot").message, /the page is not the page a plain reader gets, on both tries/);
  assert.deepEqual(r.audit.findings.filter((f) => f.check === "crawler-unsteady").map((f) => `${f.level}:${f.detail.crawler}`), ["warn:CCBot"]);
  const tally = r.audit.hosts[0].matrix.addresses.find((a) => a.url.endsWith("/about"));
  assert.deepEqual([tally.same, tally.different, tally.unmeasured], [lib.CRAWLERS.length - 2, 2, 0]);
  assert.equal(r.code, 1);
});

test("runner: a page that belongs to another host must answer 404 here, or send the reader there", async () => {
  const sites = healthy();
  const f = facts();
  f.hosts[0].notHere = ["/fund", "/elsewhere"];
  // The first is served here as if it were this host's page. The second is sent to the host it belongs to.
  sites["main.test"]["/fund"] = { body: html({ title: "A fund page", canonical: "https://main.test/fund" }) };
  sites["main.test"]["/elsewhere"] = { status: 301, headers: { location: "https://api.github.com/elsewhere" } };
  sites["api.github.com"]["/elsewhere"] = { body: "there" };
  const r = await run(sites, { factsFile: f });
  assert.deepEqual(found(r.audit, "false-found"), ["/fund"]);
  assert.match(failing(r.audit, "false-found")[0].message, /belongs to another host, and this host answers 200 for it/);
});
