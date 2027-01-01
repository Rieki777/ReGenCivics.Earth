/**
 * /map as the server answers a program that reads the page without running
 * it, over real HTTP: the head the route table gives the page, and the words
 * of server/_core/crawler-map.ts in front of the app.
 *
 * server/crawler-map.test.ts holds what the words say in each state. This
 * file holds that a request for the page receives them. The database is
 * stubbed for the one read the words make. A small index.html stands in for
 * the build, the way server/words-in-time.test.ts does, beside a folder named
 * map, which the real build holds (client/public/map).
 */
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PAGE_DESCRIPTIONS } from "../shared/machinePages";
import { emailText } from "./test-fixtures/emailText";

/** Three stored applications, newest first: two accepted, and one in review between them. */
const rows = vi.hoisted(() => ({
  applications: [
    { id: 31, status: "approved", projectName: "Hill Farm", location: "Puna", country: "USA", websiteUrl: "https://private.example/land" },
    { id: 44, status: "under_review", projectName: "Waiting Meadow", location: "Braga", country: "Portugal" },
    { id: 52, status: "active", projectName: "Oak Hollow", location: "Lugo, Spain", country: "Spain" },
  ] as unknown[],
}));

vi.mock("./db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./db")>()),
  getAllApplications: async () => rows.applications,
}));

const SITE = "https://regencivics.earth";
const served: Record<string, { status: number; html: string }> = {};
let server: Server;

beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", "");
  const build = fs.mkdtempSync(path.join(os.tmpdir(), "map-words-"));
  fs.writeFileSync(
    path.join(build, "index.html"),
    '<!doctype html><html lang="en"><head><title>ReGen Civics</title><meta name="description" content="d" /><link rel="canonical" href="c" /></head><body><div id="root"></div></body></html>',
  );
  // The static handler meets this folder at /map and at /map/ before the page's own handler does.
  fs.mkdirSync(path.join(build, "map"));
  const { serveStatic } = await import("./_core/vite");
  // The words' file is loaded here, so the first request carries no first load of it.
  await import("./_core/crawler-map");
  const app = express();
  serveStatic(app, build);
  await new Promise<void>((up) => {
    server = app.listen(0, "127.0.0.1", () => up());
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  // Asked as a program asks, so the server waits for the words, as it does for a search engine or an assistant.
  // Each answer is kept as the server sent it, so a redirect would show as its own status.
  for (const pagePath of ["/map", "/map/"]) {
    const res = await fetch(`${base}${pagePath}`, {
      redirect: "manual",
      headers: { "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)" },
    });
    served[pagePath] = { status: res.status, html: await res.text() };
  }
}, 240_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((done) => server.close(() => done()));
});

/** The words the server put in front of the app, as an HTML-fetching crawler reads them. */
function words(html: string): string {
  return html.match(/<div id="__crawler_content__"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "";
}

const WORDS = [
  "Regenerative Land Map",
  "Explore a living map of regenerative land projects and organizations across the globe.",
  "Land projects",
  `Hill Farm [${SITE}/project/31-hill-farm], Puna, USA`,
  `Oak Hollow [${SITE}/project/52-oak-hollow], Lugo, Spain`,
  `Land projects, as JSON [${SITE}/api/federation/projects.json]. Land projects [${SITE}/land].`,
].join("\n");

it("serves /map with the accepted projects in words, in front of the app", () => {
  const { status, html } = served["/map"];
  expect(status).toBe(200);
  expect(emailText(words(html))).toBe(WORDS);
  expect(html.indexOf('id="__crawler_content__"')).toBeGreaterThan(-1);
  expect(html.indexOf('id="__crawler_content__"')).toBeLessThan(html.indexOf('<div id="root">'));
  // A reader that shows the page without running it reads the same words.
  expect(emailText(html.match(/<noscript>([\s\S]*?)<\/noscript>/)?.[1] ?? "")).toBe(WORDS);
  // The application in review, and the website the public list gives, are on no line of the page.
  expect(html).not.toMatch(/Waiting Meadow|Braga|project\/44|private\.example/);
});

it("keeps the head the route table gives the page", () => {
  const { html } = served["/map"];
  expect(html).toContain("<title>Regenerative Land Map: ReGen Civics</title>");
  expect(html).toContain(`<meta name="description" content="${PAGE_DESCRIPTIONS["/map"]}" />`);
  expect(html).toContain(`<link rel="canonical" href="${SITE}/map" />`);
  // The words bring no structured data of their own.
  expect(html).not.toContain("application/ld+json");
});

it("serves the same page at the address with a closing slash", () => {
  expect(served["/map/"].status).toBe(200);
  expect(emailText(words(served["/map/"].html))).toBe(WORDS);
  expect(served["/map/"].html).toContain(`<link rel="canonical" href="${SITE}/map" />`);
});
