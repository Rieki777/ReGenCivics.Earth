/**
 * The hub's llms.txt (server/lib/llmsHub.ts): every state it can be in,
 * rendered once and read by every test below. Pure: no database, no network.
 * Other server files are read as text, never run.
 *
 * "Matrix" is every reading of the two series (the four paused and running
 * combinations, and no answer) crossed with the Circle's switch (paused,
 * running, not read), seven campaign states, four dates, numbers and none, the
 * code link on and off, and both kinds of host.
 *
 * "Our own words" are the file's words without what it quotes whole from
 * another owner: Learn and blog titles, United Planet's name and words, and
 * the strings of shared/fund.ts and shared/crowdpoolCopy.ts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { blogPosts } from "../client/src/data/blogPosts";
import { matchesAppRoute } from "@shared/appRoutes";
import { ACCEPTANCE_LINE, APPLY_ANYTIME_LINE, FOLLOW_ALONG_LINE, applicationCopy, intakeStatus } from "@shared/applicationWindow";
import { COMMUNITY_PLACES } from "@shared/communityLinks";
import { CONTRIBUTOR_DOOR, CROWDPOOLING_WORDING, GALLERY, MONEY_ROUTE_LINE } from "@shared/crowdpoolCopy";
import { CHURCH_LABEL, FOUNDER, ORG } from "@shared/entities";
import { COOP } from "@shared/fund";
import { HUB_CONTRACT } from "@shared/hubContract";
import { INTEROP_CIRCLE_TITLE, INTEROP_PAUSED_NOTICE } from "@shared/interopCircle";
import { LEARN_ARTICLES, LEARN_SLUGS } from "@shared/learnContent";
import { LIVE_PAUSE_NOTICE, LIVE_PAUSE_ONE } from "@shared/livePause";
import {
  COOP_PAGES,
  FEED_LINKS,
  HUB_PAGES,
  HUB_SECTION_TITLES,
  NO_WORDS_YET,
  NUMBERS_LEAD,
  VILLAGE_OS_NOTE,
  contractNote,
  fileWrittenLine,
  isHeldSlug,
} from "@shared/machinePages";
import { FEDERATION_FEED_PATH, NETWORK_GAMES_FEED_DESCRIPTION, listedGames } from "@shared/networkRegistry";
import { redirectFor } from "@shared/redirects";
import { SITE_ORIGIN, absoluteSiteUrl } from "@shared/siteContext";
import { NEEDS_SECTION, SITE_DESCRIPTION } from "@shared/siteCopy";
import { UP_GIFT_NOTE, upPageMeta } from "@shared/upMeta";
import { UP_ORIGIN } from "@shared/upRoutes";
import {
  CORE_SITE_URL,
  VILLAGE_OS_GUIDE_URL,
  VILLAGE_OS_HEAD,
  VILLAGE_OS_HELD_BACK,
  VILLAGE_OS_HOST_PATH,
  VILLAGE_OS_NEEDS_CODE_LINK,
  VILLAGE_OS_OFFER,
  VILLAGE_OS_PATH,
  VILLAGE_OS_RELEASE,
  VILLAGE_OS_REPO_URL,
  VILLAGE_OS_SENTENCE,
  VILLAGE_OS_SETUP_PROMPT_URL,
  VILLAGE_OS_STARTER_KIT_URL,
} from "@shared/villageOsOffer";
// @ts-expect-error plain .mjs module, typed loosely on purpose
import { RETIRED, checkGeneratedText } from "../scripts/check-fund-claims.mjs";
import {
  campaignState,
  isFullyKnown,
  unknownFacts,
  type CampaignFacts,
  type CircleFacts,
  type LiveFacts,
  type PublishedNumber,
  type SeriesFacts,
  type VillageOsLinks,
} from "./lib/liveFacts";
import { HUB_LLMS_LAST_RESORT, hubLlmsModel, hubProse, renderHubLlms } from "./lib/llmsHub";
import { renderLlmsModel } from "./lib/llmsShape";

// Each test reads every rendered state, so a busy machine gets room.
vi.setConfig({ testTimeout: 60_000 });

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

// ── States ───────────────────────────────────────────────────────────────────

const NOW = new Date("2026-12-23T12:00:00Z");
const AFTER_THE_ROLLING_WINDOW = new Date("2027-03-22T12:00:00Z");
const IN_THE_SUMMER_WINDOW = new Date("2027-07-01T12:00:00Z");
const IN_THE_AUTUMN = new Date("2027-10-01T12:00:00Z");
const DATES = [NOW, AFTER_THE_ROLLING_WINDOW, IN_THE_SUMMER_WINDOW, IN_THE_AUTUMN];

const LINKS_OFF: VillageOsLinks = { repoUrl: null, setupPromptUrl: null, guideUrl: null, starterKitUrl: null };
const LINKS_ON: VillageOsLinks = {
  repoUrl: VILLAGE_OS_REPO_URL,
  setupPromptUrl: VILLAGE_OS_SETUP_PROMPT_URL,
  guideUrl: VILLAGE_OS_GUIDE_URL,
  starterKitUrl: VILLAGE_OS_STARTER_KIT_URL,
};

const SERIES_NOT_READ: SeriesFacts = { known: false };
const series = (season2Paused: boolean, openAccessPaused: boolean): SeriesFacts => ({ known: true, season2Paused, openAccessPaused });
const SERIES_STATES: SeriesFacts[] = [SERIES_NOT_READ, series(true, true), series(true, false), series(false, true), series(false, false)];

const CIRCLE_NOT_READ: CircleFacts = { known: false };
const CIRCLE_PAUSED: CircleFacts = { known: true, paused: true };
const CIRCLE_RUNNING: CircleFacts = { known: true, paused: false };
const CIRCLE_STATES: CircleFacts[] = [CIRCLE_NOT_READ, CIRCLE_PAUSED, CIRCLE_RUNNING];

const CAMPAIGNS_NOT_READ: CampaignFacts = { known: false };
const NO_CAMPAIGN: CampaignFacts = { known: true, examples: false, real: false, realOpen: false };
const EXAMPLES_ONLY: CampaignFacts = { known: true, examples: true, real: false, realOpen: false };
const REAL_OPEN: CampaignFacts = { known: true, examples: false, real: true, realOpen: true };
const REAL_OPEN_AND_EXAMPLES: CampaignFacts = { known: true, examples: true, real: true, realOpen: true };
const REAL_COMPLETED: CampaignFacts = { known: true, examples: false, real: true, realOpen: false };
const REAL_COMPLETED_AND_EXAMPLES: CampaignFacts = { known: true, examples: true, real: true, realOpen: false };
const CAMPAIGN_STATES: CampaignFacts[] = [
  CAMPAIGNS_NOT_READ,
  NO_CAMPAIGN,
  EXAMPLES_ONLY,
  REAL_OPEN,
  REAL_OPEN_AND_EXAMPLES,
  REAL_COMPLETED,
  REAL_COMPLETED_AND_EXAMPLES,
];

/** Two rows as the reader hands them on: sorted by key, one with no date. Made up for these tests. */
const TWO_NUMBERS: PublishedNumber[] = [
  { key: "land_projects", label: "Season 2 land projects", display: "14", asOf: null },
  { key: "quests_completed", label: "Quests completed", display: "1,234", asOf: "2026-12-01" },
];

/** The state the site is in on the day these tests were written: everything paused, examples only, no number, code link off. */
const TODAY: LiveFacts = {
  series: series(true, true),
  circle: CIRCLE_PAUSED,
  campaigns: EXAMPLES_ONLY,
  numbers: [],
  villageOs: LINKS_OFF,
};
const state = (over: Partial<LiveFacts>): LiveFacts => ({ ...TODAY, ...over });
const ALL_RUNNING = state({ series: series(false, false), circle: CIRCLE_RUNNING });
const NOTHING_READ = unknownFacts();

type Rendered = { facts: LiveFacts; now: Date; namesPeople: boolean; text: string };

const MATRIX: Rendered[] = [];
for (const seriesFacts of SERIES_STATES) {
  for (const circle of CIRCLE_STATES) {
    for (const campaigns of CAMPAIGN_STATES) {
      for (const numbers of [[], TWO_NUMBERS]) {
        for (const villageOs of [LINKS_OFF, LINKS_ON]) {
          for (const now of DATES) {
            for (const namesPeople of [true, false]) {
              const facts: LiveFacts = { series: seriesFacts, circle, campaigns, numbers, villageOs };
              MATRIX.push({ facts, now, namesPeople, text: renderHubLlms(facts, now, { namesPeople }) });
            }
          }
        }
      }
    }
  }
}

function named(rendered: Rendered): string {
  const { facts, now, namesPeople } = rendered;
  return JSON.stringify({
    series: facts.series,
    circle: facts.circle,
    campaigns: campaignState(facts.campaigns),
    numbers: facts.numbers.length,
    codeLink: facts.villageOs.repoUrl !== null,
    day: now.toISOString().slice(0, 10),
    namesPeople,
  });
}

/** Runs a check over rendered states, and says which state it failed in. */
function inEvery(states: Rendered[], check: (rendered: Rendered) => void): void {
  expect(states.length).toBeGreaterThan(0);
  for (const rendered of states) {
    try {
      check(rendered);
    } catch (err) {
      throw new Error(`${(err as Error).message}\n  in the state ${named(rendered)}`);
    }
  }
}

const hub = (facts: LiveFacts, now: Date = NOW) => renderHubLlms(facts, now);

// ── Reading a rendered file ──────────────────────────────────────────────────

type Link = { label: string; url: string; note: string | null; line: string };
const LINK_LINE = /^- \[([^\]]+)\]\((https:\/\/[^\s()]+)\)(?:: (.+))?$/;

const sectionsCache = new Map<string, Map<string, Link[]>>();
function sectionsOf(text: string): Map<string, Link[]> {
  const held = sectionsCache.get(text);
  if (held) return held;
  const sections = new Map<string, Link[]>();
  sectionsCache.set(text, sections);
  let links: Link[] | null = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("## ")) {
      links = [];
      sections.set(line.slice(3), links);
      continue;
    }
    const match = links ? LINK_LINE.exec(line) : null;
    if (links && match) links.push({ label: match[1], url: match[2], note: match[3] ?? null, line });
  }
  return sections;
}

const linksOf = (text: string): Link[] => Array.from(sectionsOf(text).values()).flat();
const linkTo = (text: string, url: string): Link | undefined => linksOf(text).find((link) => link.url === url);

/** Everything above the first H2, without the blank line before it. */
function headOf(text: string): string {
  const at = text.indexOf("\n\n## ");
  return at < 0 ? text : text.slice(0, at);
}

/** The paragraphs above the first H2: no title, no summary, no list item. */
function proseOf(text: string): string[] {
  return headOf(text)
    .split("\n")
    .filter((line) => line && !line.startsWith("# ") && !line.startsWith("> ") && !line.startsWith("- "));
}

const sentencesOf = (text: string): string[] => text.split(/(?<=[.!?])\s+/).filter(Boolean);
const count = (text: string, part: string): number => text.split(part).length - 1;

/** The date line as a file prints it, in either form. */
const dateLines = (now: Date): string[] => {
  const day = now.toISOString().slice(0, 10);
  return [fileWrittenLine(day, true), fileWrittenLine(day)];
};

// What the file quotes whole from another owner, longest first so a sentence goes before its parts.
const QUOTED_WHOLE: string[] = [
  ...LEARN_ARTICLES.map((article) => article.title),
  ...blogPosts.map((post) => post.title),
  upPageMeta("/").title,
  UP_GIFT_NOTE,
  COOP.statementShort,
  COOP.notAnOffer,
  COOP.entities,
  COOP.launch,
  COOP.whereItStands,
  COOP.loiPromise,
  COOP.interestPromise,
  COOP.tokensNote,
  `${COOP.name}: ${COOP.statusLabel}`,
  `The ${COOP.treasuryLabel}`,
  COOP.name,
  CROWDPOOLING_WORDING,
  MONEY_ROUTE_LINE,
  GALLERY.examplesHeading,
  GALLERY.examplesCaption,
  CONTRIBUTOR_DOOR.heading,
].sort((a, b) => b.length - a.length);

const ADDRESS = /https:\/\/[^\s()]+/g;
const isOurs = (url: string): boolean => url === SITE_ORIGIN || url.startsWith(`${SITE_ORIGIN}/`);
/** One of our own addresses as words: its slashes and hyphens read as spaces. */
const asWords = (url: string): string => url.slice(SITE_ORIGIN.length).replace(/[/-]/g, " ");

const ownWordsCache = new Map<string, string>();
/** Labels, notes and prose, without what is quoted whole and without any address. */
function ownWords(text: string): string {
  const held = ownWordsCache.get(text);
  if (held !== undefined) return held;
  let words = text;
  for (const quoted of QUOTED_WHOLE) words = words.split(quoted).join(" ");
  words = words.replace(ADDRESS, " ");
  ownWordsCache.set(text, words);
  return words;
}

/** Words that tell a reader a session is ahead or follows a rhythm. */
const LIVE_WORDS = /\b(?:weekly|monthly|every week|every month|follow along live|join an open session|next session|upcoming sessions?|sessions run|streams?)\b/i;

/** The first sentence of the Circle's pause notice, and the rest of it. */
const CIRCLE_FIRST = INTEROP_PAUSED_NOTICE.slice(0, INTEROP_PAUSED_NOTICE.indexOf(".") + 1);
const CIRCLE_REST = INTEROP_PAUSED_NOTICE.slice(CIRCLE_FIRST.length).trim();

const CALENDARS = FEED_LINKS.calendars;
const calendar = (which: keyof typeof CALENDARS): string => absoluteSiteUrl(CALENDARS[which].path);
const CIRCLE_PAGE = absoluteSiteUrl(VILLAGE_OS_OFFER.tools.integrateHref);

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

/** What no sentence of ours may say. Kept in this test file: the gate reads source files for the same phrases. */
const NEVER_SAY: Array<[string, RegExp]> = [
  ["that we are a fund", /\bis a fund\b/i],
  ["the Fund, with a capital", /\bthe Fund\b/],
  ["any form of invest", /invest/i],
  ["returns", /\breturns\b/i],
  ["yield", /\byield/i],
  ["the cooperative as formed, open or launched", /\bcooperative (?:is|was|has been|is now) (?:formed|open|launched)\b/i],
  ["that anything accepts money", /\baccepts money\b/i],
  ["a token with a price, a value or a market", /\btokens? (?:price|value|market)\b|\b(?:price|value|market) of (?:a|the|our) tokens?\b/i],
  ["the 2022 programme", /\b2022\b/],
  ["a first cohort", /\bfirst cohort\b/i],
  ["the code as not yet public", /\bnot yet public\b/i],
  ["anything opening soon", /\bsoon\b/i],
];

// ── The matrix itself ────────────────────────────────────────────────────────

describe("the states these tests render", () => {
  it("are every combination of the parts", () => {
    expect(MATRIX.length).toBe(SERIES_STATES.length * CIRCLE_STATES.length * CAMPAIGN_STATES.length * 2 * 2 * DATES.length * 2);
    expect(MATRIX.length).toBe(3360);
    expect(new Set(MATRIX.map((rendered) => rendered.text)).size).toBeGreaterThan(1000);
  });

  it("the same facts on the same day give the same text", () => {
    expect(hub(TODAY)).toBe(hub({ ...TODAY }));
    expect(renderHubLlms(TODAY, NOW)).toBe(renderLlmsModel(hubLlmsModel(TODAY, NOW)));
    expect(hubLlmsModel(TODAY, NOW).body).toEqual(hubProse(TODAY, NOW));
  });

  it("today's file opens as drafted", () => {
    const today = proseOf(hub(TODAY));
    expect(hub(TODAY).split("\n").slice(0, 3)).toEqual([`# ${ORG.name}`, "", `> ${SITE_DESCRIPTION}`]);
    expect(today).toEqual([
      "The server wrote this file on 2026-12-23 (UTC). It read the pause settings and the campaign list no more than five minutes before.",
      VILLAGE_OS_SENTENCE,
      `${LIVE_PAUSE_NOTICE.heading}.`,
      `${applicationCopy(intakeStatus(NOW)).openLine} ${LIVE_PAUSE_NOTICE.ifAccepted}`,
      CROWDPOOLING_WORDING,
      `${COOP.statementShort} ${COOP.notAnOffer}`,
      `${NEEDS_SECTION.heading}. ${NEEDS_SECTION.body}`,
      COOP.entities,
    ]);
  });
});

// ── Sessions ─────────────────────────────────────────────────────────────────

describe("sessions", () => {
  it("all three paused: says so, lists no calendar", () => {
    const text = hub(TODAY);
    expect(proseOf(text)).toContain(`${LIVE_PAUSE_NOTICE.heading}.`);
    expect(linkTo(text, CIRCLE_PAGE)?.note).toBe(`${VILLAGE_OS_OFFER.tools.integrateBody} ${CIRCLE_FIRST}`);
    expect(text).not.toContain(".ics");
    expect(text).not.toContain(LIVE_PAUSE_ONE.season2);
    expect(text).not.toContain(LIVE_PAUSE_ONE.open_access);
    expect(ownWords(text)).not.toMatch(LIVE_WORDS);
  });

  it("Season 2 and the Open Access calls paused, the Circle running", () => {
    const text = hub(state({ circle: CIRCLE_RUNNING }));
    expect(proseOf(text)).toContain(`${LIVE_PAUSE_ONE.season2} ${LIVE_PAUSE_ONE.open_access}`);
    expect(linkTo(text, calendar("circle"))?.label).toBe(`${INTEROP_CIRCLE_TITLE} calendar`);
    expect(text).not.toContain(LIVE_PAUSE_NOTICE.heading);
    expect(text).not.toContain(calendar("season2"));
    expect(text).not.toContain(calendar("open_access"));
    expect(text).not.toContain(calendar("all"));
    expect(text).not.toContain("taking a break");
  });

  it("Season 2 and the Open Access calls paused, the Circle's switch not read: each series is named, and the Circle's link says nothing", () => {
    const text = hub(state({ circle: CIRCLE_NOT_READ }));
    expect(proseOf(text)).toContain(`${LIVE_PAUSE_ONE.season2} ${LIVE_PAUSE_ONE.open_access}`);
    expect(text).not.toContain(LIVE_PAUSE_NOTICE.heading);
    expect(linkTo(text, CIRCLE_PAGE)).toMatchObject({ label: INTEROP_CIRCLE_TITLE, note: null });
    expect(text).not.toContain(".ics");
    expect(text).toContain(LIVE_PAUSE_NOTICE.ifAccepted);
  });

  it("Season 2 alone paused", () => {
    const text = hub(state({ series: series(true, false) }));
    expect(proseOf(text)).toContain(LIVE_PAUSE_ONE.season2);
    expect(linkTo(text, calendar("open_access"))?.label).toBe(CALENDARS.open_access.label);
    expect(text).not.toContain(LIVE_PAUSE_NOTICE.heading);
    expect(text).not.toContain(LIVE_PAUSE_ONE.open_access);
    expect(text).not.toContain(calendar("season2"));
  });

  it("the Open Access calls alone paused", () => {
    const text = hub(state({ series: series(false, true) }));
    expect(proseOf(text)).toContain(LIVE_PAUSE_ONE.open_access);
    expect(linkTo(text, calendar("season2"))?.label).toBe(CALENDARS.season2.label);
    expect(text).not.toContain(LIVE_PAUSE_NOTICE.heading);
    expect(text).not.toContain(LIVE_PAUSE_ONE.season2);
    expect(text).not.toContain(calendar("open_access"));
  });

  it("the Circle paused, and running", () => {
    const what = VILLAGE_OS_OFFER.tools.integrateBody;
    const paused = hub(state({ series: series(false, false), circle: CIRCLE_PAUSED }));
    expect(linkTo(paused, CIRCLE_PAGE)?.note).toBe(`${what} ${CIRCLE_FIRST}`);
    expect(paused).not.toContain(calendar("circle"));
    expect(paused).not.toContain(CIRCLE_REST);

    const running = hub(ALL_RUNNING);
    expect(linkTo(running, CIRCLE_PAGE)?.note).toBe(what);
    expect(linkTo(running, calendar("circle"))).toBeDefined();
    expect(running).not.toContain("taking a break");
  });

  it("each series, every combination", () => {
    inEvery(MATRIX, ({ facts, text }) => {
      const s = facts.series;
      const c = facts.circle;
      const allThree = s.known && s.season2Paused && s.openAccessPaused && c.known && c.paused;
      expect(text.includes(`\n${LIVE_PAUSE_NOTICE.heading}.\n`)).toBe(allThree);

      // Season 2 and the Open Access calls: pause words while paused, a calendar while the switch reads off, neither with no answer.
      for (const [paused, sentence, which] of [
        [s.known ? s.season2Paused : null, LIVE_PAUSE_ONE.season2, "season2"],
        [s.known ? s.openAccessPaused : null, LIVE_PAUSE_ONE.open_access, "open_access"],
      ] as const) {
        expect(text.includes(sentence), sentence).toBe(paused === true && !allThree);
        expect(text.includes(calendar(which)), which).toBe(paused === false);
      }

      // The Circle: its words sit on its link.
      const circleLink = linkTo(text, CIRCLE_PAGE);
      expect(circleLink?.label).toBe(INTEROP_CIRCLE_TITLE);
      const what = VILLAGE_OS_OFFER.tools.integrateBody;
      expect(circleLink?.note ?? null).toBe(!c.known ? null : c.paused ? `${what} ${CIRCLE_FIRST}` : what);
      expect(text.includes(calendar("circle"))).toBe(c.known && !c.paused);

      // One calendar for every session only when all three switches read off.
      expect(text.includes(calendar("all"))).toBe(s.known && !s.season2Paused && !s.openAccessPaused && c.known && !c.paused);
    });
  });

  it("all three running: four calendars and no promise", () => {
    const text = hub(ALL_RUNNING);
    const calendars = linksOf(text).filter((link) => link.url.endsWith(".ics"));
    expect(calendars.map((link) => link.url)).toEqual([calendar("season2"), calendar("open_access"), calendar("circle"), calendar("all")]);
    expect(calendars.map((link) => link.label)).toEqual([
      CALENDARS.season2.label,
      CALENDARS.open_access.label,
      CALENDARS.circle.label,
      CALENDARS.all.label,
    ]);
    for (const link of calendars) expect(link.note).toBeNull();
    const words = dateLines(NOW).reduce((rest, line) => rest.split(line).join(" "), ownWords(text));
    expect(words).not.toMatch(/\bpaus|\bbreak\b/i);
    expect(words).not.toMatch(LIVE_WORDS);
  });

  it("a running series is never called live", () => {
    inEvery(MATRIX, ({ text }) => {
      expect(ownWords(text)).not.toMatch(LIVE_WORDS);
    });
  });

  it("nothing read: nothing about sessions, and the rest stands", () => {
    const text = hub(NOTHING_READ);
    expect(linkTo(text, absoluteSiteUrl("/schedule"))?.label).toBe("Schedule");
    expect(linkTo(text, absoluteSiteUrl(LIVE_PAUSE_NOTICE.recordingsHref))?.label).toBe(LIVE_PAUSE_NOTICE.recordingsLabel);
    expect(text).toContain(COOP.statementShort);
    expect(linkTo(text, CIRCLE_PAGE)).toMatchObject({ label: INTEROP_CIRCLE_TITLE, note: null });
    expect(text).not.toContain(".ics");
    expect(text).not.toContain(LIVE_PAUSE_NOTICE.ifAccepted);
    expect(text).not.toContain(VILLAGE_OS_OFFER.tools.integrateBody);
    expect(ownWords(text)).not.toMatch(/\bpaus|\bbreak\b/i);
  });

  it("a part that is missing or malformed reads as one that was not read", () => {
    const broken = { numbers: "none", villageOs: null } as unknown as LiveFacts;
    expect(renderHubLlms(broken, NOW)).toBe(hub(NOTHING_READ));
    const half = { ...TODAY, series: { known: "yes" }, circle: undefined } as unknown as LiveFacts;
    expect(renderHubLlms(half, NOW)).toBe(hub(state({ series: SERIES_NOT_READ, circle: CIRCLE_NOT_READ })));
  });

  it("the Circle's notice cuts cleanly", () => {
    expect(CIRCLE_FIRST.endsWith(".")).toBe(true);
    expect(CIRCLE_REST.length).toBeGreaterThan(0);
    expect(`${CIRCLE_FIRST} ${CIRCLE_REST}`).toBe(INTEROP_PAUSED_NOTICE);
  });

  it("one name for a series", () => {
    inEvery(MATRIX, ({ text }) => {
      expect(text).not.toContain("Season Two");
    });
  });
});

// ── Applications ─────────────────────────────────────────────────────────────

describe("applications, by date", () => {
  const paragraph = (text: string): string => proseOf(text).find((line) => /^Season \d+ applications /.test(line)) ?? "";

  it("inside the rolling window", () => {
    expect(intakeStatus(NOW)).toMatchObject({ reviewing: true, rolling: true });
    expect(paragraph(hub(TODAY))).toBe(`${applicationCopy(intakeStatus(NOW)).openLine} ${LIVE_PAUSE_NOTICE.ifAccepted}`);
  });

  it("the promise about dates is made only while the window rolls and Season 2 is known to be paused", () => {
    const open = applicationCopy(intakeStatus(NOW)).openLine;
    for (const facts of [state({ series: series(false, true) }), state({ series: SERIES_NOT_READ }), NOTHING_READ]) {
      expect(paragraph(hub(facts))).toBe(open);
      expect(hub(facts)).not.toContain(LIVE_PAUSE_NOTICE.ifAccepted);
    }
    const summer = hub(TODAY, IN_THE_SUMMER_WINDOW);
    expect(paragraph(summer)).toBe(applicationCopy(intakeStatus(IN_THE_SUMMER_WINDOW)).openLine);
    expect(summer).not.toContain(LIVE_PAUSE_NOTICE.ifAccepted);

    inEvery(MATRIX, ({ facts, now, text }) => {
      const promised = intakeStatus(now).rolling && facts.series.known && facts.series.season2Paused;
      expect(text.includes(LIVE_PAUSE_NOTICE.ifAccepted)).toBe(promised);
    });
  });

  it("after the window closes", () => {
    expect(intakeStatus(AFTER_THE_ROLLING_WINDOW).reviewing).toBe(false);
    const text = hub(TODAY, AFTER_THE_ROLLING_WINDOW);
    expect(paragraph(text)).toBe(`${applicationCopy(intakeStatus(AFTER_THE_ROLLING_WINDOW)).closedLine} ${APPLY_ANYTIME_LINE}`);
    expect(paragraph(text)).toBe(`Season 2 applications are closed. ${APPLY_ANYTIME_LINE}`);
    expect(text).not.toContain("open and rolling");
  });

  it("the summer window", () => {
    const text = hub(TODAY, IN_THE_SUMMER_WINDOW);
    expect(paragraph(text)).toBe("Season 3 applications are open until September 10. We review them as they come in and email you as we go.");
    expect(paragraph(text)).not.toContain("rolling");
  });

  it("the autumn, with the next Season's window closed", () => {
    expect(paragraph(hub(TODAY, IN_THE_AUTUMN))).toBe(`Season 3 applications are closed. ${APPLY_ANYTIME_LINE}`);
  });

  it("no date brings back a live promise, and every state has one applications paragraph", () => {
    inEvery(MATRIX, ({ now, text }) => {
      expect(text).not.toContain(FOLLOW_ALONG_LINE);
      expect(text).not.toContain(ACCEPTANCE_LINE);
      expect(text).not.toMatch(/follow along/i);
      const copy = applicationCopy(intakeStatus(now));
      const lines = proseOf(text).filter((line) => /^Season \d+ applications /.test(line));
      expect(lines).toHaveLength(1);
      expect(lines[0].startsWith(intakeStatus(now).reviewing ? copy.openLine : `${copy.closedLine} ${APPLY_ANYTIME_LINE}`)).toBe(true);
    });
  });
});

// ── Campaigns ────────────────────────────────────────────────────────────────

describe("campaigns", () => {
  const EXAMPLE_LINE = `${GALLERY.examplesHeading}: ${GALLERY.examplesCaption}`;
  const SHOWN_ARE_EXAMPLES = "The campaigns shown today are examples";
  /** The paragraph that carries the sentence on where money goes. */
  const paragraph = (text: string): string => proseOf(text).find((line) => line.includes(MONEY_ROUTE_LINE)) ?? "";

  it("examples only: the binding wording, whole", () => {
    expect(paragraph(hub(state({ campaigns: EXAMPLES_ONLY })))).toBe(CROWDPOOLING_WORDING);
    expect(CROWDPOOLING_WORDING).toContain(SHOWN_ARE_EXAMPLES);
  });

  it("a real campaign open: where money goes, and nothing that calls the campaigns examples", () => {
    const text = hub(state({ campaigns: REAL_OPEN }));
    expect(paragraph(text)).toBe(MONEY_ROUTE_LINE);
    expect(text).not.toContain(SHOWN_ARE_EXAMPLES);
    expect(headOf(text)).not.toMatch(/example/i);
  });

  it("a real campaign beside examples: the gallery's own line says which ones are examples", () => {
    for (const campaigns of [REAL_OPEN_AND_EXAMPLES, REAL_COMPLETED_AND_EXAMPLES]) {
      const text = hub(state({ campaigns }));
      expect(paragraph(text)).toBe(`${MONEY_ROUTE_LINE} ${EXAMPLE_LINE}`);
      expect(text).not.toContain(SHOWN_ARE_EXAMPLES);
    }
  });

  it("a real campaign that has completed still counts as real", () => {
    expect(paragraph(hub(state({ campaigns: REAL_COMPLETED })))).toBe(MONEY_ROUTE_LINE);
  });

  it("no campaign, and a list that was not read: where money goes, and no word about examples", () => {
    for (const campaigns of [NO_CAMPAIGN, CAMPAIGNS_NOT_READ]) {
      const text = hub(state({ campaigns }));
      expect(paragraph(text)).toBe(MONEY_ROUTE_LINE);
      expect(headOf(text)).not.toMatch(/example/i);
    }
  });

  it("the binding wording is printed whole or not at all, and where money goes is said once in every state", () => {
    const at = CROWDPOOLING_WORDING.indexOf(MONEY_ROUTE_LINE);
    expect(at).toBeGreaterThan(0);
    const before = CROWDPOOLING_WORDING.slice(0, at).trim();
    const after = CROWDPOOLING_WORDING.slice(at + MONEY_ROUTE_LINE.length).trim();
    expect(`${before} ${MONEY_ROUTE_LINE} ${after}`).toBe(CROWDPOOLING_WORDING);
    expect(after.startsWith(SHOWN_ARE_EXAMPLES)).toBe(true);

    inEvery(MATRIX, ({ facts, text }) => {
      const c = facts.campaigns;
      const whole = c.known && c.examples && !c.real;
      expect(text.includes(CROWDPOOLING_WORDING)).toBe(whole);
      expect(text.includes(before)).toBe(whole);
      expect(text.includes(after)).toBe(whole);
      expect(count(text, MONEY_ROUTE_LINE)).toBe(1);
      expect(text.includes(EXAMPLE_LINE)).toBe(c.known && c.examples && c.real);
    });
  });

  it("an example is never told as real", () => {
    inEvery(MATRIX, ({ text }) => {
      expect(text).not.toMatch(/live campaign|open for contributions|campaigns are open/i);
    });
  });
});

// ── Numbers ──────────────────────────────────────────────────────────────────

describe("numbers", () => {
  const COUNTED = "players|members|projects|organi[sz]ations|partners|participants|contributors|applicants|villages|communities|people|campaigns";
  /** A number followed within two words by something that can be counted. */
  const A_COUNT = new RegExp(`\\d[\\d,]*\\+?\\W+(?:[A-Za-z']+\\W+){0,2}(?:${COUNTED})\\b`, "i");
  /** A Season's own number is its name. */
  const withoutSeasonNumbers = (text: string): string => text.replace(/\bSeason \d+/g, "Season");

  it("none: no number, and no place for one", () => {
    inEvery(
      MATRIX.filter(({ facts }) => facts.numbers.length === 0),
      ({ text }) => {
        expect(text).not.toContain(NUMBERS_LEAD);
        expect(withoutSeasonNumbers(text).split("\n").filter((line) => A_COUNT.test(line))).toEqual([]);
      },
    );
  });

  it("the check for a count has teeth", () => {
    expect("14 land projects").toMatch(A_COUNT);
    expect("more than 300 active players").toMatch(A_COUNT);
    expect(withoutSeasonNumbers("Season 2 land projects")).not.toMatch(A_COUNT);
  });

  it("a published number is printed label first, with its date", () => {
    const text = hub(state({ numbers: [TWO_NUMBERS[1]] }));
    expect(headOf(text).split("\n")).toContain("- Quests completed: 1,234 (as of 2026-12-01)");
    expect(checkGeneratedText("hub-llms.txt", text, { numbersLead: NUMBERS_LEAD }).traction).toEqual([]);
  });

  it("a number with no date prints no bracket", () => {
    const text = hub(state({ numbers: TWO_NUMBERS }));
    expect(headOf(text).split("\n")).toContain("- Season 2 land projects: 14");
    expect(text).not.toContain("Season 2 land projects: 14 (as of");
  });

  it("a label that ends in a number passes the check, by the list's own rule", () => {
    const text = hub(state({ numbers: [TWO_NUMBERS[0]] }));
    expect(checkGeneratedText("hub-llms.txt", text, { numbersLead: NUMBERS_LEAD }).traction).toEqual([]);
    expect(checkGeneratedText("hub-llms.txt", text).traction).toHaveLength(1);
  });

  it("a row with no value cannot take the file down", () => {
    const rows = [
      { key: "hectares", label: "Hectares", display: null, asOf: "2026-12-01" },
      null,
      { key: "nothing" },
      TWO_NUMBERS[1],
    ] as unknown as PublishedNumber[];
    const text = hub(state({ numbers: rows }));
    expect(text).toContain(`${LIVE_PAUSE_NOTICE.heading}.`);
    expect(headOf(text).split("\n").filter((line) => line.startsWith("- "))).toEqual(["- Quests completed: 1,234 (as of 2026-12-01)"]);
    expect(text).not.toContain("null");
    expect(text).not.toContain("undefined");
    expect(text).not.toContain("Hectares");
  });

  it("an edited label cannot break the file", () => {
    // Built from code points, so this file holds none of these characters itself.
    const at = (...codes: number[]) => String.fromCharCode(...codes);
    const label = `Quests${at(10)}completed [see](https://example.invalid)${at(0x2028)}this${at(0x202e)} year`;
    const text = hub(state({ numbers: [{ key: "quests", label, display: `1,234${at(13, 10)}`, asOf: "yesterday" }] }));
    const items = headOf(text).split("\n").filter((line) => line.startsWith("- "));
    expect(items).toEqual(["- Quests completed see(https://example.invalid) this year: 1,234"]);
    expect(text).not.toContain("](https://example.invalid)");
    expect(text.includes(at(0x2028))).toBe(false);
    expect(text.includes(at(0x202e))).toBe(false);
    expect(text.includes(at(13))).toBe(false);
  });

  it("the numbers sit last in the prose", () => {
    const head = headOf(hub(state({ numbers: TWO_NUMBERS }))).split("\n");
    expect(head.slice(head.indexOf(NUMBERS_LEAD))).toEqual([
      NUMBERS_LEAD,
      "",
      "- Season 2 land projects: 14",
      "- Quests completed: 1,234 (as of 2026-12-01)",
    ]);
    expect(head.indexOf(COOP.entities)).toBe(head.indexOf(NUMBERS_LEAD) - 2);
  });
});

// ── Village OS ───────────────────────────────────────────────────────────────

describe("Village OS", () => {
  const PAGE = absoluteSiteUrl(VILLAGE_OS_PATH);

  it("code link off", () => {
    const text = hub(TODAY);
    expect(proseOf(text)).toContain(VILLAGE_OS_SENTENCE);
    expect(linkTo(text, PAGE)).toMatchObject({ label: VILLAGE_OS_HEAD.name, note: VILLAGE_OS_NOTE });
    for (const absent of [
      "github.com",
      VILLAGE_OS_RELEASE,
      "starter kit",
      "setup guide",
      "step-by-step guide",
      "FOUNDER_SETUP_PROMPT",
      VILLAGE_OS_OFFER.selfPending,
      "not yet public",
    ]) {
      expect(text.toLowerCase(), absent).not.toContain(absent.toLowerCase());
    }
    expect(text).not.toMatch(/\bsoon\b/i);
  });

  it("code link on", () => {
    const text = hub(state({ villageOs: LINKS_ON }));
    const labels = FEED_LINKS.villageOs;
    expect(linkTo(text, VILLAGE_OS_REPO_URL)).toMatchObject({ label: labels.repo, note: null });
    expect(linkTo(text, VILLAGE_OS_SETUP_PROMPT_URL)).toMatchObject({ label: labels.setupPrompt, note: VILLAGE_OS_OFFER.self.lines[1] });
    expect(linkTo(text, VILLAGE_OS_GUIDE_URL)).toMatchObject({ label: labels.guide, note: null });
    expect(linkTo(text, VILLAGE_OS_STARTER_KIT_URL)).toMatchObject({ label: labels.starterKit, note: null });
    // They follow the Village OS link, in the order the page lists them.
    const urls = (sectionsOf(text).get(HUB_SECTION_TITLES.integrators) ?? []).map((link) => link.url);
    expect(urls.slice(0, 5)).toEqual([PAGE, VILLAGE_OS_REPO_URL, VILLAGE_OS_SETUP_PROMPT_URL, VILLAGE_OS_GUIDE_URL, VILLAGE_OS_STARTER_KIT_URL]);
    // No version outside an address.
    expect(text.replace(ADDRESS, " ")).not.toContain(VILLAGE_OS_RELEASE);
  });

  it("the note on the setup guide is the one the served page prints only beside the code link", () => {
    expect(VILLAGE_OS_NEEDS_CODE_LINK).toContain(VILLAGE_OS_OFFER.self.lines[1]);
    inEvery(MATRIX, ({ facts, text }) => {
      expect(text.includes(VILLAGE_OS_OFFER.self.lines[1])).toBe(facts.villageOs.repoUrl !== null);
    });
  });

  it("without the code link none of the other three is listed", () => {
    const text = hub(state({ villageOs: { ...LINKS_ON, repoUrl: null } }));
    expect(text).toBe(hub(TODAY));
    const plain = hub(state({ villageOs: { ...LINKS_ON, guideUrl: "http://example.invalid/guide" } }));
    expect(plain).not.toContain("example.invalid");
    expect(linkTo(plain, VILLAGE_OS_STARTER_KIT_URL)).toBeDefined();
  });

  it("the first mention is the full name", () => {
    inEvery(MATRIX, ({ text }) => {
      expect(text.indexOf("Village OS")).toBe(text.indexOf(VILLAGE_OS_HEAD.name));
      expect(text.indexOf("Village OS")).toBeGreaterThan(0);
    });
  });

  it("no sentence the served page holds back is printed, and the hosting form is not listed", () => {
    const heldBack: string[] = Object.values(VILLAGE_OS_HELD_BACK).flat();
    expect(heldBack.length).toBeGreaterThan(0);
    inEvery(MATRIX, ({ text }) => {
      for (const sentence of heldBack) expect(text.includes(sentence), sentence).toBe(false);
      expect(text).not.toContain(absoluteSiteUrl(VILLAGE_OS_HOST_PATH));
    });
  });
});

// ── The cooperative, what is never said, and the writing rules ───────────────

describe("the cooperative", () => {
  const ABOUT_THE_COOPERATIVE = /cooperative|treasury|letters? of intent|co-own|one member, one vote|securit|membership/i;
  const COOP_SENTENCES = new Set(
    [COOP.statement, COOP.statementShort, COOP.notAnOffer, COOP.entities, COOP.launch, COOP.whereItStands, COOP.loiPromise, COOP.interestPromise, COOP.why, COOP.definition]
      .flatMap(sentencesOf),
  );

  it("every sentence about the cooperative is a COOP sentence", () => {
    expect(COOP_SENTENCES.size).toBeGreaterThan(10);
    inEvery(MATRIX, ({ text }) => {
      const notes = linksOf(text).flatMap((link) => (link.note ? [link.note] : []));
      const sentences = [...proseOf(text), ...notes].flatMap(sentencesOf).filter((sentence) => ABOUT_THE_COOPERATIVE.test(sentence));
      expect(sentences.length).toBeGreaterThan(8);
      for (const sentence of sentences) expect(COOP_SENTENCES.has(sentence), sentence).toBe(true);
    });
  });

  it("a label about the cooperative is one of four", () => {
    const letter = absoluteSiteUrl(COOP_PAGES.letter);
    const interest = absoluteSiteUrl(COOP_PAGES.interest);
    const four = [
      { label: `${COOP.name}: ${COOP.statusLabel}`, url: absoluteSiteUrl(COOP_PAGES.fund), note: COOP.launch },
      { label: `The ${COOP.treasuryLabel}`, url: absoluteSiteUrl(COOP_PAGES.treasury), note: COOP.whereItStands },
      // Each of these two carries its own address as its label, so the label adds no word.
      { label: letter.replace("https://", ""), url: letter, note: COOP.loiPromise },
      { label: interest.replace("https://", ""), url: interest, note: COOP.interestPromise },
    ];
    inEvery(MATRIX, ({ text }) => {
      const sections = sectionsOf(text);
      expect((sections.get(COOP.name) ?? []).map(({ label, url, note }) => ({ label, url, note }))).toEqual(four);
      const elsewhere = Array.from(sections.entries())
        .filter(([title]) => title !== COOP.name)
        .flatMap(([, links]) => links.map((link) => link.label));
      for (const label of elsewhere) expect(label, label).not.toMatch(/cooperative|treasury|letter of intent|interest form/i);
    });
  });

  it("the two tokens from the earlier fund design are named nowhere", () => {
    const [rcivics] = COOP.coopTokens.rcivics.split(" ");
    const [rcvoice] = COOP.coopTokens.rcvoice.split(" ");
    expect(rcivics.length).toBeGreaterThan(5);
    expect(rcvoice.length).toBeGreaterThan(5);
    inEvery(MATRIX, ({ text }) => {
      expect(text).not.toContain(rcivics);
      expect(text).not.toContain(rcvoice);
      expect(text).not.toContain(COOP.coopTokens.rcivics);
      expect(text).not.toContain(COOP.coopTokens.rcvoice);
    });
  });

  it("the one sentence about tokens is the note on the Tokenomics link, and no token is named", () => {
    inEvery(MATRIX, ({ text }) => {
      expect(linkTo(text, absoluteSiteUrl("/tokenomics"))?.note).toBe(COOP.tokensNote);
      expect(count(text, COOP.tokensNote)).toBe(1);
      expect(text).not.toMatch(/\$[A-Za-z]|\bR[GC]Voice\b/);
    });
  });

  it("the disclaimer appears once", () => {
    inEvery(MATRIX, ({ text }) => {
      expect(count(text, COOP.notAnOffer)).toBe(1);
      expect(count(text, COOP.statementShort)).toBe(1);
      expect(count(text, COOP.entities)).toBe(1);
    });
  });

  it("the cooperative's links sit under their own heading", () => {
    inEvery(MATRIX, ({ text }) => {
      const sections = sectionsOf(text);
      const urls = (sections.get(COOP.name) ?? []).map((link) => link.url);
      for (const page of [COOP_PAGES.fund, COOP_PAGES.treasury, COOP_PAGES.letter]) expect(urls).toContain(absoluteSiteUrl(page));
      for (const title of sections.keys()) expect(title).not.toMatch(/offer/i);
    });
  });

  it("the gate's checks find nothing", () => {
    inEvery(MATRIX, ({ text }) => {
      expect(checkGeneratedText("hub-llms.txt", text, { numbersLead: NUMBERS_LEAD })).toEqual({ retired: [], g5: [], traction: [] });
    });
  });

  it("the gate's checks have teeth on a generated text", () => {
    expect(RETIRED.length).toBeGreaterThan(10);
    const withRetired = `${hub(TODAY)}\n${RETIRED[0]}\n`;
    expect(checkGeneratedText("hub-llms.txt", withRetired, { numbersLead: NUMBERS_LEAD }).retired).toHaveLength(1);
    const withCount = hub(TODAY).replace(COOP.entities, `${COOP.entities}\n\n14 land projects in the network.`);
    expect(checkGeneratedText("hub-llms.txt", withCount, { numbersLead: NUMBERS_LEAD }).traction).toHaveLength(1);
  });
});

describe("what the file never says", () => {
  it("never says", () => {
    inEvery(MATRIX, ({ text }) => {
      const words = ownWords(text);
      for (const [what, pattern] of NEVER_SAY) expect(pattern.test(words), what).toBe(false);
    });
  });

  it("the patterns catch what they are for", () => {
    const caught = (line: string) => NEVER_SAY.filter(([, pattern]) => pattern.test(line)).map(([what]) => what);
    expect(caught("ReGen Civics is a fund.")).toEqual(["that we are a fund"]);
    expect(caught("Join the Fund today.")).toEqual(["the Fund, with a capital"]);
    expect(caught("A place for investors.")).toEqual(["any form of invest"]);
    expect(caught("The cooperative is now open.")).toEqual(["the cooperative as formed, open or launched"]);
    expect(caught("The code opens soon.")).toEqual(["anything opening soon"]);
    expect(caught("The price of the token rose.")).toEqual(["a token with a price, a value or a market"]);
  });

  it("no address of ours spells a never-say", () => {
    const ours = new Set(MATRIX.flatMap(({ text }) => linksOf(text).map((link) => link.url)).filter(isOurs));
    expect(ours.size).toBeGreaterThan(50);
    for (const url of ours) {
      const words = asWords(url);
      expect(words).not.toMatch(/invest/i);
      for (const [what, pattern] of NEVER_SAY) expect(pattern.test(words), `${what} in ${url}`).toBe(false);
    }
  });

  it("a post whose slug holds a held word is left out", () => {
    const held = blogPosts.filter((post) => isHeldSlug(post.slug));
    const listed = blogPosts.filter((post) => !isHeldSlug(post.slug));
    expect(held.length + listed.length).toBe(blogPosts.length);
    expect(listed.length).toBeGreaterThan(10);
    const text = hub(TODAY);
    for (const post of held) expect(text).not.toContain(`/blog/${post.slug}`);
    const optional = sectionsOf(text).get(HUB_SECTION_TITLES.optional) ?? [];
    expect(optional.map((link) => link.url)).toEqual([absoluteSiteUrl("/blog"), ...listed.map((post) => absoluteSiteUrl(`/blog/${post.slug}`))]);
    expect(optional.slice(1).map((link) => link.label)).toEqual(listed.map((post) => post.title));
    for (const link of optional) expect(link.note).toBeNull();
  });

  it("nothing about another game's feed, and the project feed is not listed", () => {
    inEvery(MATRIX, ({ text }) => {
      expect(text).not.toMatch(/on its own domain|projects\.json shape|publishes the same/i);
      expect(text).not.toContain(FEDERATION_FEED_PATH);
    });
  });

  it("a data contract is called one", () => {
    inEvery(MATRIX, ({ text }) => {
      const words = ownWords(text);
      expect(words).toMatch(/\bdata contract\b/);
      expect(words).not.toMatch(/(?<!\bdata )\bcontract/i);
    });
    expect(linkTo(hub(TODAY), absoluteSiteUrl(FEED_LINKS.contract.path))).toMatchObject({
      label: FEED_LINKS.contract.label,
      note: contractNote(HUB_CONTRACT.crowdpool),
    });
  });

  it("no email address is printed, and the way to write to us is the second page", () => {
    inEvery(MATRIX, ({ text }) => {
      expect(text).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/);
      expect(text).not.toContain("mailto:");
      const pages = sectionsOf(text).get(HUB_SECTION_TITLES.pages) ?? [];
      expect(pages[1]?.url).toBe(absoluteSiteUrl("/connect"));
    });
  });

  it("no person is named, on either kind of host", () => {
    const authors = Array.from(new Set(LEARN_ARTICLES.map((article) => article.author)));
    expect(authors.length).toBeGreaterThan(0);
    inEvery(MATRIX, ({ text }) => {
      for (const author of authors) expect(text).not.toContain(author);
      expect(text).not.toMatch(/\bRye\b/);
    });
  });
});

describe("the writing rules", () => {
  it("no dash anywhere in the file", () => {
    inEvery(MATRIX, ({ text }) => {
      expect(EN_OR_EM_DASH.test(text)).toBe(false);
    });
  });

  it("our own words: nobody is he, no contrast framing, no banned vocabulary", () => {
    inEvery(MATRIX, ({ text }) => {
      const words = ownWords(text);
      expect(words).not.toMatch(/\b(?:he|his|him)\b/i);
      expect(words).not.toMatch(/\brather than\b/i);
      for (const banned of BANNED_WORDS) expect(banned.test(words), String(banned)).toBe(false);
    });
  });
});

// ── What a reader that stops early gets ──────────────────────────────────────

describe("the start of the file", () => {
  it("the first 1,500 characters carry what must not be missed", () => {
    inEvery(MATRIX, ({ facts, now, text }) => {
      const start = text.slice(0, 1500);
      expect(start).toContain(fileWrittenLine(now.toISOString().slice(0, 10), isFullyKnown(facts)));
      expect(start).toContain(VILLAGE_OS_HEAD.name);
      expect(start).toContain(COOP.statementShort);
      const s = facts.series;
      const c = facts.circle;
      if (s.known && s.season2Paused && s.openAccessPaused && c.known && c.paused) {
        expect(start).toContain(`${LIVE_PAUSE_NOTICE.heading}.`);
      } else if (s.known) {
        if (s.season2Paused) expect(start).toContain(LIVE_PAUSE_ONE.season2);
        if (s.openAccessPaused) expect(start).toContain(LIVE_PAUSE_ONE.open_access);
      }
      const campaigns = facts.campaigns;
      if (campaigns.known && campaigns.examples && !campaigns.real) expect(start).toContain(CROWDPOOLING_WORDING);
      expect(start).toContain(MONEY_ROUTE_LINE);
    });
  });

  it("the date line says what was read", () => {
    inEvery(MATRIX, ({ facts, now, text }) => {
      const [withReading, without] = dateLines(now);
      expect(proseOf(text)[0]).toBe(isFullyKnown(facts) ? withReading : without);
      expect(text.includes(withReading)).toBe(isFullyKnown(facts));
    });
    expect(isFullyKnown(TODAY)).toBe(true);
    for (const facts of [state({ series: SERIES_NOT_READ }), state({ circle: CIRCLE_NOT_READ }), state({ campaigns: CAMPAIGNS_NOT_READ })]) {
      expect(proseOf(hub(facts))[0]).toBe("The server wrote this file on 2026-12-23 (UTC).");
    }
  });

  it("a date that is no date throws, so nothing is written under a wrong day", () => {
    expect(() => renderHubLlms(TODAY, new Date(Number.NaN))).toThrow(RangeError);
  });
});

// ── Hosts ────────────────────────────────────────────────────────────────────

describe("the church's host", () => {
  it("gets the hub's file less the one link to a person's own site", () => {
    const site = new URL(FOUNDER.site);
    inEvery(
      MATRIX.filter((rendered) => rendered.namesPeople),
      ({ facts, now, text }) => {
        const church = renderHubLlms(facts, now, { namesPeople: false });
        const lines = text.split("\n");
        const dropped = lines.filter((line) => line.includes(FOUNDER.site));
        expect(dropped).toEqual([`- [${site.hostname}](${FOUNDER.site})`]);
        expect(church).toBe(lines.filter((line) => !line.includes(FOUNDER.site)).join("\n"));
        expect(church).not.toContain(site.hostname);
        expect(renderHubLlms(facts, now, {})).toBe(text);
        expect(renderHubLlms(facts, now)).toBe(text);
      },
    );
  });
});

describe("related sites", () => {
  it("United Planet's line says only what its site says", () => {
    const line = linkTo(hub(TODAY), UP_ORIGIN);
    expect(line).toMatchObject({ label: upPageMeta("/").title, url: UP_ORIGIN, note: UP_GIFT_NOTE });
    expect(line?.line).not.toMatch(/alliance|partner|\d/i);
  });

  it("the church is listed under the words the three-bodies sentence opens with, and the founder's site under its host name", () => {
    const related = sectionsOf(hub(TODAY)).get(HUB_SECTION_TITLES.related) ?? [];
    expect(related.map(({ label, url, note }) => ({ label, url, note }))).toEqual([
      { label: upPageMeta("/").title, url: UP_ORIGIN, note: UP_GIFT_NOTE },
      { label: CHURCH_LABEL, url: CORE_SITE_URL, note: null },
      { label: new URL(FOUNDER.site).hostname, url: FOUNDER.site, note: null },
    ]);
  });

  it("each game in the network is listed by name and address, and no more", () => {
    const games = sectionsOf(hub(TODAY)).get(HUB_SECTION_TITLES.games) ?? [];
    expect(listedGames().length).toBeGreaterThan(0);
    expect(games.map(({ label, url, note }) => ({ label, url, note }))).toEqual(
      listedGames().map((game) => ({ label: game.name, url: game.url, note: null })),
    );
  });

  it("community addresses are the constants, under host names", () => {
    const community = sectionsOf(hub(TODAY)).get(HUB_SECTION_TITLES.community) ?? [];
    expect(community.map((link) => link.url)).toEqual([...COMMUNITY_PLACES]);
    for (const link of community) {
      expect(link.label).toBe(new URL(link.url).hostname.replace(/^www\./, ""));
      expect(link.note).toBeNull();
    }
    inEvery(MATRIX, ({ text }) => {
      for (const url of text.match(ADDRESS) ?? []) {
        if (/\/\/(?:[a-z0-9-]+\.)*(?:discord\.gg|t\.me|hylo\.com|enterholos\.com|youtube\.com|whatsapp\.com)\//.test(url)) {
          expect(COMMUNITY_PLACES, url).toContain(url);
        }
      }
    });
  });
});

// ── Shape and links ──────────────────────────────────────────────────────────

/**
 * Where a text leaves the llms.txt shape: one H1, a one-line summary, prose
 * and lists, then H2 sections that hold only links. Empty when it keeps it.
 */
function shapeProblems(text: string): string[] {
  const problems: string[] = [];
  if (!text.endsWith("\n") || text.endsWith("\n\n")) problems.push("does not end with one newline");
  if (/[\t\r]/.test(text)) problems.push("holds a tab or a carriage return");
  const lines = text.slice(0, -1).split("\n");
  if (!lines[0].startsWith("# ")) problems.push("line 1 is no H1");
  if (lines.filter((line) => line.startsWith("# ")).length !== 1) problems.push("more than one H1");
  if (!lines.find((line, index) => index > 0 && line !== "")?.startsWith("> ")) problems.push("the first text after the H1 is no summary");
  if (lines.filter((line) => line.startsWith("> ")).length !== 1) problems.push("more than one summary line");
  if (lines.some((line) => line.startsWith("###"))) problems.push("a heading below H2");
  lines.forEach((line, index) => {
    if (line !== line.trimEnd()) problems.push(`a line trails a space: ${line}`);
    if (index > 0 && line === "" && lines[index - 1] === "") problems.push(`two blank lines at ${index}`);
  });
  const firstH2 = lines.findIndex((line) => line.startsWith("## "));
  if (firstH2 <= 0) return [...problems, "no H2 section"];
  const titles: string[] = [];
  let links = -1;
  for (const line of lines.slice(firstH2)) {
    if (line === "") continue;
    if (line.startsWith("## ")) {
      if (links === 0) problems.push(`an empty section: ${titles[titles.length - 1]}`);
      titles.push(line.slice(3));
      links = 0;
    } else if (LINK_LINE.test(line)) {
      links += 1;
    } else {
      problems.push(`a line under an H2 that is no link: ${line}`);
    }
  }
  if (links === 0) problems.push(`an empty section: ${titles[titles.length - 1]}`);
  if (new Set(titles).size !== titles.length) problems.push("a section title twice");
  return problems;
}

describe("shape", () => {
  it("has the llms.txt shape", () => {
    inEvery(MATRIX, ({ text }) => {
      expect(shapeProblems(text)).toEqual([]);
    });
  });

  it("the shape check has teeth", () => {
    const text = hub(TODAY);
    expect(shapeProblems(text)).toEqual([]);
    expect(shapeProblems(`${text}\n`)).toEqual(["does not end with one newline"]);
    expect(shapeProblems(text.replace("\n## Learn\n", "\n## Learn\n\nA paragraph under a heading.\n"))).toHaveLength(1);
    expect(shapeProblems(text.replace("## Learn", "### Learn"))).not.toEqual([]);
    expect(shapeProblems(text.replace("## Optional", "## Pages"))).toContain("a section title twice");
    expect(shapeProblems(text.slice(0, text.indexOf("\n## Optional")) + "\n## Optional\n"))
      .toContain("an empty section: Optional");
  });

  it("the sections come in the order a reader needs", () => {
    const order = [
      HUB_SECTION_TITLES.pages,
      HUB_SECTION_TITLES.integrators,
      COOP.name,
      HUB_SECTION_TITLES.learn,
      HUB_SECTION_TITLES.community,
      HUB_SECTION_TITLES.games,
      HUB_SECTION_TITLES.related,
      HUB_SECTION_TITLES.optional,
    ];
    inEvery(MATRIX, ({ text }) => {
      expect(Array.from(sectionsOf(text).keys())).toEqual(order);
    });
    const pages = sectionsOf(hub(TODAY)).get(HUB_SECTION_TITLES.pages) ?? [];
    expect(pages[0]).toMatchObject({ label: "Home", url: SITE_ORIGIN, note: null });
    expect(pages[1]?.label).toBe("Write to us");
  });

  it("the pages are the list's, in its order, each with the note the list gives it", () => {
    const pages = sectionsOf(hub(TODAY)).get(HUB_SECTION_TITLES.pages) ?? [];
    expect(pages.map(({ label, url, note }) => ({ label, url, note }))).toEqual(
      HUB_PAGES.filter((page) => page.section === "pages").map((page) => ({
        label: page.label,
        url: absoluteSiteUrl(page.path),
        note: page.coopNote ? COOP[page.coopNote] : (page.note ?? null),
      })),
    );
  });

  it("the feeds follow the two integrator pages, each with its label", () => {
    const integrators = sectionsOf(hub(TODAY)).get(HUB_SECTION_TITLES.integrators) ?? [];
    expect(integrators.map(({ label, url }) => ({ label, url }))).toEqual([
      { label: VILLAGE_OS_HEAD.name, url: absoluteSiteUrl(VILLAGE_OS_PATH) },
      { label: INTEROP_CIRCLE_TITLE, url: CIRCLE_PAGE },
      { label: FEED_LINKS.networkGames.label, url: absoluteSiteUrl(FEED_LINKS.networkGames.path) },
      { label: FEED_LINKS.contract.label, url: absoluteSiteUrl(FEED_LINKS.contract.path) },
      { label: FEED_LINKS.blogFeed.label, url: absoluteSiteUrl(FEED_LINKS.blogFeed.path) },
      { label: FEED_LINKS.sitemap.label, url: absoluteSiteUrl(FEED_LINKS.sitemap.path) },
    ]);
    expect(linkTo(hub(TODAY), absoluteSiteUrl(FEED_LINKS.networkGames.path))?.note).toBe(NETWORK_GAMES_FEED_DESCRIPTION);
  });

  it("names every page the plan lists as an official page", () => {
    const text = hub(TODAY);
    const urls = new Set(linksOf(text).map((link) => link.url));
    for (const page of ["/", "/game", "/season2", "/apply", "/fund", "/opportunity", "/loi", "/learn", "/custom-games", "/tools", "/ship", VILLAGE_OS_PATH]) {
      expect(urls.has(absoluteSiteUrl(page)), page).toBe(true);
    }
    for (const slug of LEARN_SLUGS) expect(urls.has(absoluteSiteUrl(`/learn/${slug}`)), slug).toBe(true);
    expect(urls.has(UP_ORIGIN)).toBe(true);
    expect(urls.has(FOUNDER.site)).toBe(true);
  });

  it("Learn is listed by title in every state, with no summary", () => {
    inEvery(MATRIX, ({ text }) => {
      const learn = sectionsOf(text).get(HUB_SECTION_TITLES.learn) ?? [];
      expect(learn.map(({ label, url, note }) => ({ label, url, note }))).toEqual([
        { label: "Learn", url: absoluteSiteUrl("/learn"), note: null },
        ...LEARN_ARTICLES.map((article) => ({ label: article.title, url: absoluteSiteUrl(`/learn/${article.slug}`), note: null })),
      ]);
      expect(text).toContain(`[Learn](${SITE_ORIGIN}/learn)`);
    });
  });

  it("opens with the site's own description", () => {
    inEvery(MATRIX, ({ text }) => {
      expect(text.startsWith(`# ${ORG.name}\n\n> ${SITE_DESCRIPTION}\n\n`)).toBe(true);
    });
  });
});

describe("links", () => {
  const FEED_ADDRESSES = new Set(
    [FEED_LINKS.networkGames.path, FEED_LINKS.contract.path, FEED_LINKS.blogFeed.path, FEED_LINKS.sitemap.path, ...Object.values(CALENDARS).map((entry) => entry.path)].map(
      (feedPath) => absoluteSiteUrl(feedPath),
    ),
  );
  /** The path of one of our page addresses, with its query cut off. */
  const pagePath = (url: string): string => url.slice(SITE_ORIGIN.length).split("?")[0] || "/";
  const BLOG_SLUGS = new Set(blogPosts.map((post) => post.slug));

  it("every hub page link is a route, and none is a redirect", () => {
    const pages = new Set(
      MATRIX.flatMap(({ text }) => linksOf(text).map((link) => link.url))
        .filter((url) => isOurs(url) && !FEED_ADDRESSES.has(url))
        .map(pagePath),
    );
    expect(pages.size).toBeGreaterThan(40);
    for (const at of pages) {
      expect(matchesAppRoute(at), at).toBe(true);
      expect(redirectFor(at), at).toBeNull();
      const blog = /^\/blog\/([^/]+)$/.exec(at);
      if (blog) expect(BLOG_SLUGS.has(blog[1]), at).toBe(true);
      const learn = /^\/learn\/([^/]+)$/.exec(at);
      if (learn) expect(LEARN_SLUGS, at).toContain(learn[1]);
    }
  });

  it("every address is absolute, and listed once", () => {
    inEvery(MATRIX, ({ text }) => {
      const urls = linksOf(text).map((link) => link.url);
      const listed = new Set(urls);
      expect(listed.size).toBe(urls.length);
      // Every address in the file sits in a link, and nowhere else.
      expect((text.match(ADDRESS) ?? []).filter((url) => !listed.has(url))).toEqual([]);
    });
  });

  it("every outside address is a constant", () => {
    inEvery(MATRIX, ({ facts, text }) => {
      const allowed = new Set<string>([
        ...listedGames().map((game) => game.url),
        UP_ORIGIN,
        CORE_SITE_URL,
        FOUNDER.site,
        ...COMMUNITY_PLACES,
        ...Object.values(facts.villageOs).filter((url): url is string => typeof url === "string"),
      ]);
      for (const link of linksOf(text)) {
        if (isOurs(link.url)) continue;
        expect(allowed.has(link.url), link.url).toBe(true);
      }
    });
  });

  it("a listed page has words for a reader without JavaScript, or is on the short list", () => {
    const crawler = read("server/_core/crawler-content.ts");
    const table = crawler.slice(crawler.indexOf("const PAGE_CONTENT"), crawler.indexOf("export function getStaticPageContent("));
    const fixed = new Set(Array.from(table.matchAll(/^  "(\/[a-z0-9/-]*)": \{$/gm), (match) => match[1]));
    expect(fixed.size).toBeGreaterThan(20);
    expect(fixed.has("/fund")).toBe(true);
    const resolver = crawler.slice(crawler.indexOf("export async function resolveCrawlerContent("));
    expect(resolver.length).toBeGreaterThan(200);
    const builtWhenAsked = (at: string): boolean => {
      if (at === VILLAGE_OS_PATH) return resolver.includes("reqPath === VILLAGE_OS_PATH");
      if (/^\/learn\/[a-z0-9-]+$/.test(at)) return resolver.includes("/^\\/learn\\/([a-z0-9-]+)$/");
      return resolver.includes(`reqPath === ${JSON.stringify(at)}`);
    };
    const hasWords = (at: string): boolean => fixed.has(at) || builtWhenAsked(at) || BLOG_SLUGS.has(at.replace(/^\/blog\//, ""));

    const pages = new Set(
      linksOf(hub(state({ villageOs: LINKS_ON })))
        .filter((link) => isOurs(link.url) && !FEED_ADDRESSES.has(link.url))
        .map((link) => pagePath(link.url)),
    );
    expect(pages.size).toBeGreaterThan(40);
    for (const at of pages) expect(hasWords(at) || NO_WORDS_YET.includes(at), at).toBe(true);
    // A page that has gained words leaves the short list.
    for (const at of NO_WORDS_YET) {
      expect(pages.has(at), at).toBe(true);
      expect(hasWords(at), at).toBe(false);
    }
  });
});

describe("the last resort", () => {
  it("has the shape, and holds the name, the description and the home address", () => {
    expect(shapeProblems(HUB_LLMS_LAST_RESORT)).toEqual([]);
    expect(HUB_LLMS_LAST_RESORT).toBe(`# ${ORG.name}\n\n> ${SITE_DESCRIPTION}\n\n## ${HUB_SECTION_TITLES.pages}\n\n- [Home](${SITE_ORIGIN})\n`);
    expect(checkGeneratedText("hub-llms.txt", HUB_LLMS_LAST_RESORT)).toEqual({ retired: [], g5: [], traction: [] });
  });
});
