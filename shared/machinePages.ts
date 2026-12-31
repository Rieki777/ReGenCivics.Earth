/**
 * The hub pages and feeds a machine-read file lists, with their labels and
 * notes, and the few sentences such a file says in its own voice. A label or
 * a note for such a file is typed here, once.
 *
 * A page listed here stays a route and never becomes a redirect:
 * shared/machinePages.test.ts fails until this list follows the change.
 *
 * Words that belong to another subject stay in their owner module and are
 * imported. The cooperative's sentences live in shared/fund.ts, so a page
 * whose note is one of them names it by key (coopNote) and whoever prints the
 * list fills it in.
 */
import { APPLICATION_TIME_LINE } from "./applicationWindow";
import { CONTRIBUTOR_DOOR } from "./crowdpoolCopy";
import { INTEROP_CIRCLE_TITLE } from "./interopCircle";
import { LIVE_PAUSE_NOTICE, LIVE_SERIES_LABEL } from "./livePause";
import { FEDERATION_FEED_PATH, NETWORK_GAMES_FEED_PATH } from "./networkRegistry";
import { VILLAGE_OS_HEAD, VILLAGE_OS_OFFER, VILLAGE_OS_PATH, servedLines } from "./villageOsOffer";

// ── Sentences the file says in its own voice ─────────────────────────────────

/**
 * How old a reading of live state may be when a file is written from it, at
 * the most. The date line states this bound in words, and
 * shared/machinePages.test.ts holds it to the two holds behind the facts.
 */
export const LIVE_READ_WITHIN_MS = 5 * 60 * 1000;

/**
 * The line that dates a generated file. `day` is the UTC day of the render,
 * as YYYY-MM-DD. The second sentence is for a file whose live statements were
 * all read: it tells a reader which lines came from the site's settings, and
 * how fresh that reading was at the most.
 */
export function fileWrittenLine(day: string, readLive = false): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new RangeError("fileWrittenLine needs a day as YYYY-MM-DD");
  const wrote = `The server wrote this file on ${day} (UTC).`;
  return readLive ? `${wrote} It read the pause settings and the campaign list no more than five minutes before.` : wrote;
}

/** Opens the list of numbers the metrics table has published. Printed only when there is one. */
export const NUMBERS_LEAD = "Published numbers:";

/** The first sentence of the crawler words for /connect (server/_core/crawler-content.ts reads it from here). */
export const CONNECT_NOTE =
  "A short form that routes a person to the right part of ReGen Civics, so what follows is relevant to them.";

/** What the crowdpool data contract number is, for the link that serves it. The number comes from shared/hubContract.ts. */
export function contractNote(version: number): string {
  return `Version ${version} today. One number for the public campaign data a village reads from this site. It rises when the meaning of a field changes.`;
}

/**
 * A copy of each page's own description, the one the server sends in that
 * page's head. The route table in server/_core/vite.ts holds the same words,
 * and a test finds each one there, whole.
 *
 * The words served for /map open with its description, under the label
 * HUB_PAGES gives the page (server/_core/crawler-map.ts).
 */
export const PAGE_DESCRIPTIONS = {
  "/land": "Regenerative land projects healing soils, communities, and bioregions.",
  "/map": "Explore a living map of regenerative land projects and organizations across the globe.",
  "/seasons":
    "The ReGen Civics year turns through four seasons: land projects design their games in winter, crowdpool in spring, build on the land in summer, and rest in fall.",
  "/schedule": "ReGen Civics community sessions: the dates of any ahead, and recordings of past ones, free to watch.",
  "/governance": "Voice-based governance rooted in land and contribution. How ReGen Civics makes decisions, and who has a say.",
  "/assembly":
    "The Game's community-governed space. Raise proposals, signal where you stand, and help decide what advances to an on-chain vote. Home of the Evolution Engine.",
  "/tools": "Every tool the ReGenerative Renaissance needs. Software, hardware, governance, currency, food systems.",
  "/network": "Land projects running their own coordination game, built with ReGen Civics and owned outright by the project.",
  "/team": "The people behind ReGen Civics. Community builders, developers, land stewards, and movement catalysts.",
} as const;

// ── Pages ────────────────────────────────────────────────────────────────────

export const HUB_SECTION_TITLES = {
  pages: "Pages",
  integrators: "For integrators",
  learn: "Learn",
  community: "Community",
  games: "Games in the network",
  related: "Related sites",
  optional: "Optional",
} as const;

export type HubPage = {
  /** Which list of the file the page sits in. */
  section: "pages" | "integrators" | "learn" | "optional";
  /** A route of this site (shared/appRoutes.ts), and no redirect. */
  path: string;
  label: string;
  /** Printed after the link. */
  note?: string;
  /** A sentence of COOP (shared/fund.ts) by its key, printed as the note. */
  coopNote?: "tokensNote";
};

const OFFER = VILLAGE_OS_OFFER;

/**
 * One way to get Village OS, in its card's own words: the title, the tag, and
 * the blurb when the words served for /village-os carry it (servedLines in
 * shared/villageOsOffer.ts). A blurb held back there is held back here.
 */
function offerDoorLine(card: { title: string; tag: string; blurb: string }): string {
  return [`${card.title}: ${card.tag}.`, ...servedLines([card.blurb])].join(" ");
}

/** What a game comes with and the two ways to get one, in the offer's own words. */
export const VILLAGE_OS_NOTE = [
  `${OFFER.standardLabel} ${OFFER.standardModules.map((part) => part.name).join(", ")}.`,
  offerDoorLine(OFFER.self),
  offerDoorLine(OFFER.hosted),
].join(" ");

/** The custom build at a glance, and who it is for, in the offer's own words. */
export const CUSTOM_GAMES_NOTE = [`${OFFER.custom.priceBadge}.`, ...servedLines([OFFER.custom.lines[0]])].join(" ");

/**
 * The cooperative's pages. Every label and note beside them is a COOP string
 * (shared/fund.ts), so this list holds their addresses and nothing else.
 */
export const COOP_PAGES = {
  fund: "/fund",
  treasury: "/opportunity",
  letter: "/loi",
  interest: "/loi?path=interest",
} as const;

/**
 * Every other hub page a machine file links, in the order it prints them.
 * The Circle's note follows its pause switch, so whoever prints the list
 * writes it.
 */
export const HUB_PAGES: readonly HubPage[] = [
  { section: "pages", path: "/", label: "Home" },
  { section: "pages", path: "/connect", label: "Write to us", note: CONNECT_NOTE },
  { section: "pages", path: "/game", label: "The Infinite Game" },
  { section: "pages", path: "/quest", label: "Quests" },
  { section: "pages", path: "/bounties", label: "Bounties" },
  { section: "pages", path: "/season2", label: "Season 2" },
  { section: "pages", path: "/apply", label: "Apply as a land project", note: APPLICATION_TIME_LINE },
  { section: "pages", path: "/land", label: "Land projects", note: PAGE_DESCRIPTIONS["/land"] },
  { section: "pages", path: "/map", label: "Regenerative Land Map", note: PAGE_DESCRIPTIONS["/map"] },
  { section: "pages", path: "/seasons", label: "The ReGen Civics Year", note: PAGE_DESCRIPTIONS["/seasons"] },
  { section: "pages", path: "/schedule", label: "Schedule", note: PAGE_DESCRIPTIONS["/schedule"] },
  { section: "pages", path: LIVE_PAUSE_NOTICE.recordingsHref, label: LIVE_PAUSE_NOTICE.recordingsLabel },
  { section: "pages", path: "/crowd-pooling", label: CONTRIBUTOR_DOOR.heading },
  { section: "pages", path: "/campaigns", label: "Campaigns" },
  { section: "pages", path: "/community", label: "Community forum" },
  { section: "pages", path: "/governance", label: "Governance", note: PAGE_DESCRIPTIONS["/governance"] },
  { section: "pages", path: "/assembly", label: "Assembly", note: PAGE_DESCRIPTIONS["/assembly"] },
  { section: "pages", path: "/ally", label: "Alliance partners" },
  { section: "pages", path: "/custom-games", label: "Custom games", note: CUSTOM_GAMES_NOTE },
  { section: "pages", path: "/tools", label: "Tools Library", note: PAGE_DESCRIPTIONS["/tools"] },
  { section: "pages", path: "/ship", label: "The ReGen Ship" },
  { section: "pages", path: "/network", label: "The network of games", note: PAGE_DESCRIPTIONS["/network"] },
  { section: "pages", path: "/team", label: "Team", note: PAGE_DESCRIPTIONS["/team"] },
  { section: "pages", path: "/glossary", label: "Glossary" },
  { section: "pages", path: "/tokenomics", label: "Tokenomics", coopNote: "tokensNote" },
  { section: "integrators", path: VILLAGE_OS_PATH, label: VILLAGE_OS_HEAD.name, note: VILLAGE_OS_NOTE },
  { section: "integrators", path: OFFER.tools.integrateHref, label: INTEROP_CIRCLE_TITLE },
  { section: "learn", path: "/learn", label: "Learn" },
  { section: "optional", path: "/blog", label: "Blog" },
];

// ── Feeds ────────────────────────────────────────────────────────────────────

/**
 * The feeds and files a machine file links, each with the label it prints.
 * A calendar is for a series whose pause switch reads off, and the one
 * calendar of every session for the day all three read off.
 */
export const FEED_LINKS = {
  projects: { path: FEDERATION_FEED_PATH, label: "Land projects, as JSON" },
  networkGames: { path: NETWORK_GAMES_FEED_PATH, label: "Network of games, as JSON" },
  contract: { path: "/api/trpc/meta.contract", label: "Crowdpool data contract version, as JSON" },
  blogFeed: { path: "/feed.xml", label: "Blog feed, as RSS" },
  sitemap: { path: "/sitemap.xml", label: "Sitemap" },
  calendars: {
    season2: { path: "/calendar/season2.ics", label: `${LIVE_SERIES_LABEL.season2} calendar` },
    open_access: { path: "/calendar/open-access.ics", label: `${LIVE_SERIES_LABEL.open_access} calendar` },
    circle: { path: "/calendar/interop-circle.ics", label: `${INTEROP_CIRCLE_TITLE} calendar` },
    all: { path: "/calendar/all.ics", label: "Every session, one calendar" },
  },
  /** Labels for the Village OS addresses. The addresses come from the offer page's own switch. */
  villageOs: {
    repo: "Village OS source code",
    setupPrompt: "Village OS setup guide",
    guide: "Village OS step-by-step guide",
    starterKit: "Village OS starter kit",
  },
} as const;

// ── Rules for what is listed ─────────────────────────────────────────────────

/**
 * Listed pages that carry no words yet for a reader without JavaScript. A
 * page that has gained words leaves this list.
 */
export const NO_WORDS_YET: readonly string[] = ["/recordings", "/blog", "/interop-sessions"];

/** A post whose address holds one of these words is left out of a machine file until its address changes. */
export const HELD_SLUG_WORDS: readonly string[] = ["invest"];

/** Reads a slug with its hyphens as spaces, and holds it back when it contains a held word. */
export function isHeldSlug(slug: string): boolean {
  const words = String(slug).toLowerCase().replace(/-/g, " ");
  return HELD_SLUG_WORDS.some((word) => words.includes(word));
}
