/**
 * The church's own robots.txt and sitemap.xml (server/lib/coreMachineFiles.ts).
 * Pure: no database, no network. Which host gets them is in
 * server/machineFileRoutes.test.ts.
 */
import { describe, expect, it } from "vitest";
import { CORE_SITE_URL } from "@shared/villageOsOffer";
import { CORE_ROUTES, getCorePageContent, isCorePage } from "./_core/core-crawler";
import { CORE_ROBOTS, CORE_SITEMAP, corePublicPaths } from "./lib/coreMachineFiles";
import { isAllowed, parseRobotsTxt } from "./test-fixtures/robotsTxt";

/** Pages with nothing for a crawler: one person's thanks, and the Stewards' ledger. */
const LEFT_OUT = ["/donate/thank-you", "/donate/reconciliation"];

const listed = [...CORE_SITEMAP.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]!);

describe("the church's sitemap.xml", () => {
  it("lists every page of the church's app but the two with nothing for a crawler, each once", () => {
    const open = CORE_ROUTES.filter((at) => !LEFT_OUT.includes(at));
    expect(open).toHaveLength(CORE_ROUTES.length - LEFT_OUT.length);
    expect([...corePublicPaths()].sort()).toEqual([...open].sort());
    expect([...listed].sort()).toEqual(open.map((at) => (at === "/" ? CORE_SITE_URL : `${CORE_SITE_URL}${at}`)).sort());
    expect(new Set(listed).size).toBe(listed.length);
  });

  it("gives only addresses on the church's host, each a page with words of its own", () => {
    for (const address of listed) {
      const url = new URL(address);
      expect(url.origin, address).toBe(CORE_SITE_URL);
      expect(isCorePage(url.pathname), address).toBe(true);
      expect(getCorePageContent(url.pathname), address).not.toBeNull();
    }
    for (const at of LEFT_OUT) expect(CORE_SITEMAP).not.toContain(at);
  });

  it("is a sitemap a program can read: one entry on each line between the two tags", () => {
    const lines = CORE_SITEMAP.split("\n");
    expect(lines[0]).toBe('<?xml version="1.0" encoding="UTF-8"?>');
    expect(lines[1]).toBe('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(lines.slice(-2)).toEqual(["</urlset>", ""]);
    const entries = lines.slice(2, -2);
    expect(entries).toHaveLength(listed.length);
    // No character that XML keeps for itself, because the addresses are printed as they are.
    for (const entry of entries) expect(entry).toMatch(/^ {2}<url><loc>[^<>&"']+<\/loc><\/url>$/);
  });
});

describe("the church's robots.txt", () => {
  const robots = parseRobotsTxt(CORE_ROBOTS);

  it("has one group, for every crawler, and closes no page", () => {
    expect(robots.groups.map((group) => group.agents)).toEqual([["*"]]);
    expect(robots.strayRules).toEqual([]);
    for (const agent of ["Googlebot", "GPTBot", "ClaudeBot"]) {
      for (const at of corePublicPaths()) expect(isAllowed(robots, agent, at), `${agent} ${at}`).toBe(true);
    }
  });

  it("closes the sign-in hand-off and nothing else, ahead of the line that opens the rest", () => {
    // The reconciliation page asks for the reader's church roles as it loads,
    // and client/src/main.tsx sends a signed-out reader on to sign-in with no
    // click. That page stays open, so the hand-off itself has to be closed.
    for (const agent of ["Googlebot", "GPTBot", "ClaudeBot"]) {
      for (const at of ["/api/oauth/google", "/api/oauth/google?returnTo=%2Fdonate%2Freconciliation", "/api/oauth/apple"]) {
        expect(isAllowed(robots, agent, at), `${agent} ${at}`).toBe(false);
      }
      // The pages need the rest of /api/ for their data.
      for (const at of [...LEFT_OUT, "/api/trpc/churchDonations.donationsEnabled"]) {
        expect(isAllowed(robots, agent, at), `${agent} ${at}`).toBe(true);
      }
    }
    expect(CORE_ROBOTS.split("\n").filter((line) => /^(?:Dis)?allow:/i.test(line))).toEqual([
      "Disallow: /api/oauth/",
      "Allow: /",
    ]);
  });

  it("names the church's own sitemap, and neither page the sitemap leaves out", () => {
    expect(robots.sitemaps).toEqual([`${CORE_SITE_URL}/sitemap.xml`]);
    for (const at of LEFT_OUT) expect(CORE_ROBOTS).not.toContain(at);
  });
});
