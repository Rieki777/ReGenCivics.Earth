/**
 * Who waits for a page's words, over real HTTP. The words are for programs
 * that read a page without running it; a person's browser gets the page at
 * once and draws it itself (server/_core/vite.ts, waitsForWords).
 */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import express from "express";
import { get as httpGet, type Server } from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const words = vi.hoisted(() => ({ after: 0, never: false }));
vi.mock("./_core/crawler-content", async (real) => ({
  ...(await real<typeof import("./_core/crawler-content")>()),
  resolveCrawlerContent: () => new Promise((done) => {
    if (!words.never) setTimeout(() => done({ title: "Hill Farm | ReGen Civics", bodyHtml: "<p>The words of Hill Farm</p>", jsonld: "" }), words.after);
  }),
}));
import { serveStatic } from "./_core/vite";

let server: Server;
let port = 0;
beforeAll(async () => {
  // No database stands behind this file, also where the run has one: getDb reads the address when it is asked.
  vi.stubEnv("DATABASE_URL", "");
  const build = fs.mkdtempSync(path.join(os.tmpdir(), "words-in-time-"));
  fs.writeFileSync(path.join(build, "index.html"), '<!doctype html><html lang="en"><head><title>ReGen Civics</title><meta name="description" content="d" /></head><body><div id="root"></div></body></html>');
  const app = express();
  serveStatic(app, build);
  await new Promise<void>((up) => { server = app.listen(0, "127.0.0.1", () => up()); });
  port = (server.address() as { port: number }).port;
});
afterAll(() => { vi.unstubAllEnvs(); server.close(); });
beforeEach(() => { words.never = false; });

const BROWSER = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const PERSON = { "user-agent": BROWSER, "sec-fetch-mode": "navigate", accept: "text/html" };

/** The page as somebody gets it, and how long it took. */
function ask(headers: Record<string, string>): Promise<{ html: string; ms: number }> {
  const from = performance.now();
  return new Promise((done, failed) => {
    httpGet({ host: "127.0.0.1", port, path: "/project/31-hill-farm", headers }, (res) => {
      let html = "";
      res.on("data", (part) => { html += part; });
      res.on("end", () => done({ html, ms: performance.now() - from }));
    }).on("error", failed);
  });
}

it("a person has the page while the words are still being put together", async () => {
  words.after = 1_500;
  const { html, ms } = await ask(PERSON);
  expect(html).toContain('<div id="root">');
  expect(html).not.toContain("The words of Hill Farm");
  expect(ms).toBeLessThan(900);
});

it("and gets them when they are at hand", async () => {
  words.after = 0;
  expect((await ask(PERSON)).html).toContain("The words of Hill Farm");
});

it.each([
  ["a search engine", { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "sec-fetch-mode": "navigate" }],
  ["an assistant", { "user-agent": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)" }],
  ["a link preview that doesn't say who it is", { "user-agent": BROWSER, accept: "text/html" }],
])("%s waits for them", async (_who, headers) => {
  words.after = 700;
  const { html } = await ask(headers);
  expect(html).toContain("The words of Hill Farm");
  expect(html).toContain("<title>Hill Farm | ReGen Civics</title>");
});

it("nobody waits for a database that has gone", async () => {
  words.never = true;
  const { html, ms } = await ask({ "user-agent": "GPTBot/1.2" });
  expect(html).toContain('<div id="root">');
  expect(ms).toBeLessThan(5_500);
}, 10_000);
