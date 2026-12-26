/**
 * The hub's llms.txt, as a pure function of live state and the clock.
 *
 * Every sentence comes from the module that owns its subject, and live state
 * is passed in (server/lib/liveFacts.ts). Nothing here reads a file, a
 * database or a request, so the same facts on the same day always give the
 * same text.
 *
 * What the text keeps, each point held by server/llmsHub.test.ts:
 * - No sentence says a series runs. A paused series gets the site's own pause
 *   words. A series whose switch reads off gets its calendar link.
 * - A part of the live state that is unknown writes no sentence that depends
 *   on it.
 * - Every sentence about the cooperative is a COOP string (shared/fund.ts),
 *   whole, and COOP.notAnOffer appears once.
 * - Crowdpooling's binding wording is printed whole, while every public
 *   campaign is an example, or not at all. Its sentence on where money goes
 *   is a constant of its own and is printed in every state.
 * - A number is printed only when the metrics table has published it.
 * - No email address is printed. The form at /connect is the way in.
 * - Learn articles and blog posts are listed by title, with no summary.
 * - What a reader that stops early must not miss sits above the first H2:
 *   the date line, Village OS by its full name, the pause words, the
 *   applications line, crowdpooling and the cooperative's status.
 */
import { blogPosts } from "../../client/src/data/blogPosts";
import { APPLY_ANYTIME_LINE, applicationCopy, intakeStatus } from "@shared/applicationWindow";
import { COMMUNITY_PLACES } from "@shared/communityLinks";
import { CROWDPOOLING_WORDING, GALLERY, MONEY_ROUTE_LINE } from "@shared/crowdpoolCopy";
import { CHURCH_LABEL, FOUNDER, ORG } from "@shared/entities";
import { COOP } from "@shared/fund";
import { HUB_CONTRACT } from "@shared/hubContract";
import { INTEROP_PAUSED_NOTICE } from "@shared/interopCircle";
import { LEARN_ARTICLES } from "@shared/learnContent";
import { LIVE_PAUSE_NOTICE, LIVE_PAUSE_ONE } from "@shared/livePause";
import {
  COOP_PAGES,
  FEED_LINKS,
  HUB_PAGES,
  HUB_SECTION_TITLES,
  NUMBERS_LEAD,
  contractNote,
  fileWrittenLine,
  isHeldSlug,
  type HubPage,
} from "@shared/machinePages";
import { NETWORK_GAMES_FEED_DESCRIPTION, listedGames } from "@shared/networkRegistry";
import { absoluteSiteUrl } from "@shared/siteContext";
import { NEEDS_SECTION, SITE_DESCRIPTION } from "@shared/siteCopy";
import { UP_GIFT_NOTE, upPageMeta } from "@shared/upMeta";
import { UP_ORIGIN } from "@shared/upRoutes";
import { CORE_SITE_URL, VILLAGE_OS_OFFER, VILLAGE_OS_PATH, VILLAGE_OS_SENTENCE } from "@shared/villageOsOffer";
import {
  isFullyKnown,
  type CampaignFacts,
  type CircleFacts,
  type LiveFacts,
  type PublishedNumber,
  type SeriesFacts,
  type VillageOsLinks,
} from "./liveFacts";
import { oneLine, renderLlmsModel, type LlmsBlock, type LlmsLink, type LlmsModel, type LlmsSection } from "./llmsShape";

export type HubLlmsOptions = {
  /** False on the church's host: the link to a person's own site is left out. Default true. */
  namesPeople?: boolean;
};

// ── Small helpers ────────────────────────────────────────────────────────────

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** An https address that can sit inside a Markdown link. */
const LINKABLE = /^https:\/\/[^\s()<>[\]]+$/;

/** The UTC day of the render. A date that is no date throws here. */
function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

function link(label: string, url: string, note?: string): LlmsLink {
  return note ? { label, url, note } : { label, url };
}

/** A link whose label is a title from a list of content. A title with nothing left in it lists nothing. */
function titled(title: unknown, url: string, note?: string): LlmsLink[] {
  const label = oneLine(title);
  return label && LINKABLE.test(url) ? [link(label, url, note)] : [];
}

/** An address's own host name, less a leading "www.": a label that adds no word. */
function hostLabel(address: string): string {
  return new URL(address).hostname.replace(/^www\./, "");
}

/** One of our own addresses without its scheme: a label that adds no word. */
function bareAddress(address: string): string {
  return address.replace(/^https:\/\//, "");
}

function pageLink(page: HubPage): LlmsLink {
  return link(page.label, absoluteSiteUrl(page.path), page.coopNote ? COOP[page.coopNote] : page.note);
}

const pagesOf = (section: HubPage["section"]) => HUB_PAGES.filter((page) => page.section === section);

// A part that is missing or malformed reads as unknown, the same as one that was not read.
const NOT_READ = { known: false } as const;
const seriesOf = (facts: LiveFacts): SeriesFacts => (facts?.series?.known === true ? facts.series : NOT_READ);
const circleOf = (facts: LiveFacts): CircleFacts => (facts?.circle?.known === true ? facts.circle : NOT_READ);
const campaignsOf = (facts: LiveFacts): CampaignFacts => (facts?.campaigns?.known === true ? facts.campaigns : NOT_READ);

// ── The prose above the first H2 ─────────────────────────────────────────────

/**
 * Which series are on pause. The shared heading speaks for all three, so it is
 * printed only when all three are known to be paused. Otherwise Season 2 and
 * the Open Access calls each get their own sentence, and the Circle's words
 * sit on its link. With no answer for those two, nothing is written.
 */
function pauseLine(series: SeriesFacts, circle: CircleFacts): string | null {
  if (!series.known) return null;
  if (series.season2Paused && series.openAccessPaused && circle.known && circle.paused) return `${LIVE_PAUSE_NOTICE.heading}.`;
  const lines: string[] = [];
  if (series.season2Paused) lines.push(LIVE_PAUSE_ONE.season2);
  if (series.openAccessPaused) lines.push(LIVE_PAUSE_ONE.open_access);
  return lines.length ? lines.join(" ") : null;
}

/**
 * Where applications stand at the moment of the render. The promise about the
 * next dates is made only while applications roll and Season 2 is known to be
 * on pause.
 */
function applicationsLine(series: SeriesFacts, now: Date): string {
  const status = intakeStatus(now);
  const copy = applicationCopy(status);
  if (!status.reviewing) return `${copy.closedLine} ${APPLY_ANYTIME_LINE}`;
  const season2Paused = series.known && series.season2Paused;
  return status.rolling && season2Paused ? `${copy.openLine} ${LIVE_PAUSE_NOTICE.ifAccepted}` : copy.openLine;
}

/**
 * Crowdpooling. Its binding wording says the campaigns shown are examples,
 * which holds only while every public campaign is one, so it is printed whole
 * in that state and not at all in any other. Where money goes is said in every
 * state. With real campaigns and examples side by side, the gallery's own
 * line says which ones are examples.
 */
function crowdpoolingLine(campaigns: CampaignFacts): string {
  if (campaigns.known && campaigns.examples && !campaigns.real) return CROWDPOOLING_WORDING;
  if (campaigns.known && campaigns.examples && campaigns.real) {
    return `${MONEY_ROUTE_LINE} ${GALLERY.examplesHeading}: ${GALLERY.examplesCaption}`;
  }
  return MONEY_ROUTE_LINE;
}

/** The published numbers, label first. A row with no label or no value is left out. */
function numberItems(facts: LiveFacts): string[] {
  const rows: ReadonlyArray<PublishedNumber | null | undefined> = Array.isArray(facts?.numbers) ? facts.numbers : [];
  const items: string[] = [];
  for (const row of rows) {
    if (!row) continue;
    const label = oneLine(row.label);
    const display = oneLine(row.display);
    if (!label || !display) continue;
    const asOf = typeof row.asOf === "string" && ISO_DAY.test(row.asOf) ? ` (as of ${row.asOf})` : "";
    items.push(`${label}: ${display}${asOf}`);
  }
  return items;
}

/** The paragraphs above the first H2. Exported so anything else that tells a machine about us can say the same sentences. */
export function hubProse(facts: LiveFacts, now: Date): LlmsBlock[] {
  const series = seriesOf(facts);
  const blocks: LlmsBlock[] = [
    { kind: "p", text: fileWrittenLine(utcDay(now), isFullyKnown(facts)) },
    { kind: "p", text: VILLAGE_OS_SENTENCE },
  ];
  const paused = pauseLine(series, circleOf(facts));
  if (paused) blocks.push({ kind: "p", text: paused });
  blocks.push(
    { kind: "p", text: applicationsLine(series, now) },
    { kind: "p", text: crowdpoolingLine(campaignsOf(facts)) },
    { kind: "p", text: `${COOP.statementShort} ${COOP.notAnOffer}` },
    { kind: "p", text: `${NEEDS_SECTION.heading}. ${NEEDS_SECTION.body}` },
    { kind: "p", text: COOP.entities },
  );
  // Last in the prose, so a long list cannot push any line above it down.
  const numbers = numberItems(facts);
  if (numbers.length) blocks.push({ kind: "list", lead: NUMBERS_LEAD, items: numbers });
  return blocks;
}

// ── The link sections ────────────────────────────────────────────────────────

/** The offer's own note on how to use the setup guide, for the link to it. */
const SETUP_GUIDE_NOTE: string = VILLAGE_OS_OFFER.self.lines[1];

/**
 * The addresses the offer page's own switch opens. The page shows the other
 * three only beside the code link, so without that one none is listed.
 */
function villageOsCodeLinks(villageOs: VillageOsLinks): LlmsLink[] {
  const repo = villageOs?.repoUrl;
  if (typeof repo !== "string" || !LINKABLE.test(repo)) return [];
  const labels = FEED_LINKS.villageOs;
  const rows: Array<[label: string, url: string | null | undefined, note?: string]> = [
    [labels.repo, repo],
    [labels.setupPrompt, villageOs.setupPromptUrl, SETUP_GUIDE_NOTE],
    [labels.guide, villageOs.guideUrl],
    [labels.starterKit, villageOs.starterKitUrl],
  ];
  return rows.flatMap(([label, url, note]) => (typeof url === "string" && LINKABLE.test(url) ? [link(label, url, note)] : []));
}

/** The first sentence of the Circle's pause notice. The rest speaks to people who were signed up. */
const CIRCLE_ON_A_BREAK = (() => {
  const end = INTEROP_PAUSED_NOTICE.indexOf(".");
  return end < 0 ? INTEROP_PAUSED_NOTICE : INTEROP_PAUSED_NOTICE.slice(0, end + 1);
})();

/** What the interoperability sessions are for, and the pause words after it while the Circle is paused. */
function circleNote(circle: CircleFacts): string | undefined {
  if (!circle.known) return undefined;
  const what = VILLAGE_OS_OFFER.tools.integrateBody;
  return circle.paused ? `${what} ${CIRCLE_ON_A_BREAK}` : what;
}

/**
 * A calendar is listed for a series whose switch is known to read off, and
 * the one calendar of every session only when all three do.
 */
function calendarLinks(series: SeriesFacts, circle: CircleFacts): LlmsLink[] {
  const calendars = FEED_LINKS.calendars;
  const listed: Array<{ path: string; label: string }> = [];
  if (series.known && !series.season2Paused) listed.push(calendars.season2);
  if (series.known && !series.openAccessPaused) listed.push(calendars.open_access);
  if (circle.known && !circle.paused) listed.push(calendars.circle);
  if (listed.length === 3) listed.push(calendars.all);
  return listed.map((calendar) => link(calendar.label, absoluteSiteUrl(calendar.path)));
}

function integratorLinks(facts: LiveFacts): LlmsLink[] {
  const circle = circleOf(facts);
  const links: LlmsLink[] = [];
  for (const page of pagesOf("integrators")) {
    if (page.path === VILLAGE_OS_OFFER.tools.integrateHref) {
      links.push(link(page.label, absoluteSiteUrl(page.path), circleNote(circle)));
      continue;
    }
    links.push(pageLink(page));
    if (page.path === VILLAGE_OS_PATH) links.push(...villageOsCodeLinks(facts?.villageOs));
  }
  const feeds = FEED_LINKS;
  links.push(
    link(feeds.networkGames.label, absoluteSiteUrl(feeds.networkGames.path), NETWORK_GAMES_FEED_DESCRIPTION),
    link(feeds.contract.label, absoluteSiteUrl(feeds.contract.path), contractNote(HUB_CONTRACT.crowdpool)),
    link(feeds.blogFeed.label, absoluteSiteUrl(feeds.blogFeed.path)),
    link(feeds.sitemap.label, absoluteSiteUrl(feeds.sitemap.path)),
    ...calendarLinks(seriesOf(facts), circle),
  );
  return links;
}

/**
 * The cooperative's own pages. Two labels are built from COOP's name, status
 * and treasury label, as the pages' own titles are. The other two links carry
 * their own address as the label. Every note is a COOP sentence, whole.
 */
function cooperativeLinks(): LlmsLink[] {
  const letter = absoluteSiteUrl(COOP_PAGES.letter);
  const interest = absoluteSiteUrl(COOP_PAGES.interest);
  return [
    link(`${COOP.name}: ${COOP.statusLabel}`, absoluteSiteUrl(COOP_PAGES.fund), COOP.launch),
    link(`The ${COOP.treasuryLabel}`, absoluteSiteUrl(COOP_PAGES.treasury), COOP.whereItStands),
    link(bareAddress(letter), letter, COOP.loiPromise),
    link(bareAddress(interest), interest, COOP.interestPromise),
  ];
}

function learnLinks(): LlmsLink[] {
  return [
    ...pagesOf("learn").map(pageLink),
    ...LEARN_ARTICLES.flatMap((article) => titled(article.title, absoluteSiteUrl(`/learn/${article.slug}`))),
  ];
}

/** Preferred places first, each under its own host name. */
function communityLinks(): LlmsLink[] {
  return COMMUNITY_PLACES.filter((address) => LINKABLE.test(address)).map((address) => link(hostLabel(address), address));
}

/** Name and address, and no more: each game speaks for itself at its own address. */
function gameLinks(): LlmsLink[] {
  return listedGames().flatMap((game) => titled(game.name, game.url));
}

/**
 * United Planet's site under its own name, with the tail of its footer's own
 * sentence. The church under the words COOP.entities opens with. A person's
 * own site under its host name, and not at all where no person is named.
 */
function relatedLinks(opts: HubLlmsOptions): LlmsLink[] {
  const links = [...titled(upPageMeta("/").title, UP_ORIGIN, UP_GIFT_NOTE), link(CHURCH_LABEL, CORE_SITE_URL)];
  if (opts.namesPeople !== false) links.push(link(hostLabel(FOUNDER.site), FOUNDER.site));
  return links;
}

/** The blog, by title. A post whose address holds a held word waits until its address changes. */
function optionalLinks(): LlmsLink[] {
  return [
    ...pagesOf("optional").map(pageLink),
    ...blogPosts
      .filter((post) => !isHeldSlug(post.slug))
      .flatMap((post) => titled(post.title, absoluteSiteUrl(`/blog/${post.slug}`))),
  ];
}

// ── The file ─────────────────────────────────────────────────────────────────

export function hubLlmsModel(facts: LiveFacts, now: Date, opts: HubLlmsOptions = {}): LlmsModel {
  const sections: LlmsSection[] = [
    { title: HUB_SECTION_TITLES.pages, links: pagesOf("pages").map(pageLink) },
    { title: HUB_SECTION_TITLES.integrators, links: integratorLinks(facts) },
    { title: COOP.name, links: cooperativeLinks() },
    { title: HUB_SECTION_TITLES.learn, links: learnLinks() },
    { title: HUB_SECTION_TITLES.community, links: communityLinks() },
    { title: HUB_SECTION_TITLES.games, links: gameLinks() },
    { title: HUB_SECTION_TITLES.related, links: relatedLinks(opts) },
    { title: HUB_SECTION_TITLES.optional, links: optionalLinks() },
  ];
  return { title: ORG.name, summary: SITE_DESCRIPTION, body: hubProse(facts, now), sections };
}

export function renderHubLlms(facts: LiveFacts, now: Date, opts: HubLlmsOptions = {}): string {
  return renderLlmsModel(hubLlmsModel(facts, now, opts));
}

/**
 * The shortest true file: the name, the one-line description and the home
 * link. Built once when this module loads, from constants only, so it is
 * there to send whatever a render does.
 */
export const HUB_LLMS_LAST_RESORT: string = renderLlmsModel({
  title: ORG.name,
  summary: SITE_DESCRIPTION,
  body: [],
  sections: [{ title: HUB_SECTION_TITLES.pages, links: HUB_PAGES.filter((page) => page.path === "/").map(pageLink) }],
});
