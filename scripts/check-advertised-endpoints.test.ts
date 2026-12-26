/**
 * When scripts/check-advertised-endpoints.mjs says no.
 *
 * The check runs in CI, so what counts is how it exits. Each case writes a few
 * files into a folder of its own and runs the real script there, the way CI
 * runs it: node scripts/check-advertised-endpoints.mjs.
 *
 * An address the check cannot place fails the run. The first case holds that:
 * a page address with no page behind it.
 *
 * A check that fails the run has to be right about what it fails. So the later
 * cases take addresses the code joins together, with plus signs or in a
 * template, and hold the check to both halves: a real page passes whatever is
 * joined on after it, and a wrong address fails however it is split up.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SCRIPT = path.resolve(__dirname, "check-advertised-endpoints.mjs");

/** Each case starts a fresh copy of node. A busy machine needs longer than the default. */
const SLOW = 60_000;

/** The app every case starts from: three pages, a feed, and a router mounted at a prefix. */
const APP = [
  '<Route path={"/"}><Home /></Route>',
  '<Route path={"/fund"}><Fund /></Route>',
  '<Route path={"/events/:id"}><EventDetail /></Route>',
].join("\n");
const SERVER = ['app.get("/api/feed", feed);', 'app.use("/api/trpc", trpc);'].join("\n");

let base = "";
let folders = 0;

beforeAll(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), "advertised-endpoints-"));
});

afterAll(() => {
  if (base) fs.rmSync(base, { recursive: true, force: true });
});

/** Writes the files into a fresh folder beside the app above, and runs the check there. */
function check(files: Record<string, string>): { code: number | null; out: string } {
  const dir = path.join(base, String(++folders));
  const all: Record<string, string> = { "client/src/App.tsx": APP, "server/routes.ts": SERVER, ...files };
  for (const [file, text] of Object.entries(all)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  }
  const run = spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: "utf8" });
  return { code: run.status, out: run.stdout };
}

describe("an address nothing answers fails the run", () => {
  it("a page address with no route", () => {
    const { code, out } = check({ "client/src/links.ts": 'export const a = "https://regencivics.earth/no-such-page";' });
    expect(code).toBe(1);
    expect(out).toContain("regencivics.earth/no-such-page");
    expect(out).toContain("NOT RESOLVED");
    expect(out).toContain("no client route or server handler matches it");
  }, SLOW);

  it("an address under /api/ with no handler", () => {
    const { code, out } = check({ "client/src/links.ts": 'export const a = "https://regencivics.earth/api/nothing-here";' });
    expect(code).toBe(1);
    expect(out).toContain("no server handler answers this path");
  }, SLOW);

  it("any address on the hub. host", () => {
    const { code, out } = check({ "shared/links.ts": 'export const a = "https://hub.regencivics.earth/api/feed";' });
    expect(code).toBe(1);
    expect(out).toContain("hub.regencivics.earth");
  }, SLOW);

  it("a path a fork is told to call, with no handler", () => {
    const { code, out } = check({ "shared/endpoints.ts": 'export const INFO = "/api/platform/info";' });
    expect(code).toBe(1);
    expect(out).toContain("fork-facing path with no server handler");
  }, SLOW);

  it("a feed a fork is told to read, with no handler", () => {
    // The dot in its name makes no difference: a fork calls the path, so a
    // handler has to answer it.
    const { code, out } = check({ "shared/endpoints.ts": 'export const FEED = "/api/federation/made-up.json";' });
    expect(code).toBe(1);
    expect(out).toContain("/api/federation/made-up.json");
    expect(out).toContain("fork-facing path with no server handler");
  }, SLOW);

  // A procedure that no router defines, so no line of the check's list can
  // come to name it. Its last piece is longer than a file ending, so the rule
  // for files does not pass the address over before the list is asked.
  const NO_SUCH_PROCEDURE = "/api/trpc/madeUp.forThisTest";

  it("an address behind a router the check cannot read", () => {
    // The check cannot tell whether that router answers it, and says so by failing.
    const { code, out } = check({ "client/src/links.ts": `export const a = "https://regencivics.earth${NO_SUCH_PROCEDURE}";` });
    expect(code).toBe(1);
    expect(out).toContain(`regencivics.earth${NO_SUCH_PROCEDURE}`);
    expect(out).toContain("under a mounted prefix");
  }, SLOW);

  it("the same for a path a fork is told to call", () => {
    const { code, out } = check({ "shared/endpoints.ts": `export const MADE_UP = "${NO_SUCH_PROCEDURE}";` });
    expect(code).toBe(1);
    expect(out).toContain(NO_SUCH_PROCEDURE);
    expect(out).toContain("under a mounted prefix");
  }, SLOW);
});

describe("an address behind that router, once the list says what answers it", () => {
  it("passes by rule, as a page address and as a path a fork is told to call", () => {
    const { code, out } = check({
      "client/src/links.ts": 'export const a = "https://regencivics.earth/api/trpc/meta.contract";',
      "shared/endpoints.ts": 'export const CONTRACT = "/api/trpc/meta.contract";',
    });
    expect(code).toBe(0);
    expect(out).toContain("0 addresses looked up");
  }, SLOW);
});

describe("an address something answers passes", () => {
  it("a page with a route and a feed with a handler", () => {
    const { code, out } = check({
      "client/src/links.ts": [
        'export const a = "https://regencivics.earth/fund";',
        'export const b = "Read more at regencivics.earth/fund.";',
        'export const c = "https://regencivics.earth/api/feed";',
      ].join("\n"),
    });
    expect(code).toBe(0);
    expect(out).toContain("2 addresses looked up");
  }, SLOW);

  it("a feed a fork is told to read, with a handler", () => {
    // Looked up among the handlers, and counted as looked up: the rule for
    // file extensions belongs to regencivics.earth addresses alone.
    const { code, out } = check({
      "server/feeds.ts": 'app.get("/api/federation/projects.json", projects);',
      "shared/endpoints.ts": 'export const FEED = "/api/federation/projects.json";',
    });
    expect(code).toBe(0);
    expect(out).toContain("1 address looked up");
    expect(out).toContain("0 with a file extension");
  }, SLOW);

  it("files the server sends as they are, and pages the build writes", () => {
    // These pass by rule, with no route or handler compared, and the closing
    // line says so.
    const { code, out } = check({
      "client/src/links.ts": [
        'export const a = "https://regencivics.earth/llms.txt";',
        'export const b = "https://regencivics.earth/sitemap.xml";',
        'export const c = "https://regencivics.earth/images/ship/hero.jpg";',
        'export const d = "https://regencivics.earth/blog/a-post-the-build-writes";',
      ].join("\n"),
    });
    expect(code).toBe(0);
    expect(out).toContain("0 addresses looked up");
    expect(out).toContain("4 passed over by rule");
    expect(out).toContain("3 with a file extension, 1 sent as a file or written by the build");
  }, SLOW);

  it("an address that only a comment mentions", () => {
    const { code, out } = check({
      "client/src/links.ts": ["// The old plan lived at https://regencivics.earth/no-such-page", "export const a = 1;"].join("\n"),
    });
    expect(code).toBe(0);
    expect(out).toContain("0 addresses looked up");
  }, SLOW);
});

describe("an address with a part filled in at run time", () => {
  it("passes when a route takes a value there", () => {
    const { code } = check({
      "client/src/links.ts": "export const a = (id: number) => `https://regencivics.earth/events/${id}`;",
    });
    expect(code).toBe(0);
  }, SLOW);

  it("passes when it is joined with a plus sign", () => {
    const { code } = check({
      "client/src/links.ts": 'export const a = (id: number) => "https://regencivics.earth/events/" + id;',
    });
    expect(code).toBe(0);
  }, SLOW);

  it("fails when no route takes a value there", () => {
    const { code, out } = check({
      "client/src/links.ts": "export const a = (id: number) => `https://regencivics.earth/gatherings/${id}`;",
    });
    expect(code).toBe(1);
    expect(out).toContain("regencivics.earth/gatherings/${...}");
  }, SLOW);

  it("reads on past the filled-in part", () => {
    // /events/:id is a page. /events/:id/tickets is not.
    const { code, out } = check({
      "client/src/links.ts": "export const a = (id: number) => `https://regencivics.earth/events/${id}/tickets`;",
    });
    expect(code).toBe(1);
    expect(out).toContain("regencivics.earth/events/${...}/tickets");
  }, SLOW);

  it("leaves an address alone when its whole path arrives at run time", () => {
    // The first and the last leave the bare host, and the second a path whose
    // first piece is filled in. Both count as passed over.
    const { code, out } = check({
      "client/src/links.ts": [
        "export const a = (path: string) => `https://regencivics.earth${path}`;",
        "export const b = (page: string) => `https://regencivics.earth/${page}`;",
        'export const c = (path: string) => "https://regencivics.earth" + path;',
      ].join("\n"),
    });
    expect(code).toBe(0);
    expect(out).toContain("0 addresses looked up");
    expect(out).toContain("2 passed over by rule (2 home page or path set at run time,");
  }, SLOW);

  it("reads on past a value joined with plus signs", () => {
    // The same wrong address as the template two cases up, written the older
    // way: once with a name between the plus signs and once with a call.
    const { code, out } = check({
      "client/src/name.ts": 'export const a = (id: number) => "https://regencivics.earth/events/" + id + "/tickets";',
      "client/src/call.ts":
        'export const a = (id: number) => "https://regencivics.earth/events/" + encodeURIComponent(String(id)) + "/tickets";',
    });
    expect(code).toBe(1);
    expect(out).toContain("regencivics.earth/events/${...}/tickets");
    expect(out).toContain("name.ts");
    expect(out).toContain("call.ts");
  }, SLOW);

  it("reads through a string and a template joined to each other", () => {
    const { code, out } = check({
      "client/src/first.ts": 'export const a = (id: number) => "https://regencivics.earth/events/" + `${id}/tickets`;',
      "client/src/second.ts": 'export const a = (id: number) => `https://regencivics.earth/events/${id}` + "/tickets";',
    });
    expect(code).toBe(1);
    expect(out).toContain("regencivics.earth/events/${...}/tickets");
    expect(out).toContain("first.ts");
    expect(out).toContain("second.ts");
  }, SLOW);

  it("takes the address to stop at a value when nothing readable follows it", () => {
    const { code, out } = check({
      "client/src/links.ts": [
        'export const a = (e: { id?: number }) => "https://regencivics.earth/events/" + e?.id;',
        'export const b = (id: number, tail: string) => "https://regencivics.earth/events/" + id + tail;',
        'export const c = (id: number) => "https://regencivics.earth/events/" + id + "?from=mail";',
        "export const d = (id: number, tail: string) => `https://regencivics.earth/events/${id}${tail}`;",
      ].join("\n"),
    });
    expect(out).toContain("1 address looked up");
    expect(code).toBe(0);
  }, SLOW);
});

describe("a real address with a query, a hash or more of a sentence after it", () => {
  // What follows a whole piece of the path is no new piece of it. /fund and
  // /api/feed are what gets looked up, and both are answered.
  it("passes when the rest is joined on with a plus sign", () => {
    const { code, out } = check({
      "client/src/links.ts": [
        'export const a = (query: string) => "https://regencivics.earth/fund" + query;',
        'export const b = (id: number) => "https://regencivics.earth/api/feed" + "?type=forum&id=" + id;',
      ].join("\n"),
    });
    expect(out).toContain("2 addresses looked up");
    expect(code).toBe(0);
  }, SLOW);

  it("passes when a value follows it in a template", () => {
    const { code, out } = check({
      "client/src/links.ts": [
        "export const a = (query: string) => `https://regencivics.earth/fund${query}`;",
        "export const b = (query: string) => `https://regencivics.earth/api/feed${query}`;",
      ].join("\n"),
    });
    expect(out).toContain("2 addresses looked up");
    expect(code).toBe(0);
  }, SLOW);

  it("passes when a sentence ends in it and carries on in the next string", () => {
    const { code, out } = check({
      "server/mail.ts": [
        "export const text = (name: string) =>",
        '  "The dates are at https://regencivics.earth/fund" +',
        '  " and the recordings follow." +',
        '  " Read more at regencivics.earth/fund." + name;',
      ].join("\n"),
    });
    expect(out).toContain("1 address looked up");
    expect(code).toBe(0);
  }, SLOW);

  it("still fails when the address is wrong, and reports it as written", () => {
    const { code, out } = check({
      "client/src/links.ts": [
        'export const a = (query: string) => "https://regencivics.earth/no-such-page" + query;',
        "export const b = (query: string) => `https://regencivics.earth/api/nothing-here${query}`;",
      ].join("\n"),
    });
    expect(code).toBe(1);
    expect(out).toContain("regencivics.earth/no-such-page\n");
    expect(out).toContain("regencivics.earth/api/nothing-here\n");
    expect(out).not.toContain("${...}");
  }, SLOW);
});

describe("an address written across several strings", () => {
  it("passes when the strings join into a page", () => {
    const { code, out } = check({
      "client/src/links.ts": [
        'export const a = (id: number) => "https://regencivics.earth/events" + "/" + id;',
        'export const b = "https://regencivics.earth" + "/fund";',
      ].join("\n"),
    });
    expect(out).toContain("2 addresses looked up");
    expect(code).toBe(0);
  }, SLOW);

  it("fails when they join into an address nothing answers", () => {
    const { code, out } = check({
      "client/src/links.ts": [
        'export const a = "https://regencivics.earth/events/" + "archive" + "/list";',
        'export const b = "https://regencivics.earth" + "/no-such-page";',
      ].join("\n"),
    });
    expect(code).toBe(1);
    expect(out).toContain("regencivics.earth/events/archive/list");
    expect(out).toContain("regencivics.earth/no-such-page");
  }, SLOW);
});

describe("the closing line of a run that passes", () => {
  it("says how many addresses were looked up and how many were passed over, kind by kind", () => {
    // Two addresses are compared with the routes and the handlers: a page and
    // a feed. Five are passed over by rule: the bare host, a path filled in at
    // run time, a file, a page the build writes and the stand-in. The comment,
    // the address on the church's host and the test file are never read.
    const { code, out } = check({
      "client/src/links.ts": [
        "// A comment may name https://regencivics.earth/no-such-page",
        'export const church = "https://core.regencivics.earth/no-such-page";',
        'export const home = "https://regencivics.earth";',
        'export const page = "https://regencivics.earth/fund";',
        'export const feed = "https://regencivics.earth/api/feed";',
        'export const file = "https://regencivics.earth/llms.txt";',
        'export const post = "https://regencivics.earth/blog/a-post-the-build-writes";',
        "export const any = (name: string) => `https://regencivics.earth/${name}`;",
      ].join("\n"),
      "shared/siteContext.ts": 'export const hint = "Preferred markdown link form: [Label](https://regencivics.earth/path)";',
      "server/thing.test.ts": 'expect(link).toBe("https://regencivics.earth/made-up-for-a-test");',
    });
    expect(code).toBe(0);
    expect(out).toContain(
      "advertised-endpoints: 2 addresses looked up among 3 client routes and 2 server handlers, each with an answer; " +
        "5 passed over by rule (2 home page or path set at run time, 1 with a file extension, " +
        "1 sent as a file or written by the build, 1 stand-in); " +
        "other hosts, comment lines, this script and 1 test file left out.",
    );
  }, SLOW);
});

describe("test files are left out, and counted", () => {
  it("an address a test makes up is nobody's to answer", () => {
    const { code, out } = check({
      "server/thing.test.ts": 'expect(link).toBe("https://regencivics.earth/made-up-for-a-test");',
    });
    expect(code).toBe(0);
    expect(out).toContain("1 test file left out");
  }, SLOW);

  it("a handler a test registers answers nobody", () => {
    const { code, out } = check({
      "server/thing.test.ts": 'app.get("/api/only-in-a-test", handler);',
      "client/src/links.ts": 'export const a = "https://regencivics.earth/api/only-in-a-test";',
    });
    expect(code).toBe(1);
    expect(out).toContain("no server handler answers this path");
  }, SLOW);
});

describe("a stand-in for an address", () => {
  const SENTENCE = 'export const hint = "Preferred markdown link form: [Label](https://regencivics.earth/path)";';

  it("passes in the one file listed for it, and is counted", () => {
    const { code, out } = check({ "shared/siteContext.ts": SENTENCE });
    expect(code).toBe(0);
    expect(out).toContain(", 1 stand-in)");
  }, SLOW);

  it("fails anywhere else", () => {
    expect(check({ "shared/other.ts": SENTENCE }).code).toBe(1);
  }, SLOW);

  it("fails when another file writes it as well", () => {
    const { code, out } = check({ "shared/siteContext.ts": SENTENCE, "shared/other.ts": SENTENCE });
    expect(code).toBe(1);
    expect(out).toContain("other.ts");
  }, SLOW);
});
