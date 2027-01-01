/**
 * What a search result or a shared link says for /bounties. Until 2026-12-23
 * the route had no entry of its own, so both showed the homepage's description.
 *
 * The real catch-all answers a real request. The built index.html is stood in
 * for by client/index.html, so this runs without a build, unlike
 * crawler-serving.test.ts.
 */
import fs from "node:fs";
import { resolve } from "node:path";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { serveStatic } from "./_core/vite";
import { BOUNTIES_META, WHAT_A_BOUNTY_IS } from "../shared/bountyCopy";
import { SITE_DESCRIPTION } from "../shared/siteCopy";

const root = resolve(__dirname, "..");
const builtIndex = resolve(root, "dist", "public", "index.html");
let server: Server;
let base = "";

beforeAll(async () => {
  const shell = fs.readFileSync(resolve(root, "client", "index.html"), "utf-8");
  const readFileSync = fs.readFileSync;
  vi.spyOn(fs, "readFileSync").mockImplementation(((file: fs.PathOrFileDescriptor, ...rest: unknown[]) =>
    String(file) === builtIndex ? shell : (readFileSync as unknown as (...a: unknown[]) => unknown)(file, ...rest)) as unknown as typeof fs.readFileSync);
  vi.stubEnv("NODE_ENV", "development"); // serveStatic looks in dist/public only in development
  vi.stubEnv("DATABASE_URL", ""); // no database, so bounty 12 counts as one that may be there
  const app = express();
  serveStatic(app);
  await new Promise<void>((done) => { server = app.listen(0, "127.0.0.1", () => done()); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await new Promise<void>((done) => server.close(() => done()));
});

describe("/bounties in search results and link previews", () => {
  it.each([
    ["/bounties", BOUNTIES_META],
    ["/bounties/12", { title: "A bounty: ReGen Civics", description: WHAT_A_BOUNTY_IS }],
  ])("%s has its own title and description", async (path, head) => {
    const html = await (await fetch(`${base}${path}`)).text();
    const description = html.match(/<meta name="description" content="([^"]*)"/)?.[1]?.replace(/&#0?39;|&#x27;/g, "'");
    expect(html).toContain(`<title>${head.title}</title>`);
    expect(description).toBe(head.description);
    expect(description).not.toBe(SITE_DESCRIPTION);
  });

  it("fits in a search result", () => {
    expect(BOUNTIES_META.description.length).toBeLessThanOrEqual(160);
  });
});
