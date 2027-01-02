/**
 * A page's words in the page itself (ADR-106, server/_core/page-words.ts), on
 * the Learn pages, read over HTTP through the page handler (serveStatic in server/_core/vite.ts).
 *
 * The shell is the site's own client/index.html, so this needs no build. What
 * a browser draws from it is checked by scripts/check-page-words.mjs, and that
 * the words are the page's own by client/src/pages/Learn.words.test.tsx.
 * Blog posts, forum posts and /village-os are in server/open-words.test.ts.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import { get as httpGet, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
// @ts-expect-error jsdom carries no types here
import { JSDOM, VirtualConsole } from "jsdom";

// The real words, behind a spy: some cases below serve words of their own.
vi.mock("./_core/crawler-content", async (importOriginal) => {
  const real = await importOriginal<typeof import("./_core/crawler-content")>();
  return { ...real, resolveCrawlerContent: vi.fn(real.resolveCrawlerContent) };
});
import { resolveCrawlerContent, wrapForInjection, type CrawlerContent } from "./_core/crawler-content";
import { escapeHtml, pageWords, wordsNotHere } from "./_core/page-words";
import { serveStatic } from "./_core/vite";
import { COOKIE_NAME } from "@shared/const";
import { LEARN_ARTICLES } from "@shared/learnContent";
// @ts-expect-error plain .mjs module, typed loosely on purpose
import { checkPage, measurePage } from "../scripts/llm-audit/lib.mjs";

const ROOT = path.resolve(__dirname, "..");
const SITE = "https://regencivics.earth";
const NONCE = "nonce-of-this-request";
const HUB = "regencivics.earth";
const LEARN = ["/learn", ...LEARN_ARTICLES.map((a) => `/learn/${a.slug}`)];
const GPTBOT = { "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)" };
const CHROME = {
  "sec-fetch-mode": "navigate",
  "sec-fetch-dest": "document",
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36",
};
const POST = `<!doctype html><html><head><title>A post</title></head><body><noscript><h1>A post</h1></noscript><div id="__prerendered_blog_post__" aria-hidden="true"><h1>A post</h1></div><div id="root"></div><script nonce="{{NONCE}}">1</script></body></html>`;

let server: Server;
let port = 0;
let buildDir = "";

beforeAll(async () => {
  // No database stands behind this file, also where the run has one.
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("PAGE_WORDS", "");
  buildDir = fs.mkdtempSync(path.join(os.tmpdir(), "page-words-"));
  fs.copyFileSync(path.join(ROOT, "client/index.html"), path.join(buildDir, "index.html"));
  fs.mkdirSync(path.join(buildDir, "blog/a-post"), { recursive: true });
  fs.writeFileSync(path.join(buildDir, "blog/a-post/index.html"), POST);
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
});

afterEach(() => {
  vi.stubEnv("PAGE_WORDS", "");
  vi.mocked(resolveCrawlerContent).mockClear();
});

afterAll(async () => {
  vi.unstubAllEnvs();
  if (server) await new Promise<void>((done) => server.close(() => done()));
  if (buildDir) fs.rmSync(buildDir, { recursive: true, force: true });
});

/** One GET, with the Host the site is asked on. */
function get(pathname: string, { host = HUB, ...headers }: Record<string, string> = GPTBOT): Promise<{ status: number; body: string }> {
  return new Promise((done, fail) => {
    httpGet({ host: "127.0.0.1", port, path: pathname, agent: false, headers: { host, ...headers } }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => {
        body += chunk;
      });
      res.on("end", () => done({ status: res.statusCode ?? 0, body }));
    }).on("error", fail);
  });
}

/** The same request with the switch off. */
async function getOff(pathname: string, headers?: Record<string, string>) {
  vi.stubEnv("PAGE_WORDS", "off");
  const answer = await get(pathname, headers);
  vi.stubEnv("PAGE_WORDS", "");
  return answer;
}

const count = (text: string, part: string) => text.split(part).length - 1;
const INNER = /<div id="__crawler_content__"[^>]*>([\s\S]*?)<\/div>/;
/** From the block's first byte to the app's root. */
const blockOf = (html: string) => html.slice(html.indexOf("<style>#__crawler_content__"), html.indexOf('<div id="root">'));
const inTheOpen = (html: string) => html.includes("words-wait");

describe("the block", () => {
  const block = pageWords("<article><h1>One sentence of the page.</h1></article>");

  it("holds the words once, with nothing on them that hides them", () => {
    expect(count(block, "One sentence of the page.")).toBe(1);
    expect(block).toContain('<div id="__crawler_content__"><article>');
    expect(block).not.toMatch(/aria-hidden|hidden=|style="/);
    // The one noscript holds a style and none of the words.
    expect(block.match(/<noscript[\s\S]*?<\/noscript>/g)).toEqual(['<noscript id="__words_noscript__"><style>#root{display:none}</style></noscript>']);
  });

  it("has one rule that folds the words, and the rule needs the class the script sets", () => {
    const css = block.match(/^<style>([\s\S]*?)<\/style>/)![1]!;
    expect(css.match(/[^{}]*\{[^{}]*(?:display:none|visibility|opacity|clip|-\d{4})[^{}]*\}/g)).toEqual(["html.words-wait #__crawler_content__{display:none}"]);
    expect(count(block, "words-wait")).toBe(2);
    expect(block).toContain('<script nonce="{{NONCE}}">document.documentElement.classList.add("words-wait")</script>');
  });

  it("prints dark words on a white of their own, whatever the page behind them is", () => {
    expect(block).toMatch(/@media print\{#__crawler_content__,#__crawler_content__ a\{color:#1a2e1a;background:#fff\}\}/);
  });

  it("puts the rules and the script ahead of the words, so they are folded before they are drawn", () => {
    const words = block.indexOf('<div id="__crawler_content__">');
    expect(block.indexOf("</style>")).toBeLessThan(words);
    expect(block.indexOf("classList.add")).toBeGreaterThan(0);
    expect(block.indexOf("classList.add")).toBeLessThan(words);
  });
});

describe("the seven Learn addresses", () => {
  it.each(LEARN)("%s has its words in the page itself, as the daily audit counts them", async (address) => {
    const { limits } = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts/llm-audit/facts.json"), "utf8"));
    const asked = (html: string) => {
      const measure = measurePage(html, SITE + address);
      return { own: measure.chars.own, found: checkPage({ url: SITE + address, isHome: false, noIndex: false, mayBePrivate: false, measure }, null, limits) };
    };
    const now = await get(address);
    expect(now.status).toBe(200);
    expect(asked(now.body).found).toEqual([]);
    expect(asked(now.body).own).toBeGreaterThan(2_000);
    // The wrapping fails the same check, so the check can fail.
    const off = asked((await getOff(address)).body);
    expect(off.own).toBe(0);
    expect(off.found.map((f: { check: string }) => f.check)).toEqual(["hidden-words"]);
  });

  it("are the same block for GPTBot and for Chrome, once, in front of the app's root", async () => {
    for (const address of LEARN) {
      const [bot, chrome] = [(await get(address, GPTBOT)).body, (await get(address, CHROME)).body];
      expect(blockOf(bot).length, address).toBeGreaterThan(2_000);
      expect(blockOf(chrome), address).toBe(blockOf(bot));
      for (const html of [bot, chrome]) {
        expect(count(html, 'id="__crawler_content__"'), address).toBe(1);
        expect(count(html, "<h1>"), address).toBe(1);
        expect(html, address).toContain(`</article>\n  </div><div id="root">`);
      }
    }
  });

  it("carry this request's nonce on the line that folds them", async () => {
    const { body } = await get("/learn", CHROME);
    expect(body).toContain(`<script nonce="${NONCE}">document.documentElement.classList.add("words-wait")</script>`);
    expect(body).not.toContain("{{NONCE}}");
  });
});

describe("what a browser makes of the served page", () => {
  it("the app takes the block away as it starts, ahead of its first drawing", () => {
    const main = fs.readFileSync(path.join(ROOT, "client/src/main.tsx"), "utf8");
    const taken = main.match(/for \(const id of \[([^\]]*)\]\) \{\s*document\.getElementById\(id\)\?\.remove\(\);/);
    // Everything on the block that carries an id, in both forms of it: the words, and the noscript that hides the app's root.
    const ids = [pageWords(""), wordsNotHere("/community/post/1", { waited: false }), wordsNotHere("/community/post/1", { waited: true })].map((html) => Array.from(html.matchAll(/ id="([^"]+)"/g), (m) => m[1]!));
    expect(ids).toEqual([["__words_noscript__", "__crawler_content__"], ["__words_noscript__"], ["__words_noscript__"]]);
    for (const id of ids[0]!) expect(taken?.[1]).toContain(`"${id}"`);
    expect(taken!.index).toBeLessThan(main.indexOf("whenStyled(() =>"));
  });

  const drawn = (html: string, options: Record<string, unknown>) => {
    // A console of its own: jsdom lacks matchMedia, which another inline script asks for.
    const { window } = new JSDOM(html, { virtualConsole: new VirtualConsole(), ...options });
    const shown = (id: string) => window.getComputedStyle(window.document.getElementById(id)!).display !== "none";
    return { words: shown("__crawler_content__"), root: shown("root") };
  };

  it("without JavaScript the words show and the app's loading screen leaves", async () => {
    expect(drawn((await get(LEARN[1]!, CHROME)).body, {})).toEqual({ words: true, root: false });
  });

  it("a page kept whole and opened with no signal keeps its words folded, though the app never arrives", async () => {
    // The service worker keeps no page of ours: no HTML in its list, no page to
    // fall back to, and no rule that picks requests for a page (vite.config.ts).
    // A page a browser has kept another way carries its own folding line. Here
    // it opens with its inline scripts running and nothing of the app, its
    // stylesheet or its fonts loading.
    const worker = fs.readFileSync(path.join(ROOT, "vite.config.ts"), "utf8");
    expect(worker).toMatch(/^\s*navigateFallback: null,$/m);
    expect(worker).toMatch(/^\s*globPatterns: \["assets\/\*\*\/\*\.\{js,css\}"\],$/m);
    expect(worker).not.toMatch(/\.mode\b|\.destination\b/);
    for (const address of LEARN) {
      expect(drawn((await get(address, CHROME)).body, { runScripts: "dangerously" }), address).toEqual({ words: false, root: true });
    }
  });
});

describe("everything else is served as it was", () => {
  const SESSION = { ...CHROME, cookie: `${COOKIE_NAME}=someone` };
  const CHURCH = { ...GPTBOT, host: "core.regencivics.earth" };
  const PLANET = { ...GPTBOT, host: "up.regencivics.earth" };

  it.each([
    ["a blog post", "/blog/a-post", GPTBOT],
    ["the home page", "/", GPTBOT],
    ["the cooperative's page", "/fund", GPTBOT],
    ["the Season page", "/season2", GPTBOT],
    ["a page for hosts", "/village-os/host", GPTBOT],
    ["a week's board, which fills the screen itself", "/season2/week/4", GPTBOT],
    ["a page that does not exist", "/zz-not-a-page", GPTBOT],
    ["an article nobody wrote", "/learn/zz-not-here", GPTBOT],
    ["the church's home", "/", CHURCH],
    ["a page of the church's", "/elders", CHURCH],
    ["a Learn address on the church's host", "/learn", CHURCH],
    ["United Planet's home", "/", PLANET],
    ["United Planet's Quests", "/quests", PLANET],
    ["a Learn address on United Planet's host", "/learn", PLANET],
    ["the Learn index for somebody signed in", "/learn", SESSION],
    ["an article for somebody signed in", LEARN[1]!, { ...GPTBOT, cookie: SESSION.cookie }],
  ])("%s: the same bytes with the switch on and off", async (_name, address, headers) => {
    const on = await get(address, { ...headers, "sec-fetch-mode": "cors" });
    const off = await getOff(address, { ...headers, "sec-fetch-mode": "cors" });
    expect(on).toEqual(off);
    expect(inTheOpen(on.body)).toBe(false);
  });

  it("the blog post is the file the build wrote, with its nonce", async () => {
    expect((await get("/blog/a-post")).body).toBe(POST.replaceAll("{{NONCE}}", NONCE));
  });

  it("pages with words that are not in the open carry both copies, byte for byte", async () => {
    for (const [address, headers] of [["/", GPTBOT], ["/glossary", GPTBOT], ["/season2", GPTBOT], ["/", CHURCH], ["/", PLANET]] as const) {
      const { body } = await get(address, headers);
      const inner = body.match(INNER)![1]!;
      expect(inner.length, address).toBeGreaterThan(200);
      expect(body, address).toContain(
        `\n    <noscript>${inner}</noscript>\n    <div id="__crawler_content__" style="position:absolute;left:-99999px;top:auto;width:1px;height:1px;overflow:hidden;" aria-hidden="true">${inner}</div>\n  <div id="root">`,
      );
    }
  });

  it("with PAGE_WORDS=off a Learn page carries the same words in both copies", async () => {
    const [on, off] = [(await get(LEARN[1]!)).body, (await getOff(LEARN[1]!)).body];
    expect(inTheOpen(on)).toBe(true);
    expect(inTheOpen(off)).toBe(false);
    expect(off).toContain(wrapForInjection(on.match(INNER)![1]!));
  });

  it("words given by a page that fills the screen, or on a page that is a 404, stay in the wrapping", async () => {
    const own: CrawlerContent = { bodyHtml: wrapForInjection("<p>A page's own words.</p>"), words: "<p>A page's own words.</p>" };
    for (const [address, open] of [["/glossary", true], ["/season2/week/4", false], ["/zz-not-a-page", false]] as const) {
      vi.mocked(resolveCrawlerContent).mockResolvedValueOnce(own);
      const { body } = await get(address);
      expect(body, address).toContain("A page's own words.");
      expect(inTheOpen(body), address).toBe(open);
    }
  });
});

describe("text that looks like a placeholder or like markup stays text", () => {
  // Everything a template, a replacement or a parser could take for its own.
  const SAID = `{{NONCE}} {{{NONCE}}} {{ name }} $' $& $\` </div></script><script>alert(1)</script> </title> "quoted" & done`;
  const content = (): CrawlerContent => {
    const words = `<article><h1>A page</h1><p title="${escapeHtml(SAID)}">${escapeHtml(SAID)}</p></article>`;
    return { title: SAID, description: SAID, words, bodyHtml: wrapForInjection(words), jsonld: { "@type": "Thing", name: SAID, nested: { a: { b: SAID } } } };
  };

  it.each([["in the open", get], ["in the wrapping", getOff]] as const)("%s", async (_name, ask) => {
    vi.mocked(resolveCrawlerContent).mockResolvedValueOnce(content());
    const { body } = await ask("/glossary");
    const document: Document = new JSDOM(body).window.document;
    const p = document.querySelector("#__crawler_content__ p")!;
    expect(p.textContent).toBe(SAID);
    expect(p.getAttribute("title")).toBe(SAID);
    expect(document.title).toBe(SAID);
    for (const tag of ['meta[name="description"]', 'meta[property="og:title"]', 'meta[name="twitter:description"]']) {
      expect(document.querySelector(tag)!.getAttribute("content"), tag).toBe(SAID);
    }
    const thing = Array.from(document.querySelectorAll('script[type="application/ld+json"]'), (s) => JSON.parse(s.textContent!)).find((ld) => ld["@type"] === "Thing");
    expect(thing).toEqual({ "@type": "Thing", name: SAID, nested: { a: { b: SAID } } });
    // One app root, after the words, and the nonce is on scripts and styles alone.
    expect(document.querySelectorAll("#root")).toHaveLength(1);
    expect(document.querySelector("#__crawler_content__")!.nextElementSibling!.id).toBe("root");
    const elsewhere = body.replaceAll(`nonce="${NONCE}"`, "").replace(`window.__NONCE__="${NONCE}"`, "");
    expect(elsewhere).not.toContain(NONCE);
  });
});
