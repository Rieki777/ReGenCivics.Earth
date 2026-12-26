/**
 * /village-os/host as the server serves it, through the real catch-all.
 *
 * The page is a request form the app keeps out of search: its SEO component
 * writes "noindex, nofollow" once the page has loaded
 * (client/src/pages/VillageOsHost.tsx, held by its own test). So the HTML it is
 * served with says the same: one title, one description, the same robots tag,
 * no structured data of its own and a few lines of words. /village-os, the
 * page that describes the software, stays in search and keeps its one
 * software node.
 *
 * The built index.html is stood in for by client/index.html, so this runs
 * without a build, the way server/bounties-meta.test.ts does. Each state of
 * the code link switch gets its own server, and every page is read from it
 * before the next one starts: the switch is read from the environment when a
 * page is first asked for.
 */
import fs from "node:fs";
import { resolve } from "node:path";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  VILLAGE_OS_HEAD,
  VILLAGE_OS_HELD_BACK,
  VILLAGE_OS_HOST_PATH,
  VILLAGE_OS_OFFER,
  VILLAGE_OS_PATH,
  VILLAGE_OS_REPO_URL,
} from "../shared/villageOsOffer";
import { SITE_ORIGIN } from "../shared/siteContext";
import { unknownFacts } from "./lib/liveFacts";
import { renderHubLlms } from "./lib/llmsHub";

const root = resolve(__dirname, "..");
const builtIndex = resolve(root, "dist", "public", "index.html");
const shell = fs.readFileSync(resolve(root, "client", "index.html"), "utf-8");

/** A page that stays in search and has nothing to do with Village OS. */
const CONTROL_PATH = "/glossary";
const PATHS = [VILLAGE_OS_HOST_PATH, VILLAGE_OS_PATH, CONTROL_PATH];

type Served = { status: number; html: string };
type SwitchState = "off" | "on";
const served: Record<SwitchState, Record<string, Served>> = { off: {}, on: {} };

beforeAll(async () => {
  const readFileSync = fs.readFileSync;
  vi.spyOn(fs, "readFileSync").mockImplementation(((file: fs.PathOrFileDescriptor, ...rest: unknown[]) =>
    String(file) === builtIndex ? shell : (readFileSync as unknown as (...a: unknown[]) => unknown)(file, ...rest)) as unknown as typeof fs.readFileSync);
  vi.stubEnv("NODE_ENV", "development"); // serveStatic looks in dist/public only in development
  vi.stubEnv("VILLAGE_OS_MEMBERSHIP_URL", "");

  for (const state of ["off", "on"] as const) {
    vi.stubEnv("VILLAGE_OS_SHOW_REPO", state === "on" ? "1" : "");
    vi.resetModules();
    const { serveStatic } = await import("./_core/vite");
    const app = express();
    serveStatic(app);
    const server = await new Promise<Server>((done) => {
      const listening = app.listen(0, "127.0.0.1", () => done(listening));
    });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    for (const path of PATHS) {
      const res = await fetch(`${base}${path}`);
      served[state][path] = { status: res.status, html: await res.text() };
    }
    await new Promise<void>((done) => server.close(() => done()));
  }
}, 240_000);

afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

const count = (html: string, needle: string) => html.split(needle).length - 1;

/** The content of one named meta tag, or null. */
function meta(html: string, attribute: "name" | "property", key: string): string | null {
  const m = new RegExp(`<meta ${attribute}="${key}" content="([^"]*)"`).exec(html);
  return m ? m[1] : null;
}

/** The words the server put in front of the app, as an HTML-fetching crawler reads them. */
function words(html: string): string {
  return html.match(/<div id="__crawler_content__"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "";
}

/** The page's head, up to where the shell's own scripts and styles begin to differ per page. */
const head = (html: string) => html.slice(0, html.indexOf("</head>"));

const SHELL_ROBOTS = meta(shell, "name", "robots");
const SHELL_LD_SCRIPTS = count(shell, '<script type="application/ld+json"');
const STATES: SwitchState[] = ["off", "on"];
const o = VILLAGE_OS_OFFER;

describe("the shell this test reads", () => {
  it("says index three times, which is what a page kept out of search has to answer", () => {
    expect(SHELL_ROBOTS).toMatch(/^index, follow/);
    expect(meta(shell, "name", "googlebot")).toBe("index, follow");
    expect(meta(shell, "name", "bingbot")).toBe("index, follow");
    for (const name of ["robots", "googlebot", "bingbot"]) expect(count(shell, `<meta name="${name}"`), name).toBe(1);
    expect(shell).not.toContain("SoftwareApplication");
  });
});

describe.each(STATES)("/village-os/host as served, with the code link %s", (state) => {
  const page = () => served[state][VILLAGE_OS_HOST_PATH];

  it("answers as a real page", () => {
    expect(page().status).toBe(200);
  });

  it("has one title and one description: the ones the page itself sets", () => {
    const html = page().html;
    expect(count(html, "<title>")).toBe(1);
    expect(html).toContain(`<title>${VILLAGE_OS_HEAD.hostTitle}</title>`);
    expect(meta(html, "property", "og:title")).toBe(VILLAGE_OS_HEAD.hostTitle);
    expect(meta(html, "name", "twitter:title")).toBe(VILLAGE_OS_HEAD.hostTitle);
    expect(count(html, '<meta name="description"')).toBe(1);
    expect(meta(html, "name", "description")).toBe(VILLAGE_OS_HEAD.hostDescription);
    expect(meta(html, "property", "og:description")).toBe(VILLAGE_OS_HEAD.hostDescription);
    expect(meta(html, "name", "twitter:description")).toBe(VILLAGE_OS_HEAD.hostDescription);
    expect(html).toContain('<link rel="canonical" href="https://regencivics.earth/village-os/host"');
    expect(count(html, 'rel="canonical"')).toBe(1);
  });

  it("asks search engines to leave it out, in every robots tag", () => {
    const html = page().html;
    for (const name of ["robots", "googlebot", "bingbot"]) {
      expect(count(html, `<meta name="${name}"`), name).toBe(1);
      expect(meta(html, "name", name), name).toBe(VILLAGE_OS_HEAD.hostRobots);
    }
    expect(VILLAGE_OS_HEAD.hostRobots).toBe("noindex, nofollow");
    // No tag in the head still says the opposite.
    expect(head(html)).not.toMatch(/content="index, follow/);
  });

  it("carries no software node and no structured data of its own", () => {
    const html = page().html;
    expect(html).not.toContain("SoftwareApplication");
    expect(html).not.toContain("codeRepository");
    expect(count(html, '<script type="application/ld+json"')).toBe(SHELL_LD_SCRIPTS);
  });

  it("carries a few lines on who hosting is for and how to ask", () => {
    const text = words(page().html);
    expect(text).toContain(`<h1>${o.hostedButton}</h1>`);
    expect(text).toContain(`<strong>${o.hosted.tag}.</strong>`);
    expect(text).toContain(`<h2>${o.notEligible.title}</h2>`);
    expect(text).toContain(`<strong>${o.howHostingWorks[0].title}.</strong> ${o.howHostingWorks[0].body}`);
    const lines = text.match(/<(?:h1|h2|p|li)>/g) ?? [];
    expect(lines.length).toBeGreaterThanOrEqual(11);
    expect(lines.length).toBeLessThanOrEqual(15);
    // The same words are there for a reader that shows only noscript.
    expect(page().html).toContain("<noscript>");
  });

  it("serves none of the held-back sentences", () => {
    const html = page().html;
    for (const line of Object.values(VILLAGE_OS_HELD_BACK).flat()) {
      expect(head(html), line).not.toContain(line);
      expect(words(html), line).not.toContain(line);
    }
  });

  it("follows the code link switch", () => {
    const text = words(page().html);
    expect(text).not.toMatch(/github\.com|githubusercontent\.com/);
    if (state === "on") {
      expect(text).toMatch(/run Village OS yourself today/);
      expect(text).toContain(`<a href="/village-os">${o.self.title}</a>`);
    } else {
      expect(text).not.toMatch(/yourself today/i);
      expect(text).not.toContain(`>${o.self.title}</a>`);
    }
  });
});

describe.each(STATES)("/village-os as served, with the code link %s", (state) => {
  const page = () => served[state][VILLAGE_OS_PATH];

  it("stays in search: the shell's own robots tags stand", () => {
    const html = page().html;
    expect(page().status).toBe(200);
    expect(meta(html, "name", "robots")).toBe(SHELL_ROBOTS);
    expect(meta(html, "name", "googlebot")).toBe("index, follow");
    expect(meta(html, "name", "bingbot")).toBe("index, follow");
    expect(head(html)).not.toContain("noindex");
  });

  it("has its own title, and one software node", () => {
    const html = page().html;
    expect(count(html, "<title>")).toBe(1);
    expect(html).toContain(`<title>${VILLAGE_OS_HEAD.title}</title>`);
    expect(html).not.toContain(`<title>${VILLAGE_OS_HEAD.hostTitle}</title>`);
    expect(count(html, '<script type="application/ld+json"')).toBe(SHELL_LD_SCRIPTS + 1);
    expect(count(html, '"@type":"SoftwareApplication"')).toBe(1);
    expect(count(html, '"codeRepository"')).toBe(state === "on" ? 1 : 0);
    if (state === "on") expect(html).toContain(`"codeRepository":"${VILLAGE_OS_REPO_URL}"`);
  });
});

describe.each(STATES)("a page with no robots value of its own, with the code link %s", (state) => {
  it("keeps the shell's robots tags", () => {
    const { status, html } = served[state][CONTROL_PATH];
    expect(status).toBe(200);
    expect(meta(html, "name", "robots")).toBe(SHELL_ROBOTS);
    expect(meta(html, "name", "googlebot")).toBe("index, follow");
    expect(head(html)).not.toContain("noindex");
  });
});

describe("/village-os/host is in no list handed to crawlers", () => {
  const read = (path: string) => fs.readFileSync(resolve(root, path), "utf-8");

  it("finds the sitemap's own list of pages, so the check below can fail", () => {
    const source = read("server/_core/index.ts");
    expect(source).toContain("app.get('/sitemap.xml'");
    expect(source).toMatch(/\{ loc: '\/campaigns',/);
  });

  it.each([
    "server/_core/index.ts",
    "client/public/sitemap.xml",
  ])("%s does not name it", (path) => {
    expect(read(path)).not.toContain(VILLAGE_OS_HOST_PATH);
  });

  it("the llms.txt the server writes does not name it, with the code link on or off", () => {
    // The file lists /village-os, so the check is on the form's whole address.
    // server/llmsHub.test.ts holds the same in every state of the file.
    const form = `${SITE_ORIGIN}${VILLAGE_OS_HOST_PATH}`;
    const now = new Date("2026-12-23T12:00:00Z");
    const codeLinkOn = {
      ...unknownFacts(),
      villageOs: { repoUrl: VILLAGE_OS_REPO_URL, setupPromptUrl: null, guideUrl: null, starterKitUrl: null },
    };
    for (const facts of [unknownFacts(), codeLinkOn]) {
      const text = renderHubLlms(facts, now);
      expect(text).toContain(`${SITE_ORIGIN}${VILLAGE_OS_PATH})`);
      expect(text).not.toContain(form);
    }
    expect(renderHubLlms(codeLinkOn, now)).toContain(VILLAGE_OS_REPO_URL);
  });
});
