/**
 * The status line for an address nothing serves, over real HTTP.
 *
 * Programs that look under /.well-known for a manifest, a security contact or
 * a sign-in document read the status first: 200 means "found". So an address
 * there answers 200 only when a handler answers it or a file sits at that
 * path in the build, and every other one answers 404, the same as a made-up
 * address anywhere else on the site. The embed widgets get the same
 * treatment: the real ones answer from server/routes/embed.ts, and nothing
 * else under /embed is a page.
 *
 * server/crawler-serving.test.ts makes this kind of request against the real
 * build, so it runs only where dist/public exists. This file brings its own
 * small shell and hands the folder to serveStatic, so it runs on every machine
 * and in CI, where no build exists yet when the tests run.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import express from "express";
import { get as httpGet, type Server } from "node:http";
import fs from "fs";
import os from "os";
import path from "path";
import { CORE_ROUTES } from "./_core/core-crawler";
import { serveStatic } from "./_core/vite";
import { registerEmbedRoutes } from "./routes/embed";
import { CORE_SITE_URL } from "@shared/villageOsOffer";

// The head tags the catch-all rewrites, and the root the app mounts on. The
// marker tells this shell apart from a widget page in the assertions below.
const SHELL_MARKER = 'name="fixture-shell"';
const SHELL = `<!doctype html>
<html lang="en">
  <head>
    <meta name="robots" content="index, follow, max-image-preview:large" />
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

const CHURCH_HOST = "core.regencivics.earth";
const UP_HOST = "up.regencivics.earth";

// Two files for the build's .well-known folder, where the build would copy
// them from client/public/.well-known. The second has a name that starts with
// a dot.
const PLACED_FILE = "fixture-placed.txt";
const DOT_NAMED_FILE = ".fixture-dot-named.txt";
const PLACED_WORDS = "A file placed in the build's .well-known folder.";
const POST_SLUG = "fixture-post";
const POST_WORDS = "A post the build wrote.";

let server: Server;
let port = 0;
let buildDir = "";

beforeAll(async () => {
  buildDir = fs.mkdtempSync(path.join(os.tmpdir(), "not-found-serving-"));
  fs.writeFileSync(path.join(buildDir, "index.html"), SHELL);
  fs.mkdirSync(path.join(buildDir, ".well-known"));
  fs.writeFileSync(path.join(buildDir, ".well-known", PLACED_FILE), PLACED_WORDS);
  fs.writeFileSync(path.join(buildDir, ".well-known", DOT_NAMED_FILE), PLACED_WORDS);
  // A blog post where the build would write one.
  fs.mkdirSync(path.join(buildDir, "blog", POST_SLUG), { recursive: true });
  fs.writeFileSync(path.join(buildDir, "blog", POST_SLUG, "index.html"), SHELL.replace("</body>", `<p>${POST_WORDS}</p></body>`));
  const app = express();
  // The order server/_core/index.ts uses: the widgets first, then the
  // catch-all. A case below reads index.ts to hold the two files to it.
  registerEmbedRoutes(app);
  serveStatic(app, buildDir);
  await new Promise<void>((done) => {
    server = app.listen(0, "127.0.0.1", () => done());
  });
  const addr = server.address();
  port = typeof addr === "object" && addr ? addr.port : 0;
});

afterAll(async () => {
  if (server) await new Promise<void>((done) => server.close(() => done()));
  if (buildDir) fs.rmSync(buildDir, { recursive: true, force: true });
});

/** One GET, with the Host header a request to another of our hosts would carry. */
function get(pathname: string, host?: string): Promise<{ status: number; body: string; cacheControl: string; location: string }> {
  return new Promise((done, fail) => {
    httpGet(
      { host: "127.0.0.1", port, path: pathname, agent: false, headers: host ? { host } : {} },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => {
          body += chunk;
        });
        res.on("end", () =>
          done({
            status: res.statusCode ?? 0,
            body,
            cacheControl: String(res.headers["cache-control"] ?? ""),
            location: String(res.headers.location ?? ""),
          }),
        );
      },
    ).on("error", fail);
  });
}

describe("an address under /.well-known that nothing serves", () => {
  it.each([
    "/.well-known",
    "/.well-known/",
    "/.well-known/made-up-name-xyz",
    "/.well-known/security.txt",
    "/.well-known/mcp.json",
    "/.well-known/ai-plugin.json",
    "/.well-known/agent-card.json",
    "/.well-known/openid-configuration",
    "/.well-known/oauth-protected-resource",
    "/.well-known/nested/made-up.json",
  ])("answers 404 for %s", async (pathname) => {
    expect((await get(pathname)).status).toBe(404);
  });

  it("answers the same as a made-up address anywhere else", async () => {
    expect((await get("/totally-made-up-route")).status).toBe(404);
    expect((await get("/.well-known/totally-made-up-route")).status).toBe(404);
  });

  it("keeps the app in the body and names the home page as canonical", async () => {
    // A person who mistyped an address still lands in the app. A page that
    // does not exist never names itself as the original.
    const res = await get("/.well-known/made-up-name-xyz");
    expect(res.status).toBe(404);
    expect(res.body).toContain(SHELL_MARKER);
    expect(res.body).toContain('<div id="root">');
    expect(res.body).toContain('<link rel="canonical" href="https://regencivics.earth"');
    expect(res.body).not.toContain("made-up-name-xyz");
  });

  it.each([CHURCH_HOST, UP_HOST])("answers 404 on %s too", async (host) => {
    expect((await get("/.well-known/made-up-name-xyz", host)).status).toBe(404);
    expect((await get("/.well-known/security.txt", host)).status).toBe(404);
  });
});

describe("the app's own page-not-found screen", () => {
  // /404 is a route in the app's table, because the app draws that screen
  // there. As an address it is a page that does not exist.
  it.each(["/404", "/404/"])("answers 404 for %s, with the app in the body", async (pathname) => {
    const res = await get(pathname);
    expect(res.status).toBe(404);
    expect(res.body).toContain(SHELL_MARKER);
    expect(res.body).toContain('<div id="root">');
  });

  it("names the home page as canonical, never itself", async () => {
    const res = await get("/404");
    expect(res.body).toContain('<link rel="canonical" href="https://regencivics.earth"');
    expect(res.body).not.toContain('href="https://regencivics.earth/404"');
  });

  it.each([CHURCH_HOST, UP_HOST])("answers 404 on %s too", async (host) => {
    expect((await get("/404", host)).status).toBe(404);
  });
});

describe("a file placed in the build's .well-known folder", () => {
  it("answers 200 with its own words, unless its own name starts with a dot", async () => {
    // The second way an address under /.well-known answers 200: the static
    // middleware finds a file at that path in the build and sends it as it
    // is, ahead of the catch-all. The note on prefixes in shared/appRoutes.ts
    // says so, and this case holds it to the server.
    const placed = await get(`/.well-known/${PLACED_FILE}`);
    expect(placed.status).toBe(200);
    expect(placed.body).toBe(PLACED_WORDS);
    // It carries the one-year cache header the middleware sets, which is why
    // a document that changes belongs behind a handler.
    expect(placed.cacheControl).toMatch(/max-age=31536000, immutable/);
    // A name that starts with a dot keeps a file unsent. Its address answers
    // 404 with the app, like any other address nothing serves.
    const dotNamed = await get(`/.well-known/${DOT_NAMED_FILE}`);
    expect(dotNamed.status).toBe(404);
    expect(dotNamed.body).toContain(SHELL_MARKER);
  });
});

describe("real pages still answer 200 from the same server", () => {
  // The known positives. Without them every 404 above would also pass against
  // a server that answered 404 to everything.
  it.each(["/glossary", "/community", "/notifications", "/learn"])("answers 200 for %s", async (pathname) => {
    const res = await get(pathname);
    expect(res.status).toBe(200);
    expect(res.body).toContain(SHELL_MARKER);
  });

  it("answers 200 for a church page on the church host and a United Planet page on its host", async () => {
    expect((await get("/faith", CHURCH_HOST)).status).toBe(200);
    expect((await get("/games", UP_HOST)).status).toBe(200);
  });
});

describe("the church's host has the church's pages, and no others", () => {
  // Until 2026-12-26 this host answered 200 for every address of the hub's,
  // with the hub's words (at /fund, twelve hundred about the cooperative),
  // while the church's app drew "not found". The page people come to after
  // giving answered 404. And every church page named an address on
  // regencivics.earth as its own, where all but the home page are 404s.
  it.each([...CORE_ROUTES])("answers 200 for %s, and the page names its own address there", async (pathname) => {
    const res = await get(pathname, CHURCH_HOST);
    expect(res.status).toBe(200);
    const own = pathname === "/" ? CORE_SITE_URL : `${CORE_SITE_URL}${pathname}`;
    expect(res.body).toContain(`<link rel="canonical" href="${own}"`);
    expect(res.body).toContain(`<meta property="og:url" content="${own}"`);
    expect(res.body).toMatch(/<title>[^<]*Church of the Regenerative Earth/);
    // Thanks after a gift and the Stewards' books are nobody's to find.
    const errand = ["/donate/thank-you", "/donate/reconciliation"].includes(pathname);
    expect(res.body).toContain(`<meta name="robots" content="${errand ? "noindex, follow" : "index, follow"}`);
  });

  it.each(["/fund", "/loi", "/quest", "/apply", "/community/post/12", `/blog/${POST_SLUG}`])(
    "leads %s to its own address, and says none of its words",
    async (pathname) => {
      const res = await get(`${pathname}?ref=abc`, CHURCH_HOST);
      expect(res.status).toBe(301);
      expect(res.location).toBe(`https://regencivics.earth${pathname}?ref=abc`);
      expect(res.body).not.toMatch(/cooperative|treasury|letter of intent/i);
      expect(res.body).not.toContain(POST_WORDS);
      // Kept an hour, so the church can have a page of that name one day.
      expect(res.cacheControl).toBe("public, max-age=3600");
    },
  );

  it.each(["/nothing-here", "/faith/nothing-here", "/up/nothing-here"])("answers 404 for %s, in the church's own name", async (pathname) => {
    const res = await get(pathname, CHURCH_HOST);
    expect(res.status).toBe(404);
    expect(res.body).toContain(SHELL_MARKER);
    expect(res.body).toContain(`<link rel="canonical" href="${CORE_SITE_URL}"`);
    expect(res.body).toMatch(/<title>Church of the Regenerative Earth</);
  });

  it("changes nothing on the hub's own host", async () => {
    expect((await get("/fund")).status).toBe(200);
    expect((await get("/fund")).body).toContain('<link rel="canonical" href="https://regencivics.earth/fund"');
    expect((await get("/faith")).status).toBe(404);
  });
});

describe("a blog post is a page of the hub's alone", () => {
  it("answers 200 with the post on the hub's host", async () => {
    const res = await get(`/blog/${POST_SLUG}`);
    expect(res.status).toBe(200);
    expect(res.body).toContain(POST_WORDS);
  });

  it.each([`/blog/${POST_SLUG}`, `/blog/${POST_SLUG}/`])("answers 404 for %s on United Planet's host, without the post", async (pathname) => {
    const res = await get(pathname, UP_HOST);
    expect(res.status).toBe(404);
    expect(res.body).not.toContain(POST_WORDS);
  });
});

describe("the embed widgets answer from their own handlers", () => {
  const embedSrc = fs.readFileSync(path.resolve(__dirname, "routes/embed.ts"), "utf8");
  const adminSrc = fs.readFileSync(
    path.resolve(__dirname, "../client/src/components/admin/AdminSimpleTabs.tsx"),
    "utf8",
  );
  // Every address a handler is registered for, read from the source.
  const handlers = [...embedSrc.matchAll(/\bapp\.get\(\s*"(\/embed[^"]*)"/g)].map((m) => m[1]);
  // Every embed address the site hands out for people to copy: the /embed
  // page's own snippets and the same list on the admin page.
  const handedOut = (src: string) =>
    [...src.matchAll(/\$\{BASE(?:_URL)?\}(\/embed(?:\/[A-Za-z0-9/_-]*)?)/g)].map((m) => m[1]);
  const asRegex = (pattern: string) => new RegExp(`^${pattern.replace(/:[A-Za-z]+/g, "[^/]+")}$`);

  it("finds the handlers and the handed-out addresses to check", () => {
    // Guard the guard: a regex that stops matching would make the cases below
    // pass against an empty list.
    expect(handlers).toContain("/embed");
    expect(handlers.length).toBeGreaterThanOrEqual(5);
    for (const h of handlers) expect(h === "/embed" || h.startsWith("/embed/"), h).toBe(true);
    expect(handedOut(embedSrc).length).toBeGreaterThanOrEqual(4);
    expect(handedOut(adminSrc).length).toBeGreaterThanOrEqual(4);
  });

  it("has a handler for every embed address the site hands out", () => {
    for (const address of [...handedOut(embedSrc), ...handedOut(adminSrc)]) {
      expect(handlers.some((h) => asRegex(h).test(address)), address).toBe(true);
    }
  });

  it("mounts the widgets ahead of the catch-all in the real server, as this file does", () => {
    const indexSrc = fs.readFileSync(path.resolve(__dirname, "_core/index.ts"), "utf8");
    const widgetsAt = indexSrc.indexOf("registerEmbedRoutes(app)");
    const catchAllAt = indexSrc.indexOf("serveStatic(app)");
    expect(widgetsAt).toBeGreaterThan(-1);
    expect(catchAllAt).toBeGreaterThan(widgetsAt);
  });

  it.each(handlers)("answers 200 with the widget page for %s", async (pattern) => {
    // "sample" stands in for each :param. For the campaign widget it is not a
    // number, so the handler answers before it reads any database.
    const res = await get(pattern.replace(/:[A-Za-z]+/g, "sample"));
    expect(res.status).toBe(200);
    expect(res.body).toContain("Powered by ReGen Civics");
    expect(res.body).not.toContain(SHELL_MARKER);
  });

  it("answers the /embed page with a trailing slash and with a query string", async () => {
    expect((await get("/embed/")).status).toBe(200);
    expect((await get("/embed/badge/alliance?org=Hill%20Farm")).status).toBe(200);
  });

  it.each([
    "/embed/nothing-here",
    "/embed/anything/at/all",
    "/embed/campaign",
    "/embed/badge",
    "/embed/season/extra",
  ])("answers 404 for %s, which no handler serves", async (pathname) => {
    const res = await get(pathname);
    expect(res.status).toBe(404);
    expect(res.body).toContain(SHELL_MARKER);
  });

  it.each([CHURCH_HOST, UP_HOST])("answers 404 for a made-up widget address on %s too", async (host) => {
    expect((await get("/embed/nothing-here", host)).status).toBe(404);
    expect((await get("/embed/anything/at/all", host)).status).toBe(404);
  });
});
