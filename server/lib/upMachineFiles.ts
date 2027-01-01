/**
 * United Planet's own llms.txt, robots.txt and sitemap.xml, as pure functions.
 *
 * Every word is United Planet's own, read from the modules its pages read:
 * titles and descriptions through upPageMeta(), the 2027 games from
 * shared/upGame.ts, and the footer's and the games page's sentences from
 * shared/upPageWords.ts. Words an editor changed are passed in, so the file says
 * what the pages say. Nothing here reads a file, a database, a request or the
 * clock.
 *
 * What the three files keep, each point held by server/upMachineFiles.test.ts:
 * - Public pages only. A page for one person is in none of them, and neither
 *   is an Upgrade.
 * - A Council's page is in the sitemap, and llms.txt leaves it out.
 * - The one line that names ReGen Civics is the footer's own.
 * - No email address is printed.
 * - robots.txt closes nothing. A page for one person says noindex in its own
 *   head, and a crawler that is kept out of a page never reads that.
 * - Each address is the one the page itself names as its own.
 */
import { UP_GAMES_2027, UP_LEAGUE_KEYS, UP_LINKS, UP_QUEST_SLUGS } from "@shared/upGame";
import {
  UP_FILE_SECTIONS,
  UP_SAMPLES_NOTE,
  UP_SITE_DESCRIPTION,
  UP_SITE_NAME,
  isUpPage,
  upPageIsPersonal,
  upPageMeta,
} from "@shared/upMeta";
import { pageWord } from "@shared/upPageWords";
import { UP_NAV, UP_ORIGIN } from "@shared/upRoutes";
import { gameInWords, NO_UP_WORDS, type UpWords } from "@shared/upWords";
import { formatDateRange } from "../../client/src/pages/up/upMarks";
import { oneLine, renderLlmsModel, type LlmsBlock, type LlmsLink, type LlmsModel, type LlmsSection } from "./llmsShape";

// ── Which pages ──────────────────────────────────────────────────────────────

const HOME = "/";
const navPaths = (): string[] => UP_NAV.map((entry) => entry.href);
const leaguePaths = (): string[] => UP_LEAGUE_KEYS.map((key) => `/leagues/${key}`);
const questPaths = (): string[] => UP_QUEST_SLUGS.map((slug) => `/quests/${slug}`);
const councilPaths = (): string[] => UP_QUEST_SLUGS.map((slug) => `/quests/${slug}/council`);

/** A page anyone may read: a real page, and no page for one person. An Upgrade is never listed. */
const isPublic = (path: string): boolean => isUpPage(path) && !upPageIsPersonal(path) && !path.startsWith("/upgrades/");

/**
 * Every public United Planet page path, each once: the home page, the pages
 * of the nav, the Leagues, the Quests and their Councils.
 */
export function upPublicPaths(): string[] {
  const paths = [HOME, ...navPaths(), ...leaguePaths(), ...questPaths(), ...councilPaths()];
  return Array.from(new Set(paths)).filter(isPublic);
}

/** A page's address as the page itself names it: the site's own for the home page, and the path after it for any other. */
const addressOf = (path: string): string => (path === HOME ? UP_ORIGIN : `${UP_ORIGIN}${path}`);

// ── llms.txt ─────────────────────────────────────────────────────────────────

/**
 * A page under its own heading, with its own description as the note. A
 * description that opens with a copy of the heading starts after it. A page
 * that is not public, or has no heading left, lists nothing.
 */
function pageLink(path: string, words: UpWords, withNote = true): LlmsLink[] {
  if (!isPublic(path)) return [];
  const meta = upPageMeta(path, null, words);
  const label = oneLine(meta.heading);
  if (!label) return [];
  const described = oneLine(meta.description);
  const note = described.startsWith(`${label}: `) ? described.slice(label.length + 2) : described;
  return [withNote && note ? { label, url: addressOf(path), note } : { label, url: addressOf(path) }];
}

/** One line for each 2027 game, as the games page's own words for a reader without JavaScript give it. */
function gameLines(words: UpWords): string[] {
  return UP_GAMES_2027.map((game) => gameInWords(game, words)).map((game) =>
    oneLine(`${game.title}: ${game.place}, ${formatDateRange(game.start, game.end)}.${game.note ? ` ${game.note}` : ""}`),
  ).filter(Boolean);
}

/** An address's own host name: a label that adds no word. */
const hostLabel = (address: string): string => new URL(address).hostname.replace(/^www\./, "");

/** United Planet's own sites, and the games page's own button between them. */
function elsewhereLinks(words: UpWords): LlmsLink[] {
  return [
    { label: hostLabel(UP_LINKS.game), url: UP_LINKS.game },
    { label: oneLine(pageWord("page.games.apply", words)), url: UP_LINKS.apply },
    { label: hostLabel(UP_LINKS.nation), url: UP_LINKS.nation },
  ];
}

/** `words` are the ones United Planet's editors changed. Without them the file reads the words in the code. */
export function upLlmsModel(words: UpWords = NO_UP_WORDS): LlmsModel {
  const home = upPageMeta(HOME, null, words);
  const body: LlmsBlock[] = [
    { kind: "p", text: UP_SAMPLES_NOTE },
    { kind: "p", text: oneLine(pageWord("page.footer.gift", words)) },
    { kind: "p", text: oneLine(pageWord("page.footer.note", words)) },
    { kind: "list", lead: `${oneLine(upPageMeta("/games", null, words).heading)}:`, items: gameLines(words), after: oneLine(pageWord("page.games.dates", words)) },
  ];
  const sections: LlmsSection[] = [
    // The home page's description is the summary above, so its link carries no note.
    { title: UP_FILE_SECTIONS.pages, links: [...pageLink(HOME, words, false), ...navPaths().flatMap((path) => pageLink(path, words))] },
    { title: UP_FILE_SECTIONS.leagues, links: leaguePaths().flatMap((path) => pageLink(path, words)) },
    { title: UP_FILE_SECTIONS.quests, links: questPaths().flatMap((path) => pageLink(path, words)) },
    { title: UP_FILE_SECTIONS.elsewhere, links: elsewhereLinks(words) },
  ];
  return { title: oneLine(home.title), summary: oneLine(home.description), body, sections };
}

export function renderUpLlms(words: UpWords = NO_UP_WORDS): string {
  return renderLlmsModel(upLlmsModel(words));
}

/**
 * The shortest true file: the site's name, its description with the line on
 * the Upgrades that goes beside it, and the home link. Built once when this
 * module loads, from constants only, so it is there to send whatever a render
 * does.
 */
export const UP_LLMS_LAST_RESORT: string = renderLlmsModel({
  title: UP_SITE_NAME,
  summary: UP_SITE_DESCRIPTION,
  body: [{ kind: "p", text: UP_SAMPLES_NOTE }],
  sections: [{ title: UP_FILE_SECTIONS.pages, links: [{ label: UP_SITE_NAME, url: UP_ORIGIN }] }],
});

// ── robots.txt ───────────────────────────────────────────────────────────────

const UP_ROBOTS = ["User-agent: *", "Allow: /", "", `Sitemap: ${UP_ORIGIN}/sitemap.xml`, ""].join("\n");

/** One group for every crawler, nothing closed, and this site's own sitemap. */
export function renderUpRobots(): string {
  return UP_ROBOTS;
}

// ── sitemap.xml ──────────────────────────────────────────────────────────────

const xmlText = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** One entry for each address, with no date: no page here has a real date of change to give. */
function sitemapOf(addresses: readonly string[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...addresses.map((address) => `  <url><loc>${xmlText(address)}</loc></url>`),
    "</urlset>",
    "",
  ].join("\n");
}

export function renderUpSitemap(): string {
  return sitemapOf(upPublicPaths().map(addressOf));
}

/** The shortest true sitemap: the home page. Built once when this module loads. */
export const UP_SITEMAP_LAST_RESORT: string = sitemapOf([UP_ORIGIN]);
