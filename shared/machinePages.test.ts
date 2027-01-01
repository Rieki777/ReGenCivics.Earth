/**
 * The pages and feeds a machine-read file lists (shared/machinePages.ts), the
 * owner constants such a file quotes, and the link in the page shell that
 * points at the file. Pure: no database, no network. Server files and the
 * shell are read as text, never run.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { matchesAppRoute } from "./appRoutes";
import { COMMUNITY_PLACES } from "./communityLinks";
import { CHURCH_LABEL, FOUNDER, ORG } from "./entities";
import { COOP } from "./fund";
import { LIVE_PAUSE_ONE, LIVE_SERIES, LIVE_SERIES_LABEL } from "./livePause";
import {
  CONNECT_NOTE,
  COOP_PAGES,
  CUSTOM_GAMES_NOTE,
  FEED_LINKS,
  HELD_SLUG_WORDS,
  HUB_PAGES,
  HUB_SECTION_TITLES,
  LIVE_READ_WITHIN_MS,
  NO_WORDS_YET,
  NUMBERS_LEAD,
  PAGE_DESCRIPTIONS,
  VILLAGE_OS_NOTE,
  contractNote,
  fileWrittenLine,
  isHeldSlug,
} from "./machinePages";
import { FEDERATION_FEED_DESCRIPTION, FEDERATION_FEED_PATH, NETWORK_GAMES_FEED_DESCRIPTION, NETWORK_GAMES_FEED_PATH } from "./networkRegistry";
import { redirectFor } from "./redirects";
import { SITE_ORIGIN } from "./siteContext";
import { UP_GIFT_NOTE } from "./upMeta";
import { pageWord } from "./upPageWords";
import {
  VILLAGE_OS_HEAD,
  VILLAGE_OS_HELD_BACK,
  VILLAGE_OS_HOST_PATH,
  VILLAGE_OS_OFFER,
  VILLAGE_OS_PATH,
  VILLAGE_OS_SENTENCE,
} from "./villageOsOffer";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

// Built from code points, so this file holds neither dash itself.
const EN_OR_EM_DASH = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);

/** STEERING.md section 1.3: words that read as machine-written. */
const BANNED_WORDS: RegExp[] = [
  /\bdelve/i,
  /\btapestr/i,
  /\bfoster/i,
  /\bleverag/i,
  /\bembark/i,
  /\bvibrant/i,
  /\bcrucial/i,
  /\bgroundbreaking/i,
  /\bjourney/i,
  /\btestament/i,
  /\bbeacon/i,
  /\bnurtur/i,
  /\bunlock/i,
  /\bunleash/i,
  /\bseamless/i,
  /\brobust/i,
  /\bcomprehensive/i,
  /\bcutting-edge/i,
  /\bempower/i,
  /\butiliz/i,
  /\bnavigat/i,
  /\bgenuinely\b/i,
  /\bhonestly\b/i,
  /\bstraightforward/i,
];

/** Every string inside a value. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap((v) => strings(v));
  if (value && typeof value === "object") return Object.values(value).flatMap((v) => strings(v));
  return [];
}

/** A product of whole numbers as a source file writes it, such as 5 * 60 * 1000 or 60_000. */
function product(written: string): number {
  return written
    .split("*")
    .map((factor) => Number(factor.trim().replace(/_/g, "")))
    .reduce((total, factor) => total * factor, 1);
}

const calendarPaths = Object.values(FEED_LINKS.calendars).map((calendar) => calendar.path);
const feedPaths = [
  FEED_LINKS.projects.path,
  FEED_LINKS.networkGames.path,
  FEED_LINKS.contract.path,
  FEED_LINKS.blogFeed.path,
  FEED_LINKS.sitemap.path,
  ...calendarPaths,
];

describe("the hub pages a machine file lists", () => {
  it("finds a list to check", () => {
    expect(HUB_PAGES.length).toBeGreaterThan(20);
    expect(HUB_PAGES.filter((page) => page.section === "pages").length).toBeGreaterThan(15);
  });

  it.each(HUB_PAGES.map((page) => page.path))("%s is a route, and no redirect", (pagePath) => {
    expect(pagePath.startsWith("/")).toBe(true);
    expect(pagePath).not.toContain("?");
    expect(matchesAppRoute(pagePath)).toBe(true);
    expect(redirectFor(pagePath)).toBeNull();
  });

  it("lists each page once, with a label", () => {
    const paths = HUB_PAGES.map((page) => page.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const page of HUB_PAGES) expect(page.label.trim()).toBe(page.label);
    for (const page of HUB_PAGES) expect(page.label.length).toBeGreaterThan(0);
  });

  it("opens with the home page, and the way to write to us comes second", () => {
    expect(HUB_PAGES[0]).toMatchObject({ section: "pages", path: "/" });
    expect(HUB_PAGES[1]).toMatchObject({ section: "pages", path: "/connect", note: CONNECT_NOTE });
  });

  it("a note that is a cooperative sentence is named by its key, never typed", () => {
    const keyed = HUB_PAGES.filter((page) => page.coopNote);
    expect(keyed.map((page) => page.path)).toEqual(["/tokenomics"]);
    for (const page of keyed) {
      expect(page.note).toBeUndefined();
      expect(typeof COOP[page.coopNote!]).toBe("string");
    }
  });

  it("the pages that have no words yet are pages the file lists", () => {
    const listed = new Set([...HUB_PAGES.map((page) => page.path), ...feedPaths]);
    expect(NO_WORDS_YET.length).toBeGreaterThan(0);
    for (const pagePath of NO_WORDS_YET) expect(listed.has(pagePath), pagePath).toBe(true);
    expect(NO_WORDS_YET).not.toContain(VILLAGE_OS_PATH);
  });

  it.each(Object.values(COOP_PAGES))("the cooperative's page %s is a route, and no redirect", (address) => {
    const pagePath = address.split("?")[0]!;
    expect(matchesAppRoute(pagePath)).toBe(true);
    expect(redirectFor(pagePath)).toBeNull();
  });

  it("the cooperative's pages are listed once, and in no other list", () => {
    const addresses = Object.values(COOP_PAGES);
    expect(new Set(addresses).size).toBe(addresses.length);
    const others = new Set(HUB_PAGES.map((page) => page.path));
    for (const address of addresses) expect(others.has(address.split("?")[0]!), address).toBe(false);
  });

  it("the hosting request form is in no list", () => {
    const listed = [...HUB_PAGES.map((page) => page.path), ...feedPaths, ...Object.values(COOP_PAGES)];
    expect(listed).not.toContain(VILLAGE_OS_HOST_PATH);
  });
});

describe("labels, notes and sentences keep the writing rules", () => {
  const words = [
    ...HUB_PAGES.flatMap((page) => [page.label, page.note ?? ""]),
    ...strings(FEED_LINKS).filter((text) => !text.startsWith("/")),
    ...strings(HUB_SECTION_TITLES),
    ...strings(PAGE_DESCRIPTIONS),
    ...strings(LIVE_PAUSE_ONE),
    NUMBERS_LEAD,
    CONNECT_NOTE,
    contractNote(5),
    fileWrittenLine("2026-12-23"),
    fileWrittenLine("2026-12-23", true),
    CHURCH_LABEL,
    ORG.name,
    VILLAGE_OS_SENTENCE,
    UP_GIFT_NOTE,
  ].filter(Boolean);

  it("finds words to check", () => {
    expect(words.length).toBeGreaterThan(60);
  });

  it("no dash, no contrast framing, no banned vocabulary, and nobody is he", () => {
    for (const text of words) {
      expect(text, text).not.toMatch(EN_OR_EM_DASH);
      expect(text, text).not.toMatch(/\brather than\b/i);
      expect(text, text).not.toMatch(/\b(he|his|him)\b/i);
      for (const banned of BANNED_WORDS) expect(text, text).not.toMatch(banned);
      expect(text.trim(), text).toBe(text);
      expect(text, text).not.toMatch(/\s{2,}/);
    }
  });
});

describe("sentences of the file's own", () => {
  it("the date line names the day, and says what was read only when it was", () => {
    expect(fileWrittenLine("2026-12-23")).toBe("The server wrote this file on 2026-12-23 (UTC).");
    expect(fileWrittenLine("2026-12-23", true)).toBe(
      "The server wrote this file on 2026-12-23 (UTC). It read the pause settings and the campaign list no more than five minutes before.",
    );
  });

  it("the date line refuses anything that is no day", () => {
    for (const day of ["", "today", "2026-12-23T12:00:00Z", "23-12-2026", "Invalid Date"]) {
      expect(() => fileWrittenLine(day)).toThrow(RangeError);
    }
  });

  it("the five minutes the date line states cover both holds behind the facts", () => {
    expect(LIVE_READ_WITHIN_MS).toBe(5 * 60 * 1000);
    expect(fileWrittenLine("2026-12-23", true)).toContain("no more than five minutes before");

    // The shared reading of the live sessions, which every page asks.
    const shared = /const LIVE_KEPT_MS = ([\d_ *]+);/.exec(read("server/_core/crawler-content.ts"));
    expect(shared, "how long the shared reading is kept").not.toBeNull();
    expect(product(shared![1])).toBeGreaterThan(0);
    expect(product(shared![1])).toBeLessThanOrEqual(LIVE_READ_WITHIN_MS);

    // The live-state reader's own parts.
    const own = /export const KNOWN_HOLD_MS = ([\d_ *]+);/.exec(read("server/lib/liveFacts.ts"));
    expect(own, "how long the reader's own parts are held").not.toBeNull();
    expect(product(own![1])).toBeGreaterThan(0);
    expect(product(own![1])).toBeLessThanOrEqual(LIVE_READ_WITHIN_MS);
  });

  it("the contract note prints the number it is given, and calls it a data contract's version", () => {
    expect(contractNote(5)).toBe(
      "Version 5 today. One number for the public campaign data a village reads from this site. It rises when the meaning of a field changes.",
    );
    expect(contractNote(6).startsWith("Version 6 today.")).toBe(true);
    expect(FEED_LINKS.contract.label).toContain("data contract");
  });

  it("a slug that holds a held word is held back, read with its hyphens as spaces", () => {
    expect(HELD_SLUG_WORDS.length).toBeGreaterThan(0);
    for (const word of HELD_SLUG_WORDS) {
      expect(isHeldSlug(`getting-${word}ment-through-us`)).toBe(true);
      expect(isHeldSlug(`${word.toUpperCase()}-in-capitals`)).toBe(true);
    }
    expect(isHeldSlug("the-regen-ship")).toBe(false);
    expect(isHeldSlug("how-to-apply-for-season-2")).toBe(false);
  });
});

describe("every feed address has something that answers it", () => {
  const index = read("server/_core/index.ts");

  it("the project list's path is the one the server registers, its note opens the list's own description, and it holds accepted projects only", () => {
    expect(FEED_LINKS.projects.path).toBe(FEDERATION_FEED_PATH);
    const at = index.search(new RegExp(`app\\.get\\(\\s*["']${FEDERATION_FEED_PATH.replace(/[.]/g, "\\.")}["']`));
    expect(at).toBeGreaterThan(0);
    const handler = index.slice(at, at + 1500);
    expect(handler).toContain(`"${FEDERATION_FEED_DESCRIPTION} `);
    // Which rows and which fields it gives is server/lib/public-projects.ts, held by server/public-projects.test.ts.
    expect(handler).toContain("federationProjects(await db.getAllApplications())");
  });

  it("the games feed's path is the one the server registers, and its description is the feed's own", () => {
    expect(FEED_LINKS.networkGames.path).toBe(NETWORK_GAMES_FEED_PATH);
    expect(index).toMatch(new RegExp(`app\\.get\\(\\s*["']${NETWORK_GAMES_FEED_PATH.replace(/[.]/g, "\\.")}["']`));
    expect(read("server/lib/network-feed.ts")).toContain(JSON.stringify(NETWORK_GAMES_FEED_DESCRIPTION));
  });

  it("the contract version is a procedure of the router the server mounts under the path it is listed at", () => {
    const [mount, procedure] = [FEED_LINKS.contract.path.slice(0, FEED_LINKS.contract.path.lastIndexOf("/")), FEED_LINKS.contract.path.split("/").pop()!];
    expect(mount).toBe("/api/trpc");
    expect(procedure).toBe("meta.contract");
    expect(index).toMatch(/app\.use\(\s*["']\/api\/trpc["'],\s*createExpressMiddleware\(/);
    expect(read("server/routers.ts")).toMatch(/\bmeta: metaRouter\b/);
    expect(read("server/routes/meta.ts")).toMatch(/\bcontract: publicProcedure\b/);
  });

  it("the blog feed and the sitemap are registered by the server", () => {
    expect(index).toMatch(new RegExp(`app\\.get\\(\\s*["']${FEED_LINKS.blogFeed.path.replace(/[.]/g, "\\.")}["']`));
    expect(index).toMatch(new RegExp(`app\\.get\\(\\s*["']${FEED_LINKS.sitemap.path.replace(/[.]/g, "\\.")}["']`));
  });

  it.each(calendarPaths)("the calendar %s is one the calendar routes serve", (calendarPath) => {
    expect(read("server/routes/calendarFeed.ts")).toContain(`path: ${JSON.stringify(calendarPath)}`);
  });

  it("every feed path starts at the root and names a file or a procedure", () => {
    for (const feedPath of feedPaths) expect(feedPath).toMatch(/^\/[a-z0-9/._-]+$/);
    expect(new Set(feedPaths).size).toBe(feedPaths.length);
  });
});

describe("the page head points at the file", () => {
  // client/index.html is the shell every page of every host is served in.
  const links = read("client/index.html").match(/<link\b[^>]*>/g) ?? [];
  const toTheFile = links.filter((tag) => tag.includes("llms.txt"));

  it("finds the shell's link tags, so the checks below can fail", () => {
    expect(links.length).toBeGreaterThan(10);
    expect(links.some((tag) => tag.includes('rel="canonical"'))).toBe(true);
  });

  it("holds one link to llms.txt, as the file that describes the page", () => {
    expect(toTheFile).toHaveLength(1);
    expect(toTheFile[0]).toMatch(/^<link rel="describedby" type="text\/plain" href="\/llms\.txt"/);
  });

  it("the address is relative, so a page points at the file of the host it was asked on", () => {
    expect(/\bhref="([^"]*)"/.exec(toTheFile[0] ?? "")?.[1]).toBe("/llms.txt");
  });

  it("the tag names no site, so it is true on each of them", () => {
    expect(/\btitle="([^"]*)"/.exec(toTheFile[0] ?? "")?.[1]).toBe("Information for AI Language Models");
    expect(toTheFile[0]).not.toMatch(/regen ?civics|united planet|church/i);
  });

  it("no link calls the file another form of the page", () => {
    expect(links.filter((tag) => tag.includes('rel="alternate"') && tag.includes("llms"))).toEqual([]);
  });
});

describe("owner constants the file quotes", () => {
  it("the church's label is the opening words of the three-bodies sentence", () => {
    expect(COOP.entities.startsWith(`${CHURCH_LABEL} `)).toBe(true);
  });

  it("the organisation's home is the site's own address", () => {
    expect(ORG.home).toBe(SITE_ORIGIN);
    expect(COOP.entities).toContain(ORG.name);
  });

  it("the founder's own site is a plain https address", () => {
    const url = new URL(FOUNDER.site);
    expect(url.protocol).toBe("https:");
    expect(url.origin).toBe(FOUNDER.site);
  });

  it("each paused series has one sentence, built from the label its calendar link uses", () => {
    expect(Object.keys(LIVE_PAUSE_ONE).sort()).toEqual([...LIVE_SERIES].sort());
    for (const series of LIVE_SERIES) expect(LIVE_PAUSE_ONE[series]).toContain(LIVE_SERIES_LABEL[series]);
    expect(LIVE_PAUSE_ONE.season2).toBe("Season 2 is on pause.");
    expect(LIVE_PAUSE_ONE.open_access).toBe("The Open Access sessions are on pause.");
    expect(FEED_LINKS.calendars.season2.label).toBe(`${LIVE_SERIES_LABEL.season2} calendar`);
    expect(FEED_LINKS.calendars.open_access.label).toBe(`${LIVE_SERIES_LABEL.open_access} calendar`);
  });

  it("the community places are the addresses the owner file already holds, each once", () => {
    expect(COMMUNITY_PLACES.length).toBe(5);
    expect(new Set(COMMUNITY_PLACES).size).toBe(COMMUNITY_PLACES.length);
    const source = read("shared/communityLinks.ts");
    for (const place of COMMUNITY_PLACES) {
      expect(new URL(place).protocol).toBe("https:");
      expect(source).toContain(JSON.stringify(place));
    }
  });

  it("the Village OS sentence is the head's name and its line, joined", () => {
    const line = VILLAGE_OS_HEAD.line;
    expect(VILLAGE_OS_SENTENCE).toBe(`${VILLAGE_OS_HEAD.name} is ${line.charAt(0).toLowerCase()}${line.slice(1)}`);
    expect(VILLAGE_OS_SENTENCE).toBe(
      "Village OS by ReGen Civics is free and open source software for running a village: a land project, a co-op, a community of any size.",
    );
    expect(HUB_PAGES.find((page) => page.path === VILLAGE_OS_PATH)?.label).toBe(VILLAGE_OS_HEAD.name);
  });

  it("the Village OS note is the offer's own words, without a sentence the served page holds back", () => {
    const o = VILLAGE_OS_OFFER;
    expect(HUB_PAGES.find((page) => page.path === VILLAGE_OS_PATH)?.note).toBe(VILLAGE_OS_NOTE);
    expect(VILLAGE_OS_NOTE.startsWith(`${o.standardLabel} `)).toBe(true);
    for (const part of o.standardModules) expect(VILLAGE_OS_NOTE).toContain(part.name);
    expect(VILLAGE_OS_NOTE).toContain(`${o.self.title}: ${o.self.tag}. ${o.self.blurb}`);
    expect(VILLAGE_OS_NOTE).toContain(`${o.hosted.title}: ${o.hosted.tag}.`);
    const heldBack: string[] = Object.values(VILLAGE_OS_HELD_BACK).flat();
    expect(heldBack.length).toBeGreaterThan(0);
    for (const sentence of heldBack) expect(VILLAGE_OS_NOTE, sentence).not.toContain(sentence);
    // Nothing about the code: its links come from the offer page's own switch.
    expect(VILLAGE_OS_NOTE).not.toMatch(/github|soon|not yet/i);
  });

  it("the custom games note is the offer's price line and who the build is for", () => {
    const custom = VILLAGE_OS_OFFER.custom;
    expect(CUSTOM_GAMES_NOTE).toBe(`${custom.priceBadge}. ${custom.lines[0]}`);
    expect(HUB_PAGES.find((page) => page.path === "/custom-games")?.note).toBe(CUSTOM_GAMES_NOTE);
    const heldBack: string[] = Object.values(VILLAGE_OS_HELD_BACK).flat();
    for (const sentence of heldBack) expect(CUSTOM_GAMES_NOTE, sentence).not.toContain(sentence);
  });

  it("the gift note is the tail of the sentence United Planet's footer shows", () => {
    expect(read("client/src/pages/up/UpFooter.tsx")).toContain('<Word k="page.footer.gift"');
    expect(UP_GIFT_NOTE.charAt(0)).toBe("A");
    expect(pageWord("page.footer.gift")).toBe(`This site is a${UP_GIFT_NOTE.slice(1)}`);
  });

  it("each typed page note is that page's own description in the head the server sends", () => {
    const shell = read("server/_core/vite.ts");
    const entries = Object.entries(PAGE_DESCRIPTIONS);
    expect(entries.length).toBe(9);
    for (const [pagePath, description] of entries) {
      expect(HUB_PAGES.find((page) => page.path === pagePath)?.note, pagePath).toBe(description);
      const row = shell.split("\n").find((line) => line.trimStart().startsWith(`${JSON.stringify(pagePath)}:`));
      expect(row, `${pagePath} in the route table`).toBeDefined();
      expect(row!, pagePath).toContain(`description: ${JSON.stringify(description)}`);
    }
  });

  it("the words served for /connect open with the note the file prints for it", () => {
    const crawler = read("server/_core/crawler-content.ts");
    expect(crawler).toMatch(/import \{ CONNECT_NOTE \} from "@shared\/machinePages";/);
    expect(crawler).toContain("<p>${escapeHtml(CONNECT_NOTE)} More than one path can apply");
  });
});
