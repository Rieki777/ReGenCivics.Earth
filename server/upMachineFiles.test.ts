/**
 * United Planet's own llms.txt, robots.txt and sitemap.xml
 * (server/lib/upMachineFiles.ts). Pure: no database, no network. United
 * Planet's page files are read as text, never run.
 *
 * Every word of the three files is United Planet's own, so these tests hold
 * each sentence to the page or the module that owns it.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { UP_GAMES_2027, UP_LEAGUE_KEYS, UP_LINKS, UP_QUESTS, UP_QUEST_SLUGS } from "@shared/upGame";
import { fileWrittenLine } from "@shared/machinePages";
import {
  UP_FILE_SECTIONS,
  UP_GIFT_NOTE,
  UP_SAMPLES_NOTE,
  UP_SITE_DESCRIPTION,
  UP_SITE_NAME,
  isUpPage,
  upPageIsPersonal,
  upPageMeta,
} from "@shared/upMeta";
import { pageWord } from "@shared/upPageWords";
import { UP_NAV, UP_ORIGIN, UP_ROUTE_PATTERNS } from "@shared/upRoutes";
import { getUpWordField } from "@shared/upWordFields";
import { leagueKey, questLineKey } from "@shared/upWords";
import { SITE_ORIGIN } from "@shared/siteContext";
import { formatDateRange } from "../client/src/pages/up/upMarks";
// @ts-expect-error plain .mjs module, typed loosely on purpose
import { SUMMARY_SURFACES, checkGeneratedText } from "../scripts/check-fund-claims.mjs";
import { getUpPageContent } from "./_core/up-crawler";
import {
  UP_LLMS_LAST_RESORT,
  UP_SITEMAP_LAST_RESORT,
  renderUpLlms,
  renderUpRobots,
  renderUpSitemap,
  upLlmsModel,
  upPublicPaths,
} from "./lib/upMachineFiles";
import { renderLlmsModel } from "./lib/llmsShape";
import { linksOf, proseOf, sectionsOf, shapeProblems } from "./test-fixtures/llmsTxt";
import { isAllowed, parseRobotsTxt } from "./test-fixtures/robotsTxt";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

// The pages and this file read these from one place, so an edit reaches both.
const UP_GIFT_LINE = pageWord("page.footer.gift");
const UP_FOOTER_NOTE = pageWord("page.footer.note");
const UP_GAMES_DATES_NOTE = pageWord("page.games.dates");
const UP_APPLY_LABEL = pageWord("page.games.apply");

// Built from code points, so this file holds neither dash itself.
const EN_OR_EM_DASH = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);
// A line break, a line separator and a mark that turns the reading direction, for the test on edited words.
const LINE_SEPARATOR = String.fromCharCode(0x2028);
const RIGHT_TO_LEFT_OVERRIDE = String.fromCharCode(0x202e);

const TEXT = renderUpLlms();
const SECTIONS = sectionsOf(TEXT);
const LINKS = linksOf(TEXT);
const ADDRESS = /https:\/\/[^\s()<>]+/g;

/** The path of one of United Planet's own addresses. */
const upPath = (url: string): string => (url === UP_ORIGIN ? "/" : url.slice(UP_ORIGIN.length));
const isOwn = (url: string): boolean => url === UP_ORIGIN || url.startsWith(`${UP_ORIGIN}/`);

describe("United Planet's llms.txt: what it opens with", () => {
  it("opens with the site's own name and description", () => {
    const home = upPageMeta("/");
    expect(home.title).toBe(UP_SITE_NAME);
    expect(TEXT.split("\n").slice(0, 3)).toEqual([`# ${home.title}`, "", `> ${home.description}`]);
    expect(home.description).toBe(UP_SITE_DESCRIPTION);
  });

  it("says right after the description what a sample is, in words that stay true once real Upgrades join them", () => {
    expect(TEXT.split("\n").slice(2, 5)).toEqual([`> ${UP_SITE_DESCRIPTION}`, "", UP_SAMPLES_NOTE]);
    expect(UP_SAMPLES_NOTE).toBe("An Upgrade marked as a sample is an example, written before the first games.");
    expect(UP_SAMPLES_NOTE).not.toMatch(/today|until|so far/);
  });

  it("carries the footer's two paragraphs, word for word", () => {
    const footer = read("client/src/pages/up/UpFooter.tsx");
    for (const key of ["page.footer.gift", "page.footer.note"]) expect(footer).toContain(`<Word k="${key}"`);
    expect(proseOf(TEXT).slice(0, 3)).toEqual([UP_SAMPLES_NOTE, UP_GIFT_LINE, UP_FOOTER_NOTE]);
  });

  it("says what an admin or an editor has changed them to", () => {
    const edited = renderUpLlms({
      "page.footer.gift": "{ReGen Civics} gave us this site.",
      "page.footer.note": "Stars are a thank you.",
      "page.games.dates": "All dates are targets.",
      "page.games.apply": "Ask to play",
      "page.home.share": "A game for Earth.",
      "game.immersive-futures-usa.note": "In California.",
    });
    for (const line of ["ReGen Civics gave us this site.", "Stars are a thank you.", "All dates are targets.", "[Ask to play](", "> A game for Earth.", "Immersive Futures: USA, 29 August to 4 September 2027. In California."]) expect(edited).toContain(line);
    for (const old of [UP_GIFT_LINE, UP_FOOTER_NOTE, UP_GAMES_DATES_NOTE, UP_APPLY_LABEL, UP_SITE_DESCRIPTION]) expect(edited).not.toContain(old);
  });

  it("keeps an editor's words inside the line they belong to, and whole", () => {
    for (const start of ["# ", "> ", "- ", "* # ", "+ ", "=== "]) {
      const lines = renderUpLlms({ "page.home.share": `${start}A game for Earth.` }).split("\n");
      expect([start, lines[2]]).toEqual([start, "> A game for Earth."]);
    }
    // oneLine cuts at 300 characters, so no piece this file prints may be longer.
    for (const key of ["page.footer.gift", "page.footer.note", "page.games.dates", "page.games.apply", "page.home.share", "page.quests.share", "page.games.share", "page.how.share", "page.embassies.share"]) {
      expect([key, getUpWordField(key)!.limit <= 300]).toEqual([key, true]);
    }
  });

  it("the note the hub prints beside this site's name is the tail of the footer's line", () => {
    expect(UP_GIFT_NOTE.charAt(0)).toBe("A");
    expect(UP_GIFT_LINE).toBe(`This site is a${UP_GIFT_NOTE.slice(1)}`);
  });

  it("the same words on the same day and on any other day: the file reads no clock", () => {
    expect(renderUpLlms()).toBe(TEXT);
    expect(renderUpLlms({})).toBe(TEXT);
    expect(renderLlmsModel(upLlmsModel())).toBe(TEXT);
    expect(TEXT).not.toContain("The server wrote this file");
    expect(TEXT).not.toContain(fileWrittenLine("2026-12-23"));
    expect(TEXT).not.toMatch(/\(UTC\)/);
  });
});

describe("United Planet's llms.txt: the 2027 games", () => {
  const games = getUpPageContent("/games").bodyHtml;
  const lines = UP_GAMES_2027.map(
    (game) => `${game.title}: ${game.place}, ${formatDateRange(game.start, game.end)}.${game.note ? ` ${game.note}` : ""}`,
  );

  it("lists each game once, in order, as the games page's words for a reader without JavaScript do", () => {
    expect(lines).toHaveLength(12);
    const listed = TEXT.split("\n").filter((line) => line.startsWith("- ") && !line.startsWith("- ["));
    expect(listed).toEqual(lines.map((line) => `- ${line}`));
    // No game's line holds a character HTML writes another way, so the two can be compared as they stand.
    for (const line of lines) {
      expect(line).not.toMatch(/[&<>"]/);
      expect(games).toContain(`<li>${line}</li>`);
    }
  });

  it("opens the list with the games page's own heading, and closes it with that page's line on the dates", () => {
    const all = TEXT.split("\n");
    const lead = all.indexOf(`${upPageMeta("/games").heading}:`);
    expect(lead).toBeGreaterThan(0);
    expect(all[lead + 1]).toBe("");
    expect(all.slice(lead + 2, lead + 2 + lines.length)).toEqual(lines.map((line) => `- ${line}`));
    expect(all.slice(lead + 2 + lines.length, lead + 4 + lines.length)).toEqual(["", UP_GAMES_DATES_NOTE]);
    expect(read("client/src/pages/up/UpGames.tsx")).toContain('<Word k="page.games.dates" />');
  });

  it("marks no game as played: the file reads no clock, and the dates say when each one is", () => {
    expect(TEXT).not.toContain("(played)");
  });
});

describe("United Planet's llms.txt: its pages", () => {
  it("has four lists, under these headings and in this order", () => {
    expect(Array.from(SECTIONS.keys())).toEqual([
      UP_FILE_SECTIONS.pages,
      UP_FILE_SECTIONS.leagues,
      UP_FILE_SECTIONS.quests,
      UP_FILE_SECTIONS.elsewhere,
    ]);
    // The last heading is the name the footer itself gives its list of links.
    expect(read("client/src/pages/up/UpFooter.tsx")).toContain(`aria-label="${UP_FILE_SECTIONS.elsewhere}"`);
  });

  it("lists the home page and the pages of the nav, each under its own heading with its own description", () => {
    const pages = SECTIONS.get(UP_FILE_SECTIONS.pages) ?? [];
    expect(pages.map(({ label, url, note }) => ({ label, url, note }))).toEqual([
      { label: upPageMeta("/").heading, url: UP_ORIGIN, note: null },
      ...UP_NAV.map((entry) => ({
        label: upPageMeta(entry.href).heading,
        url: `${UP_ORIGIN}${entry.href}`,
        note: upPageMeta(entry.href).description,
      })),
    ]);
    expect(pages).toHaveLength(1 + UP_NAV.length);
  });

  it("lists the four Leagues, and a note drops a leading copy of its own heading", () => {
    const leagues = SECTIONS.get(UP_FILE_SECTIONS.leagues) ?? [];
    expect(leagues.map((link) => link.url)).toEqual(UP_LEAGUE_KEYS.map((key) => `${UP_ORIGIN}/leagues/${key}`));
    for (const link of leagues) {
      const meta = upPageMeta(upPath(link.url));
      expect(link.label).toBe(meta.heading);
      expect(meta.description.startsWith(`${meta.heading}: `)).toBe(true);
      expect(`${link.label}: ${link.note}`).toBe(meta.description);
    }
    const water = leagues.find((link) => link.url === `${UP_ORIGIN}/leagues/water`);
    expect(water?.label).toBe("Water League");
    expect(water?.note?.startsWith("Belonging")).toBe(true);
    expect(TEXT).not.toContain("Water League: Water League");
  });

  it("lists the sixteen Quests, each with its page's whole description", () => {
    const quests = SECTIONS.get(UP_FILE_SECTIONS.quests) ?? [];
    expect(quests).toHaveLength(16);
    expect(quests.map(({ label, url, note }) => ({ label, url, note }))).toEqual(
      UP_QUESTS.map((quest) => ({
        label: quest.name,
        url: `${UP_ORIGIN}/quests/${quest.slug}`,
        note: upPageMeta(`/quests/${quest.slug}`).description,
      })),
    );
  });

  it("lists every public page once, and no page for one person", () => {
    const own = LINKS.map((link) => link.url).filter(isOwn);
    expect(own.length).toBe(1 + UP_NAV.length + UP_LEAGUE_KEYS.length + UP_QUEST_SLUGS.length);
    expect(new Set(own).size).toBe(own.length);
    for (const url of own) {
      const at = upPath(url);
      expect(isUpPage(at), at).toBe(true);
      expect(upPageIsPersonal(at), at).toBe(false);
    }
    for (const kept of ["/upgrades/", "/passport", "/curate", "/invite/", "/join/", "/partner", "/council-invitation"]) {
      expect(TEXT, kept).not.toContain(kept);
    }
  });

  it("leaves the Council pages to the sitemap", () => {
    expect(TEXT).not.toContain("/council");
    expect(renderUpSitemap()).toContain(`${UP_ORIGIN}/quests/${UP_QUEST_SLUGS[0]}/council`);
  });

  it("links out only to United Planet's own two sites, and prints no email address", () => {
    const elsewhere = SECTIONS.get(UP_FILE_SECTIONS.elsewhere) ?? [];
    expect(elsewhere.map(({ label, url, note }) => ({ label, url, note }))).toEqual([
      { label: new URL(UP_LINKS.game).hostname, url: UP_LINKS.game, note: null },
      { label: UP_APPLY_LABEL, url: UP_LINKS.apply, note: null },
      { label: new URL(UP_LINKS.nation).hostname, url: UP_LINKS.nation, note: null },
    ]);
    // The button's words are the games page's own, on the address that page gives it.
    expect(read("client/src/pages/up/UpGames.tsx")).toContain('href={UP_LINKS.apply}><Word k="page.games.apply" /></a>');
    const outside = (TEXT.match(ADDRESS) ?? []).filter((url) => !isOwn(url));
    expect(outside).toEqual([UP_LINKS.game, UP_LINKS.apply, UP_LINKS.nation]);
    const hosts = new Set([new URL(UP_LINKS.game).host, new URL(UP_LINKS.nation).host]);
    for (const url of outside) expect(hosts.has(new URL(url).host), url).toBe(true);
    expect(TEXT).not.toContain(UP_LINKS.email);
    expect(TEXT).not.toContain("mailto:");
    expect(TEXT).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/);
  });

  it("every address is absolute, sits in a link, and is listed once", () => {
    const urls = LINKS.map((link) => link.url);
    expect(new Set(urls).size).toBe(urls.length);
    expect((TEXT.match(ADDRESS) ?? []).filter((url) => !urls.includes(url))).toEqual([]);
  });
});

describe("United Planet's llms.txt: what it leaves unsaid", () => {
  it("names ReGen Civics once, in the footer's own line, and gives no address of the hub's", () => {
    expect(TEXT.split("ReGen Civics")).toHaveLength(2);
    expect(UP_GIFT_LINE).toContain("ReGen Civics");
    // Its own addresses carry the name of the address they sit under, so they are taken out before the words are read.
    expect(TEXT.replace(UP_GIFT_LINE, "").replace(ADDRESS, "")).not.toMatch(/regen ?civics/i);
    for (const url of TEXT.match(ADDRESS) ?? []) {
      if (url.includes("regencivics.earth")) expect(isOwn(url), url).toBe(true);
    }
    expect(TEXT).not.toContain(`${SITE_ORIGIN}/`);
    expect(TEXT).not.toContain(`(${SITE_ORIGIN})`);
  });

  it("says nothing about an alliance, the cooperative, a token or a return", () => {
    expect(TEXT).not.toMatch(/alliance/i);
    expect(TEXT).not.toMatch(/cooperative|co-op\b|treasury|letter of intent|\bsecurities\b/i);
    expect(TEXT).not.toMatch(/\$[A-Za-z]|\btokens?\b|\binvest|\breturns\b|\byield/i);
  });

  it("the fund-claims gate's own checks find nothing, and its source is on the gate's list", () => {
    expect(checkGeneratedText("up-llms.txt", TEXT)).toEqual({ retired: [], g5: [], traction: [] });
    expect(checkGeneratedText("up-llms.txt", UP_LLMS_LAST_RESORT)).toEqual({ retired: [], g5: [], traction: [] });
    expect(SUMMARY_SURFACES).toContain("server/lib/upMachineFiles.ts");
  });

  it("holds no dash, and keeps the llms.txt shape", () => {
    expect(EN_OR_EM_DASH.test(TEXT)).toBe(false);
    expect(shapeProblems(TEXT)).toEqual([]);
  });
});

describe("United Planet's llms.txt: words an editor changed", () => {
  it("reads an editor's words for a Quest and a League, as the pages do", () => {
    const words = {
      [questLineKey("nutritious-food")]: "Food and soil, one life.",
      [leagueKey("air", "leads")]: "When Air leads, we breathe.",
    };
    const text = renderUpLlms(words);
    const quest = linksOf(text).find((link) => link.url === `${UP_ORIGIN}/quests/nutritious-food`);
    expect(quest?.note).toBe(upPageMeta("/quests/nutritious-food", null, words).description);
    expect(quest?.note).toContain("Food and soil, one life.");
    const air = linksOf(text).find((link) => link.url === `${UP_ORIGIN}/leagues/air`);
    expect(air?.note).toContain("When Air leads, we breathe.");
    // The page's own words for a reader without JavaScript carry the same ones.
    expect(getUpPageContent("/quests/nutritious-food", null, words).description).toBe(quest?.note);
    // A Quest nobody edited keeps the words in the code.
    const other = linksOf(text).find((link) => link.url === `${UP_ORIGIN}/quests/water-security`);
    expect(other?.note).toBe(upPageMeta("/quests/water-security").description);
    expect(shapeProblems(text)).toEqual([]);
  });

  it("puts edited words on one clean line: no line break, no bracket, no hidden mark", () => {
    const dirty = `Food [that](https://example.invalid) nourishes\npeople,${LINE_SEPARATOR}soil ${RIGHT_TO_LEFT_OVERRIDE}and \`life\`.`;
    const text = renderUpLlms({ [questLineKey("nutritious-food")]: dirty });
    expect(shapeProblems(text)).toEqual([]);
    const quest = linksOf(text).find((link) => link.url === `${UP_ORIGIN}/quests/nutritious-food`);
    expect(quest?.note?.endsWith("Food that(https://example.invalid) nourishes people, soil and life.")).toBe(true);
    expect(text).not.toContain("](https://example.invalid");
    expect(text).not.toContain(LINE_SEPARATOR);
    expect(text).not.toContain(RIGHT_TO_LEFT_OVERRIDE);
    expect(text.split("\n")).toHaveLength(TEXT.split("\n").length);
  });

  it("words that are no words change nothing", () => {
    const odd = { [questLineKey("nutritious-food")]: "" };
    expect(renderUpLlms(odd)).toBe(TEXT);
  });
});

describe("United Planet's public pages", () => {
  const paths = upPublicPaths();

  it("are the home page, the nav's pages, the Leagues, the Quests and their Councils, each once", () => {
    expect(paths).toEqual([
      "/",
      ...UP_NAV.map((entry) => entry.href),
      ...UP_LEAGUE_KEYS.map((key) => `/leagues/${key}`),
      ...UP_QUEST_SLUGS.map((slug) => `/quests/${slug}`),
      ...UP_QUEST_SLUGS.map((slug) => `/quests/${slug}/council`),
    ]);
    expect(new Set(paths).size).toBe(paths.length);
    for (const at of paths) {
      expect(isUpPage(at), at).toBe(true);
      expect(upPageIsPersonal(at), at).toBe(false);
      expect(at.startsWith("/upgrades/"), at).toBe(false);
    }
  });

  it("every route pattern is public, for one person, or an Upgrade's", () => {
    // A new pattern fails here until someone decides which of the three it is.
    const asPattern = (at: string): string =>
      at
        .replace(/^\/quests\/[^/]+\/council$/, "/quests/:slug/council")
        .replace(/^\/quests\/[^/]+$/, "/quests/:slug")
        .replace(/^\/leagues\/[^/]+$/, "/leagues/:league");
    const listed = new Set(paths.map(asPattern));
    const sample = (pattern: string): string => pattern.replace(/:\w+/g, "x1");
    const unplaced = UP_ROUTE_PATTERNS.filter(
      (pattern) => !listed.has(pattern) && !upPageIsPersonal(sample(pattern)) && pattern !== "/upgrades/:slug",
    );
    expect(unplaced).toEqual([]);
    // And the other way: nothing is listed that the app has no route for.
    for (const pattern of listed) expect(UP_ROUTE_PATTERNS, pattern).toContain(pattern);
  });
});

describe("United Planet's robots.txt", () => {
  const text = renderUpRobots();
  const robots = parseRobotsTxt(text);

  it("is one group for every crawler, and closes nothing", () => {
    expect(robots.groups.map((group) => group.agents)).toEqual([["*"]]);
    expect(robots.strayRules).toEqual([]);
    expect(text).not.toMatch(/disallow/i);
    for (const agent of ["Googlebot", "GPTBot", "ClaudeBot", "PerplexityBot", "A-Crawler-Nobody-Named"]) {
      for (const at of [...upPublicPaths(), "/passport", "/upgrades/x1", "/api/img/x", "/api/up/fonts/averta-regular-latin.woff2", "/llms.txt"]) {
        expect(isAllowed(robots, agent, at), `${agent} ${at}`).toBe(true);
      }
    }
  });

  it("names its own sitemap, and no address of the hub's", () => {
    expect(robots.sitemaps).toEqual([`${UP_ORIGIN}/sitemap.xml`]);
    expect(text).not.toContain(`${SITE_ORIGIN}/`);
    expect(text.endsWith("\n")).toBe(true);
    expect(text).not.toMatch(/\r/);
  });
});

describe("United Planet's sitemap.xml", () => {
  const xml = renderUpSitemap();
  const locs = Array.from(xml.matchAll(/<loc>([^<]*)<\/loc>/g), (match) => match[1]);

  it("lists the public pages, each once, at the address the page names as its own", () => {
    expect(locs).toHaveLength(1 + UP_NAV.length + UP_LEAGUE_KEYS.length + 2 * UP_QUEST_SLUGS.length);
    expect(locs).toEqual(upPublicPaths().map((at) => (at === "/" ? UP_ORIGIN : `${UP_ORIGIN}${at}`)));
    expect(locs[0]).toBe(UP_ORIGIN);
    expect(new Set(locs).size).toBe(locs.length);
    for (const loc of locs) expect(isOwn(loc), loc).toBe(true);
  });

  it("gives no date, and no Upgrade", () => {
    expect(xml).not.toContain("lastmod");
    expect(xml).not.toContain("/upgrades/");
    expect(xml).not.toContain(`${SITE_ORIGIN}/`);
  });

  it("is a sitemap a program can read: one entry on each line between the two tags", () => {
    const lines = xml.split("\n");
    expect(lines[0]).toBe('<?xml version="1.0" encoding="UTF-8"?>');
    expect(lines[1]).toBe('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(lines.slice(2, -2)).toEqual(locs.map((loc) => `  <url><loc>${loc}</loc></url>`));
    expect(lines.slice(-2)).toEqual(["</urlset>", ""]);
  });

  it("the shortest one lists the home page alone", () => {
    expect(Array.from(UP_SITEMAP_LAST_RESORT.matchAll(/<loc>([^<]*)<\/loc>/g), (match) => match[1])).toEqual([UP_ORIGIN]);
    expect(UP_SITEMAP_LAST_RESORT.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset ')).toBe(true);
    expect(UP_SITEMAP_LAST_RESORT.endsWith("</urlset>\n")).toBe(true);
  });
});

describe("United Planet's last resort", () => {
  it("has the shape, and holds the site's name, its description, the line on the Upgrades and the home address", () => {
    expect(shapeProblems(UP_LLMS_LAST_RESORT)).toEqual([]);
    expect(UP_LLMS_LAST_RESORT).toBe(
      `# ${UP_SITE_NAME}\n\n> ${UP_SITE_DESCRIPTION}\n\n${UP_SAMPLES_NOTE}\n\n## ${UP_FILE_SECTIONS.pages}\n\n- [${UP_SITE_NAME}](${UP_ORIGIN})\n`,
    );
    expect(UP_LLMS_LAST_RESORT).not.toContain("ReGen Civics");
  });
});
