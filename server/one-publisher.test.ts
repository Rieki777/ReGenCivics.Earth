/**
 * ReGen Civics has one entry in a page's structured data, and every other
 * entry names it by its address (shared/entities.ts). The church's pages
 * carry the church's own entry and none of the hub's.
 *
 * Asked over real HTTP through the page handler, with the page code of
 * client/index.html as the build.
 */
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import express from "express";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { ORG_ID, ORG_REF, WEBSITE_ID } from "../shared/entities";

type Node = Record<string, unknown>;
const read = (file: string) => fs.readFileSync(path.resolve(__dirname, "..", file), "utf8").replace(/\r\n/g, "\n");
const GPTBOT = "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)";
let server: http.Server;

beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", "");
  const build = fs.mkdtempSync(path.join(os.tmpdir(), "one-publisher-"));
  fs.writeFileSync(path.join(build, "index.html"), read("client/index.html"));
  const { serveStatic } = await import("./_core/vite");
  const app = express();
  serveStatic(app, build);
  await new Promise<void>((up) => { server = app.listen(0, "127.0.0.1", () => up()); });
}, 240_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((done) => { server.close(() => done()); });
});

function page(address: string, host: string): Promise<string> {
  return new Promise((done, fail) => {
    http.get({ host: "127.0.0.1", port: (server.address() as AddressInfo).port, path: address, headers: { host, "user-agent": GPTBOT } }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (part: string) => { body += part; });
      res.on("end", () => done(body));
    }).on("error", fail);
  });
}

/** Every entry of a page's structured data, those inside another entry included. */
function entries(html: string): Node[] {
  const found: Node[] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== "object") return;
    found.push(value as Node);
    Object.values(value).forEach(walk);
  };
  for (const [, block] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) walk(JSON.parse(block));
  return found;
}
const ofType = (nodes: Node[], type: string) => nodes.filter((n) => n["@type"] === type);

it.each(["/", "/learn/crowd-pooling", "/network"])("the hub's %s describes one organisation and one website of ours, and points at them", async (address) => {
  const nodes = entries(await page(address, "regencivics.earth"));
  expect(ofType(nodes, "Organization").map((n) => n["@id"])).toEqual([ORG_ID]);
  expect(ofType(nodes, "WebSite").filter((n) => String(n.url).startsWith("https://regencivics.earth")).map((n) => n["@id"])).toEqual([WEBSITE_ID]);
  for (const key of ["publisher", "organizer", "provider"]) {
    for (const node of nodes) if (key in node) expect(node[key], `${key} of ${String(node["@type"])}`).toEqual(ORG_REF);
  }
});

it.each(["/", "/faith", "/made-up"])("the church's %s carries nothing of the hub's", async (address) => {
  const html = await page(address, "core.regencivics.earth");
  expect(html).toContain('<div id="root">');
  const nodes = entries(html);
  expect(ofType(nodes, "Organization")).toEqual([]);
  expect(ofType(nodes, "WebSite")).toEqual([]);
  expect(JSON.stringify(nodes)).not.toMatch(/regencivics\.earth\/#|ReGen Civics Alliance/);
  if (address === "/") expect(ofType(nodes, "Church")).toHaveLength(1);
});

it("the words of every page and a blog post's own page write the address, and no second entry", () => {
  const SECOND = /(?:publisher|organizer|isPartOf):\s*\{\s*"@type":\s*"(?:Organization|WebSite)",\s*name:/;
  for (const file of ["server/_core/crawler-content.ts", "server/_core/crawler-season.ts", "scripts/prerender-blog.mjs"]) expect(read(file), file).not.toMatch(SECOND);
  expect(read("scripts/prerender-blog.mjs")).toContain("publisher: { \"@id\": `${SITE}/#organization` },");
  expect(ORG_ID).toBe("https://regencivics.earth/#organization");
});
