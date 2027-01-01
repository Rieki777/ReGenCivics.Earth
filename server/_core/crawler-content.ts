/**
 * Crawler-visible content injection.
 *
 * AI crawlers (GPTBot, ClaudeBot, PerplexityBot, OAI-SearchBot) fetch HTML
 * and do not execute JavaScript, so the SPA shell shows them an empty body.
 * This module supplies real HTML content for the initial response on the
 * routes that matter most, using the same technique as the blog prerender
 * (scripts/prerender-blog.mjs): content lives in a <noscript> block plus an
 * off-screen aria-hidden div injected before <div id="root">. Humans get the
 * React app; crawlers get the prose. Same HTML for everyone, so no cloaking.
 *
 * Seven content sources:
 *   1. PAGE_CONTENT: hand-written prose for stable marketing/info routes.
 *      The page is the source. A sentence a page shows is imported from the
 *      module the page reads, or stands in page-quotes.ts with the file it was
 *      copied from, and server/served-words.test.ts fails when the page has
 *      moved on without it.
 *      A fixed entry says nothing about live sessions.
 *   2. Learn hub articles: rendered from shared/learnContent, the same
 *      module the React page reads, so the crawler HTML and the human page
 *      cannot drift apart.
 *   3. Forum posts and project pages: rendered from the DB at request time
 *      with a small TTL cache, including DiscussionForumPosting / Project
 *      JSON-LD. A project page reads through resolveProjectPage
 *      (server/lib/project-page.ts), the same read as projects.getPublic.
 *      /campaign/:id is not here: a public campaign answers a 301 to its
 *      project page (server/lib/campaign-redirect.ts). An example campaign
 *      reads as an example here as it does on its page: labelled in the title
 *      and the heading, with no Project node and no amounts, on its own page
 *      and in the /campaigns list. An approved project's page also states
 *      the facts the public project feed publishes about it, and only those
 *      (server/lib/project-public-facts.ts).
 *   4. /village-os and /village-os/host: rendered from shared/villageOsOffer,
 *      the module the two pages read, with the page's own code link switch.
 *      /village-os carries one SoftwareApplication node. /village-os/host is a
 *      request form the app keeps out of search, and is served saying so.
 *   5. Pages that speak of live sessions: /schedule, /play and /campaigns
 *      here, /season2 and /season-schedule in crawler-season.ts. Each is built
 *      when it is asked for, from one shared reading of the pause switches and
 *      the Season's weeks (readLiveSessions), kept five minutes. On /play,
 *      /campaigns and the two Season pages an invitation to a session is
 *      written only while one is ahead, a pause is said in the site's own
 *      words (shared/livePause.ts), and with no answer nothing is said about
 *      live sessions. /schedule goes by the dated sessions themselves. It
 *      lists the ones the events table holds, which a paused series' are not
 *      among, and it says the pause when the switches answer.
 *   6. /map, in crawler-map.ts: each accepted land project by name and place,
 *      with a link to its own page, from the rows of the public project list
 *      (GET /api/federation/projects.json).
 *   7. Lists from rows: /campaigns, /bounties, /community/guidelines, /tools
 *      and /assembly, each kept ten minutes. The last three keep their fixed
 *      words when the database does not answer, and say nothing of the rows.
 */
import * as db from "../db";
import { jsonLdAuthor, landProjectTeamAttribution, TEAM_USER_NAME } from "../lib/team-user";
import { COOP, COOP_LINEAGE_HEADING } from "../../shared/fund";
import { CONNECT_CARDS } from "../../shared/connectPaths";
import { automaticStopLine, signOffLine, tierLine, tierMeaning, waitingPeriodLine, type EvolutionSettings } from "../../shared/evolutionWords";
import { GLOSSARY_TERMS } from "../../shared/glossaryTerms";
import { pageCopy } from "../../client/src/data/pageCopy";
import { PAGE_WORDS, type PageQuote } from "./page-quotes";
import { NEEDS_SECTION, SITE_TAGLINE } from "../../shared/siteCopy";
import { CROWDPOOLING_WORDING } from "../lib/content-canon";
import { HOW_A_BOUNTY_STARTS, QUESTS_MEANWHILE, WHAT_A_BOUNTY_IS } from "../../shared/bountyCopy";
import { EXAMPLE_BANNER, GALLERY, HOW_IT_WORKS, NEEDS_TAB, START_DOOR } from "../../shared/crowdpoolCopy";
import { CROWDPOOL_READINESS, READINESS_INTRO, READINESS_TITLE } from "../../shared/crowdpoolReadiness";
import { REGEN_SEASONS, REGEN_SEASON_ORDER, SEASON_ONE } from "../../shared/regenYear";
import {
  APPLICATIONS,
  APPLICATIONS_CLOSED_LINE,
  APPLICATIONS_HEADLINE,
  APPLICATIONS_STATUS,
  CROWDPOOL_ROUND_LINE,
  NEXT_SEASON_LINE,
} from "../../shared/applicationWindow";
import { SEASON2_CURRICULUM } from "../../shared/season2Curriculum";
import { getNetworkFeed } from "../lib/network-feed";
import { factLabel, readProjectPublicFacts } from "../lib/project-public-facts";
import { livePauseStatus } from "../lib/livePause";
import type { seasonStanding } from "../lib/seasonSchedule";
import { withLimit } from "../lib/timeLimit";
import { LIVE_PAUSE_NOTICE, liveSeriesOf, type LivePauseStatus, type LiveSeries } from "../../shared/livePause";
import { ACTIVE_SEASON, SEASON_SCHEDULES } from "../../shared/seasonSchedule";
import { catalogOpenAccessRows } from "../../shared/sessionClock";
import { serverCurrencyFormatter } from "../lib/currency-format";
import { decodeBasicEntities } from "../../shared/htmlText";
import { parseProjectKey } from "../../shared/projectKey";
import { CAMPAIGN_CANCELLED_LINE, exampleCampaignHead, isExampleProjectPage, progressLines, projectPageHead } from "../../shared/campaignProgress";
import { kindForItem, needTitle, needVerb } from "../../shared/crowdpoolNeedAction";
import { needWindowPassed } from "../../shared/needWindow";
import { placeLine } from "../../shared/placeLine";
import {
  AMORA_VILLAGE_URL,
  VILLAGE_OS_HEAD,
  VILLAGE_OS_HOST_PATH,
  VILLAGE_OS_OFFER,
  VILLAGE_OS_PATH,
  VILLAGE_OS_SERVED_FACTS,
  notEligibleCopy,
  servedLines,
  servedLinesWithoutCode,
  type NotEligibleCopy,
} from "../../shared/villageOsOffer";
import {
  LEARN_ARTICLES,
  getLearnArticle,
  parseInline,
  stripInline,
  type LearnArticle,
  type LearnSection,
} from "@shared/learnContent";
import { ORG_REF, WEBSITE_REF } from "@shared/entities";
import { CONNECT_NOTE } from "@shared/machinePages";

const SITE = "https://regencivics.earth";

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Plain text / light markdown to paragraphs. Forum content is user text;
// escape everything, then restore simple paragraph structure.
function textToHtml(text: string): string {
  return escapeHtml(text)
    .split(/\n{2,}/)
    .map((block) => `<p>${block.replace(/\n/g, "<br/>")}</p>`)
    .join("\n");
}

export type CrawlerContent = {
  title?: string;
  description?: string;
  bodyHtml: string;
  jsonld?: object;
  /**
   * The page's canonical path when it differs from the request path. A
   * project page answers any slug for its id, so an old slug names the
   * current one as canonical (server/_core/vite.ts).
   */
  canonicalPath?: string;
  /**
   * What the page asks of search engines, when it asks to be left out: the
   * value of its robots tag. Set on a page the app itself marks noindex, so
   * the head it is served with says what the app says once it has loaded
   * (server/_core/vite.ts). Every other page keeps the shell's own tag.
   */
  robots?: string;
};

// Wrap content the same way the blog prerender does: visible to no-JS
// crawlers via <noscript>, present in the DOM for HTML-fetching bots via
// the off-screen div, invisible to humans once React mounts.
export function wrapForInjection(innerHtml: string): string {
  return `
    <noscript>${innerHtml}</noscript>
    <div id="__crawler_content__" style="position:absolute;left:-99999px;top:auto;width:1px;height:1px;overflow:hidden;" aria-hidden="true">${innerHtml}</div>
  `;
}

// ── Static page prose ────────────────────────────────────────────────────────
// Answer-first: the opening sentences answer "what is this page" directly.
// Written to match the live site copy. Plain language.
//
// A fixed entry says nothing about live sessions: whether one is ahead is a
// switch an admin flips with no deploy, and these words are fixed at build. A
// page that speaks of sessions is built when it is asked for instead
// (/schedule, /play, /campaigns, and the Season pages in crawler-season.ts).
// server/crawler-schedule.test.ts reads every entry here, on a date in each
// state of the applications window, and fails on a sentence that promises a
// session or tells a reader to follow or watch one.
//
// Every sentence about the cooperative comes from COOP (shared/fund.ts), and a
// page that describes it carries COOP.notAnOffer once. Until 2026-09-27 this
// block described a fund with a return target, which search engines and AI
// assistants read and repeated; scripts/check-fund-claims.mjs now fails the
// build if that language comes back here.

/** The crowdpool lane's binding wording, used verbatim wherever this prose describes crowdpooling. */
const CROWDPOOLING = CROWDPOOLING_WORDING;

/** "A cooperative regenerative society" reads as a subtitle after a colon. */
const COOP_TAGLINE_LOWER = COOP.tagline.charAt(0).toLowerCase() + COOP.tagline.slice(1);

const COOP_PRINCIPLES_HTML = `<ul>
          ${COOP.designPrinciples
            .map((p) => `<li><strong>${escapeHtml(p.title)}.</strong> ${escapeHtml(p.body)}</li>`)
            .join("\n          ")}
        </ul>`;

/**
 * Where applications stand, for a fixed entry. It is the status every page
 * shows (shared/applicationWindow.ts), without the two lines of that status
 * that speak of the sessions. A fixed entry reads no pause switch, so it can
 * say neither of them truthfully through a pause:
 *
 *   - While a Season takes rolling applications, the status goes on to say
 *     what being accepted means, and that sentence tells a project to watch
 *     the sessions. The entry keeps the line that says applications are open.
 *     The sentence is served where the pause can be said beside it, on
 *     /season2 and /season-schedule (crawler-season.ts).
 *   - While the status says anyone can follow along live, the entry keeps
 *     the closed line and the two lines that follow it, and leaves the
 *     invitation out.
 */
const APPLICATIONS_FIXED = APPLICATIONS.rolling
  ? APPLICATIONS_HEADLINE
  : APPLICATIONS.followAlong
    ? `${APPLICATIONS_CLOSED_LINE} ${CROWDPOOL_ROUND_LINE} ${NEXT_SEASON_LINE}`
    : APPLICATIONS_STATUS;

/**
 * Sentences copied word for word from two pages, for the two places below
 * that say how to join: client/src/pages/Ally.tsx (the page's button and the
 * first of its steps) and client/src/pages/Network.tsx (its closing section).
 * server/crawler-network.test.ts reads both files and fails when one of these
 * is no longer in its page.
 */
export const ALLY_PAGE_WORDS = {
  /** The title of the page's card on raising funds as an alliance. */
  fundraiseTitle: "Fundraise Together",
  applyLink: "Apply as Alliance Partner",
  applyStep: "Submit your organization's profile, areas of expertise, and how you want to contribute. We review applications on a rolling basis.",
} as const;

export const NETWORK_PAGE_WORDS = {
  joinHeading: "Put your land project on this page",
  join: "Design your game in one conversation, watch a first draft come back, then build it out with your team over three to six months. You own the result.",
  howLink: "How custom games work",
  intakeLink: "Start the intake",
} as const;

/** A page's own sentence (page-quotes.ts), as it goes into the words. */
function quoted(quote: PageQuote): string {
  return escapeHtml(quote.text);
}

/**
 * /glossary: the terms served, in this order, each with the definition the
 * page brings along (shared/glossaryTerms.ts). A name that is not in that list
 * fails when this module loads. The page also reads the terms the community has
 * approved, and one of those replaces a built-in term of the same name. These
 * words do not read them.
 */
const SERVED_GLOSSARY: { term: string; definition: string; url?: string }[] = [
  "ReGenerative Renaissance",
  "Infinite Game",
  "Ecovillage",
  "Bioregion",
  "HEIST Framework",
  "9 Forms of Capital",
  "Health Capital",
  "Crowd-Pooling",
  "Quest",
  "Hypha DAO",
  "Base Blockchain",
].map((name) => {
  const entry = GLOSSARY_TERMS.find((e) => e.term === name);
  if (!entry) throw new Error(`/glossary no longer has the term ${name}`);
  // Two terms have an article of their own on this site, and the page links it.
  const article = entry.relatedLink?.startsWith("/learn/") ? entry.relatedLink : undefined;
  return { term: entry.term, definition: entry.definition, url: article && `${SITE}${article}` };
});

/** Three terms the page does not have yet. */
const MORE_GLOSSARY: { term: string; definition: string; url?: string }[] = [
  { term: "Intentional community", definition: "A group of people who choose to live together or share resources around common values, spanning ecovillages, cohousing, land cooperatives, and community land trusts." },
  { term: "Regenerative finance (ReFi)", definition: "Financial systems designed to fund the restoration of ecosystems and communities." },
  { term: "Regenerative ikigai", definition: "The intersection of what you love, what you are good at, what the world needs, and what you can be paid for, applied to planetary restoration." },
];

const GLOSSARY = [...SERVED_GLOSSARY, ...MORE_GLOSSARY];

const PAGE_CONTENT: Record<string, { html: string; jsonld?: object }> = {
  "/": {
    html: `
      <article>
        <h1>ReGen Civics: tools and a game for the Regenerative Renaissance</h1>
        <p>${escapeHtml(SITE_TAGLINE)} ${escapeHtml(NEEDS_SECTION.body)}</p>
        <p>ReGen Civics builds the tools and runs the in-real-life game that regenerative land projects use today: ecovillages, regenerative farms, intentional communities, and restoration projects healing their land and bioregions. We run a 13-week incubator, coordinate crowdpooling for land projects, and operate a quest-based game where anyone can contribute to real-world regeneration and earn tokens for verified work.</p>
        <p>Founded in 2023, ReGen Civics grew out of the SEEDS regenerative economy movement. It starts from one idea: healthier lands lead to healthier people.</p>
        <h2>Four ways in</h2>
        <ul>
          <li><a href="/apply">Land projects</a> apply to the incubator for governance tools, economic design, and a crowdpool launch with their cohort.</li>
          <li><a href="/crowd-pooling">Contributors</a> back land projects through crowdpooling. ${escapeHtml(CROWDPOOLING)}</li>
          <li><a href="/ally">Alliance partners</a> join the network of organizations co-creating the Regenerative Renaissance.</li>
          <li><a href="/quest">Players</a> complete quests that move healing into the world and earn $ReGen tokens.</li>
        </ul>
        <h2>The cooperative treasury, in formation</h2>
        <p>${escapeHtml(COOP.statement)}</p>
        <p>Anyone can <a href="/loi">sign a letter of intent</a> to commit financial capital, for any amount. ${escapeHtml(COOP.loiPromise)}</p>
        <p>${escapeHtml(COOP.notAnOffer)}</p>
        <p>Explore <a href="/fund">the cooperative</a>, <a href="/game">the game</a>, <a href="/community">the community forum</a>, and <a href="/glossary">the glossary</a>.</p>
      </article>
    `,
  },
  "/fund": {
    html: `
      <article>
        <h1>The ${escapeHtml(COOP.name)}: ${escapeHtml(COOP_TAGLINE_LOWER)}</h1>
        <p><strong>${escapeHtml(COOP.statusLabel)}.</strong> ${escapeHtml(COOP.statement)}</p>
        <h2>How it is being designed to work</h2>
        <p>${escapeHtml(COOP.designPrinciplesNote)}</p>
        ${COOP_PRINCIPLES_HTML}
        <h2>Where it stands</h2>
        <p>${escapeHtml(COOP.launch)} ${escapeHtml(COOP.whereItStands)}</p>
        <p>${escapeHtml(COOP.entities)}</p>
        <h2>Tokens</h2>
        <p>${escapeHtml(COOP.tokensNote)} ${escapeHtml(COOP.coopTokens.rcivics)} ${escapeHtml(COOP.coopTokens.rcvoice)}</p>
        <h2>Sign a letter of intent</h2>
        <p>Land projects, people, organizations and funders can <a href="/loi">sign a letter of intent</a> to commit financial capital, for any amount. ${escapeHtml(COOP.loiPromise)} People bringing land, skills or time can <a href="/loi?path=interest">tell us they're interested</a>. ${escapeHtml(COOP.interestPromise)}</p>
        <p>${escapeHtml(COOP.notAnOffer)}</p>
        <p>Read <a href="/opportunity">the full picture</a>, <a href="/learn/nine-forms-of-capital">the nine forms of capital</a>, and <a href="/disclaimers">the disclaimers</a>.</p>
      </article>
    `,
  },
  "/game": {
    html: `
      <article>
        <h1>The Infinite Game: play for the Regenerative Renaissance</h1>
        <p>The ReGen Civics game is a real-world game where completing quests produces measurable regenerative impact: growing food, restoring soil, building community, sharing knowledge, healing land and people. Players earn $ReGen tokens for verified contributions, and those contributions compound into reputation and governance voice in the Game.</p>
        <p>Unlike finite games played to win, infinite games are played to continue playing. We design systems for lasting positive impact that compounds across generations.</p>
        <h2>How to play</h2>
        <ul>
          <li>Browse the <a href="/quest">quest board</a>. ${quoted(PAGE_WORDS["/game"].anyOrder)}.</li>
          <li>Complete the actions and submit proof: photos, stories, data.</li>
        </ul>
        <p>${escapeHtml(QUESTS_MEANWHILE)}</p>
        <p>See <a href="/tokenomics">tokenomics</a>, <a href="/game-mechanics">game mechanics</a>, and <a href="/bounties">the bounties marketplace</a>.</p>
      </article>
    `,
  },
  "/opportunity": {
    html: `
      <article>
        <h1>The ${escapeHtml(COOP.name)}: ${escapeHtml(COOP_TAGLINE_LOWER)}</h1>
        <p>${escapeHtml(COOP.statement)}</p>
        <p>${escapeHtml(COOP.whereItStands)} Land projects, people, organizations and funders can <a href="/loi">sign a letter of intent</a> to commit financial capital, for any amount. ${escapeHtml(COOP.loiPromise)}</p>
        <h2>How land projects co-own each other</h2>
        <p>The cooperative treasury is how land projects and people pool their resources into the network of land projects. The treasury would hold a shared stake in the land projects the members choose to back, and every member would own a share of the cooperative, so each land project in the network would co-own a piece of every other one.</p>
        <h2>How the treasury would be used</h2>
        <p>The proposed split is 60% to shared stakes in operating land projects, 30% to the alliance organizations that build what land projects need, and 10% to young companies building tools for the transition. The founding members set the real split. Land projects are chosen through a first look, a site visit, a financial review, an impact check, a council review and a member vote, one member one vote.</p>
        <h2>${escapeHtml(COOP_LINEAGE_HEADING)}</h2>
        <p>ReGen Civics grew out of the SEEDS regenerative economy movement. The Game's governance runs on Hypha DAO on the Base network. Season 1 was the first incubator, in ${SEASON_ONE.year}: ${SEASON_ONE.applied} land projects applied, ${SEASON_ONE.presented} presented, and ${SEASON_ONE.selected} were selected. Season 2 opened at the September 2026 equinox. The cooperative itself has no record yet, because it does not exist yet.</p>
        <h2>The design principles</h2>
        <p>${escapeHtml(COOP.designPrinciplesNote)}</p>
        ${COOP_PRINCIPLES_HTML}
        <p>${escapeHtml(COOP.notAnOffer)}</p>
        <p>Read <a href="/fund">the cooperative overview</a>, meet <a href="/land">the land projects</a>, or see <a href="/seasons">how the seasons work</a>.</p>
      </article>
    `,
  },
  "/governance": {
    html: `
      <article>
        <h1>${quoted(PAGE_WORDS["/governance"].heading)}</h1>
        <p>ReGen Civics uses voice-based governance: decision power in the Game flows from verified contribution. RGVoice is the Game's governance token. It governs the ReGen Game (quests, community, game economics), and it is earned through participation, never purchased. ${quoted(PAGE_WORDS["/governance"].whereVotesHappen)} ${escapeHtml(COOP.coopTokens.rcvoice)}</p>
        <p>${quoted(PAGE_WORDS["/governance"].proposals)} Anyone can read the proposals in <a href="/assembly">the Assembly</a> and the conversations in <a href="/community">the forum</a>. The result is governance that stays accountable to the people doing the regenerative work and to the land itself.</p>
      </article>
    `,
  },
  "/tokenomics": {
    html: `
      <article>
        <h1>Tokenomics: the four ReGen Civics tokens</h1>
        <p>ReGen Civics has four tokens. Two belong to the Game and are in use today. Two come from the earlier fund design. ${escapeHtml(COOP.tokensNote)}</p>
        <ul>
          <li><strong>$ReGen</strong>: tracks contributions in the ReGen Game. ${quoted(PAGE_WORDS["/tokenomics"].regenEarned)}.</li>
          <li><strong>RGVoice</strong>: governance voice in the ReGen Game. Earned through participation, never purchased.</li>
          <li><strong>$RCivics</strong>: ${escapeHtml(COOP.coopTokens.rcivics)}</li>
          <li><strong>RCVoice</strong>: ${escapeHtml(COOP.coopTokens.rcvoice)}</li>
        </ul>
        <p>${quoted(PAGE_WORDS["/tokenomics"].recorded)} ${quoted(PAGE_WORDS["/tokenomics"].onHypha)} See the <a href="/game">game</a>, <a href="/governance">governance</a>, and <a href="/bionomics">bionomics</a> for how the Game's tokens work.</p>
      </article>
    `,
  },
  "/bionomics": {
    html: `
      <article>
        <h1>Bionomics: an economy modelled on living systems</h1>
        <p>Bionomics is our name for an economic system that works the way ecosystems work: value flows in cycles, waste becomes food, diversity creates resilience, and health compounds.</p>
        <p>${quoted(PAGE_WORDS["/bionomics"].fourReturns)}</p>
        <p>${quoted(PAGE_WORDS["/bionomics"].vouchersAhead)}</p>
        <p>See <a href="/learn/nine-forms-of-capital">the nine forms of capital</a>, <a href="/tokenomics">tokenomics</a> for the token mechanics, and <a href="/glossary">the glossary</a> for the full vocabulary.</p>
      </article>
    `,
  },
  "/glossary": {
    html: `
      <article>
        <h1>Glossary: the vocabulary of the Regenerative Renaissance</h1>
        ${GLOSSARY.map((g) => {
          const more = g.url ? ` <a href="${g.url.slice(SITE.length)}">Read more</a>.` : "";
          return `<p><strong>${escapeHtml(g.term)}:</strong> ${escapeHtml(g.definition)}${more}</p>`;
        }).join("\n        ")}
      </article>
    `,
    jsonld: {
      "@context": "https://schema.org",
      "@type": "DefinedTermSet",
      name: "ReGen Civics Glossary",
      url: `${SITE}/glossary`,
      hasDefinedTerm: GLOSSARY.map((g) => ({
        "@type": "DefinedTerm",
        name: g.term,
        description: g.definition,
        ...(g.url ? { url: g.url } : {}),
      })),
    },
  },
  // No "/assembly" here: what it says of the proposals and of the Evolution
  // Engine comes from rows, so it is built when it is asked for
  // (assemblyContent, below).
  "/apply": {
    html: `
      <article>
        <h1>Apply to the ReGen Civics incubator</h1>
        <p>The incubator is a 13-week program for regenerative land projects: ecovillages, farms, restoration projects, and intentional communities that want governance structures, economic design, and a crowdpool launch with their cohort. Season 2 began in September 2026. ${escapeHtml(APPLICATIONS_FIXED)}</p>
        <h2>What the program covers</h2>
        <ul>
          ${SEASON2_CURRICULUM.map((ep) => `<li>Week ${ep.week}: ${escapeHtml(ep.title)}.</li>`).join("\n          ")}
        </ul>
        <p><strong>What support do projects get?</strong> Governance frameworks, token economics design, crowdpool preparation, legal templates, and access to the alliance network. <strong>Do projects retain ownership?</strong> Yes, always. Read <a href="/seasons">how seasons work</a> and <a href="/blog/how-to-apply-for-season-2">the application guide</a>, then apply on this page.</p>
      </article>
    `,
  },
  // Read from shared/regenYear.ts, the same definition the page renders. This
  // block used to say Season 1 graduated in 2025 and 2026; it ran in 2022 (43
  // applications, 16 presented, 13 selected, per Rye 2026-09-24).
  "/seasons": {
    html: `
      <article>
        <h1>Seasons: the ReGen Civics Year</h1>
        <p>ReGen Civics runs on a yearly wheel of four seasons named for what they are for: Design, Resource, Build, and Rest. They loosely follow winter, spring, summer, and fall, and turn at the solstices and equinoxes with a recap and passoff; the September one is the Handoff Festival, when the outgoing cohort hands the wheel to the new one on Selection Day. Each numbered Season starts with a Design Season and a new cohort of regenerative land projects and follows it once around the wheel. Timelines are loose in this first full turn and adjust to what the year needs.</p>
        <ul>
          ${REGEN_SEASON_ORDER.map((key) => {
            const s = REGEN_SEASONS[key];
            return `<li><strong>${escapeHtml(s.title)} (${escapeHtml(s.pattern.toLowerCase())}).</strong> ${escapeHtml(s.summary)}</li>`;
          }).join("\n          ")}
        </ul>
        <p>Season 1 was the first incubator, in ${SEASON_ONE.year}: ${SEASON_ONE.applied} land projects applied, ${SEASON_ONE.presented} presented, and ${SEASON_ONE.selected} were selected. A long stretch of building the tools followed. Season 2 opened at the September 2026 equinox with a public Selection Day. The cohort and every community project that's ready launch a shared crowdpool at the March equinox. ${escapeHtml(APPLICATIONS_FIXED)} <a href="/apply">Apply here</a>. To see what a season looks like from the inside, read <a href="/blog/remembering-season-1">Remembering Season 1</a>.</p>
      </article>
    `,
  },
  "/land": {
    html: `
      <article>
        <h1>Land projects in the ReGen Civics network</h1>
        <p>${quoted(PAGE_WORDS["/land"].design)} ${quoted(PAGE_WORDS["/land"].gather)}</p>
        <p>ReGen Civics supports regenerative land projects around the world: ${quoted(PAGE_WORDS["/land"].kinds)}, each working to heal soil, water, biodiversity, and community while building a durable local economy.</p>
        <p>If you have land and want to build community or regenerate it, the incubator exists for exactly that. ${escapeHtml(APPLICATIONS_FIXED)} <a href="/apply">Apply here</a>. Explore projects on the <a href="/map">living map</a>, or see <a href="/crowd-pooling">how crowdpooling works</a>. ${escapeHtml(CROWDPOOLING)}</p>
      </article>
    `,
  },
  // /investor redirects here (Phase 0 route contract), so the interest page
  // carries the prose the old investor journey did.
  "/loi": {
    html: `
      <article>
        <h1>Sign a letter of intent to the ${escapeHtml(COOP.name)}</h1>
        <p>${escapeHtml(COOP.statement)}</p>
        <p>People, land projects, organizations and funders can use this page to sign a letter of intent to commit financial capital to the ${escapeHtml(COOP.treasuryName)}, for any amount. ${escapeHtml(COOP.loiPromise)}</p>
        <p>People bringing land, skills or time can tell us they're interested and which of the nine forms of capital they might bring. ${escapeHtml(COOP.interestPromise)}</p>
        <p>${escapeHtml(COOP.notAnOffer)}</p>
        <p>Read about <a href="/fund">the cooperative</a>, <a href="/learn/nine-forms-of-capital">the nine forms of capital</a>, and <a href="/seasons">the seasons</a>.</p>
      </article>
    `,
  },
  "/community": {
    html: `
      <article>
        <h1>The ReGen Civics community</h1>
        <p>The community forum is where regenerators, land projects, and alliance partners coordinate the Regenerative Renaissance: sharing what works on the land, forming teams, asking hard questions about governance and finance, and celebrating completed quests. All discussions are public and readable by anyone; each post serves its full thread content at /community/post/{id}.</p>
        <p>Browse <a href="/community/members">the member directory</a> or read <a href="/community/guidelines">the community guidelines</a>. Once you sign in, you can also find <a href="/community/seeking-team">people seeking teams</a>. Joining is free: create a profile and start contributing.</p>
      </article>
    `,
  },
  "/team": {
    html: `
      <article>
        <h1>The people behind ReGen Civics</h1>
        <p>ReGen Civics is built by a distributed community of contributors: community builders, developers, land stewards, game designers, and movement catalysts. ${quoted(PAGE_WORDS["/team"].noFaces)} The team works non-hierarchically, coordinating through the same governance and quest systems the platform offers to everyone else.</p>
      </article>
    `,
  },
  "/quest": {
    html: `
      <article>
        <h1>Quests: regenerative actions with real rewards</h1>
        ${pageCopy.quest.announcement ? `<p>${escapeHtml(pageCopy.quest.announcement)}</p>` : ""}
        <p>Quests are structured actions that produce measurable regenerative impact: gut health protocols, food forest planting, community building, ecological restoration, knowledge sharing. ${escapeHtml(QUESTS_MEANWHILE)}</p>
        <p>Quests range from personal healing practices to multi-week land projects. Browse the board, pick what matches your skills and place, and start playing the <a href="/game">Infinite Game</a>.</p>
      </article>
    `,
  },
  // No "/tools" here: it lists the tools in the library, so it is built from
  // the rows when it is asked for (toolsContent, below).

  "/ship": {
    html: `
      <article>
        <h1>The ReGen Ship: sail Cascadia, plant as you go</h1>
        <p>The ReGen Ship is a regenerative pirate ship you can book for a voyage: a 40-foot land yacht (2006 Fleetwood Revolution LE) with wood and stone trim, two bedrooms, two bathrooms, a full galley, Starlink, and spring water in her tanks. Built for a couple, up to four aboard in comfort, or five when at least three are children. She sails Cascadia: Crater Lake, Mount Shasta, hot springs, waterfalls, food forests, and the land projects of the ReGen Civics network.</p>
        <p>Every voyage carries a treasure chest of seeds. Everywhere you go, you plant, turning pine plantations back toward the food forests this land once knew. She anchors at The Sanctuary in Ashland, Oregon.</p>
        <h2>Voyages</h2>
        <ul>
          <li>The Standard Sail: one week through the Cascadia highlights.</li>
          <li>The Half Honeymoon and The Honeymoon: one or two weeks made for couples.</li>
          <li>The Full Lunar Cycle: four weeks, one whole moon aboard.</li>
        </ul>
        <p><a href="/ship/book">Book a voyage</a>, play <a href="/ship/quest">The ReGen Ship Quest</a> (regenerative actions on a public board, and a crew card friends can gift a rented week to), or read <a href="/blog/the-regen-ship">the ship's story</a>. She is the flagship of the ReGen Fleet: as more ships join, the fleet becomes a way to visit and serve land projects across the bioregion.</p>
      </article>
    `,
  },
  "/heal-the-land": {
    html: `
      <article>
        <h1>Heal the Land, Heal Ourselves</h1>
        <p>A community healing ministry of the Church of the Regenerative Earth, partnered with ReGen Civics.</p>
        <ul>
          <li><strong>Food Outreach.</strong> ${quoted(PAGE_WORDS["/heal-the-land"].food)}</li>
          <li><strong>Gardening Days.</strong> ${quoted(PAGE_WORDS["/heal-the-land"].gardening)}</li>
          <li><strong>Land Residency.</strong> ${quoted(PAGE_WORDS["/heal-the-land"].residency)}</li>
        </ul>
        <p>${quoted(PAGE_WORDS["/heal-the-land"].beliefs)}</p>
        <h2>For Land Project Sponsors</h2>
        <p>${quoted(PAGE_WORDS["/heal-the-land"].sponsors)} <a href="/land#heal-program">Partner with Us</a>.</p>
      </article>
    `,
  },

  // ── Routes the phase -2 agent baseline measured as blank ─────────────────
  // Each of the four below was an empty shell to any agent that does not run
  // JavaScript. The prose is taken from the live page, read in a browser on
  // 2026-09-27, and condensed: no claim here is written fresh. That rule is
  // the point rather than a style preference. The baseline caught models
  // inventing a "Village Subscription", a "whole systems village as a service
  // model" and "30+ organizations in the Alliance" against a registry holding
  // fifteen, and this file is exactly where an invention would be quoted back
  // as fact.

  // No "/season2" here: it speaks of the Season's live sessions, so it is built
  // when it is asked for (server/_core/crawler-season.ts).

  // A contributor's page (bundle 1, section 16.2): how helping works, from
  // the same constants the page reads, and one line for a land project.
  "/crowd-pooling": {
    html: `
      <article>
        <h1>Map your Character Gifts</h1>
        <p>${escapeHtml(CROWDPOOLING)}</p>
        <h2>How helping a land project works</h2>
        <p>${HOW_IT_WORKS.map((s) => escapeHtml(s.body)).join(" ")}</p>
        <p>Crowd pooling on this page is a character sheet. Name the gifts you could bring now and the roles you could take on later, then download a PDF or save the gift map to your profile. Every open need across every campaign is on <a href="/campaigns?tab=needs">the Needs tab</a>.</p>
        <p>Bringing a land project? <a href="/create-campaign#ready">See what it shows before its campaign opens</a>.</p>
      </article>
    `,
  },

  // The creator front door (bundle 1, section 16.1), built from shared
  // constants so it cannot drift. Titles only: an item's need and show text
  // stay off crawler prose (item 3's wording is Rye's open question).
  "/create-campaign": {
    html: `
      <article>
        <h1>Bring your land project to crowdpooling</h1>
        <p>${escapeHtml(START_DOOR.lede)} Apply for the season, get ready with the eight things the review checks, list what your project needs, and send it for review.</p>
        <h2>${escapeHtml(READINESS_TITLE)}</h2>
        <p>${escapeHtml(READINESS_INTRO)}</p>
        <ol>${CROWDPOOL_READINESS.map((i) => `<li>${escapeHtml(i.title)}</li>`).join("")}</ol>
        <p>Each item's full wording is on <a href="/create-campaign#ready">the page</a>. See <a href="/apply">how to apply</a> and <a href="/campaigns">the campaigns</a>.</p>
      </article>
    `,
  },

  "/game-mechanics": {
    html: `
      <article>
        <h1>Game mechanics: every variable visible and tunable</h1>
        <p>Every variable in the ReGen Games is visible and tunable. The page publishes live values and a simulator showing how a change would affect scoring, harvest shares and gratitude budgets.</p>
        <h2>Citizenship tiers</h2>
        <p>You grow into this society at your own pace. Everyone starts as an Explorer and earns deeper participation through real contribution. Each tier carries different powers, gratitude budgets and governance weight.</p>
        <p>The page covers live variables, how bounties are valued, the game simulator, gratitude system variables and the Living Tree. See also <a href="/game">the Infinite Game</a>, <a href="/bionomics">the living economy</a> and <a href="/glossary">the glossary</a>.</p>
      </article>
    `,
  },

  "/connect": {
    html: `
      <article>
        <h1>Connect: which path calls to you</h1>
        <p>${escapeHtml(CONNECT_NOTE)} More than one path can apply, and the form can be filled in more than once.</p>
        <h2>The seven paths</h2>
        <ul>
          ${Object.values(CONNECT_CARDS).map((card) => `<li><strong>${escapeHtml(card.title)}${card.title.endsWith("?") ? "" : ":"}</strong> ${"subtitle" in card ? `${escapeHtml(card.subtitle)}. ` : ""}${escapeHtml(card.description)}</li>`).join("\n          ")}
        </ul>
        <p>If you already have an account you can continue an existing application. See also <a href="/apply">applying to the incubator</a>, <a href="/loi">the cooperative treasury</a> and <a href="/schedule">the schedule</a>.</p>
      </article>
    `,
  },

  // No "/play" here: its last lines depend on whether an Open Access call is
  // ahead, so it is built when it is asked for (playContent, below).

  // "How to join" gives the page's first and third steps in the page's own
  // words (ALLY_PAGE_WORDS and page-quotes.ts). The page's other steps are not
  // here: one of them is a swap with ReGen Civics, and its words are not this
  // file's to write.
  "/ally": {
    html: `
      <article>
        <h1>The Alliance Network: for organizations supporting land projects</h1>
        <p>An alliance of organizations weaving a support network for regenerative land projects worldwide. Each organization brings something the others cannot, and pooled, that becomes real capacity for land projects. ${quoted(PAGE_WORDS["/ally"].pipeline)}</p>
        <h2>What joining gives an organization</h2>
        <ul>
          <li>Connection to land projects across the network.</li>
          <li>Shared infrastructure.</li>
          <li>Governance and voice in how the alliance runs.</li>
          <li>${escapeHtml(ALLY_PAGE_WORDS.fundraiseTitle)}: joint grant applications, pooled resources for shared infrastructure, and collective impact reports that larger funders can read.</li>
        </ul>
        <h2>How to join</h2>
        <p><a href="/apply/alliance">${escapeHtml(ALLY_PAGE_WORDS.applyLink)}</a>. ${escapeHtml(ALLY_PAGE_WORDS.applyStep)} ${quoted(PAGE_WORDS["/ally"].collaborate)} The alliance is looking for organizations across every domain needed to support regenerative land projects.</p>
        <p>See <a href="/land">the land projects your organization could support</a>, <a href="/crowd-pooling">crowd pooling</a>, <a href="/tools">the tools directory</a>, or <a href="/team">the people building this</a>.</p>
      </article>
    `,
  },

  // ── The Ship ─────────────────────────────────────────────────────────────
  // A real, bookable offering, and every sub-page of it was invisible to an
  // agent. Someone asking an assistant "where can I rent an RV in southern
  // Oregon" or "is there a sober, plant-based road trip I can book" was being
  // answered from everything except us.
  //
  // The rates below carry their own expiry ("through early April 2027")
  // exactly as the page states it, so a reader can tell for themselves whether
  // the number is still current. A price with no condition attached is the
  // kind of claim that goes stale silently and sends someone at a number that
  // no longer exists.

  "/ship/book": {
    html: `
      <article>
        <h1>Book a voyage aboard the ReGen Ship</h1>
        <p>The Ship is a 2006 Fleetwood Revolution, 40 feet, with solar, battery, water and propane systems. Her home anchorage is Ashland, Oregon. Voyages board Monday at 5pm and return the following Monday at 11am, and up to four weeks can be chained for a longer sail.</p>
        <h2>What it costs</h2>
        <p>Her full rate is 600 US dollars a night. Through early April 2027 that is 50 percent off, so 300 dollars a night, which is 2,100 dollars for a voyage week against a full rate of 4,200. Plus applicable taxes. Multi-week savings stack on top: 5 percent off two weeks, 10 percent off three, 15 percent off a month.</p>
        <p>The discount is a trial year, and it is discounted because she is twenty years old and carries her quirks honestly.</p>
        <h2>The turnover</h2>
        <p>The Keeper resets her on the Monday turnover between 11am and 5pm, topping up propane and water before the next crew boards. Tanks reset on every turnover, including between chained weeks.</p>
        <p>Read the <a href="/ship/terms">Voyage Covenant and rental terms</a> before booking: crew size, travel radius, included miles and the clean-vessel rules are all stated there. The <a href="/ship/guide">voyage guide</a> covers what to pack and how she drives.</p>
      </article>
    `,
  },

  "/ship/terms": {
    html: `
      <article>
        <h1>Voyage Covenant and rental terms</h1>
        <p>Version 1.0, effective 16 July 2026. These terms apply to every voyage aboard the ReGen Ship. The agreement is between the Church of the Regenerative Earth, also doing business as ReGen Civics, and the person who books plus every approved driver and guest aboard.</p>
        <h2>The voyage at a glance</h2>
        <ul>
          <li><strong>Voyage window.</strong> Monday 5pm to Monday 11am. Whole weeks, chain up to four.</li>
          <li><strong>Travel radius.</strong> 500 miles from Ashland, up to 1,250 miles on a four-week sail. Farther needs written permission first.</li>
          <li><strong>Miles included.</strong> 1,000 road miles, then 50 cents a mile.</li>
          <li><strong>Drivers.</strong> 25 or older, licensed, approved on Outdoorsy. Never drive after cannabis.</li>
          <li><strong>Crew size.</strong> Up to 4 aboard, or 5 when at least 3 are children.</li>
          <li><strong>Clean vessel.</strong> Meat, alcohol and smoke free inside, the whole voyage, unless agreed otherwise.</li>
          <li><strong>Pets.</strong> Not allowed as a rule. Exceptions need written approval and a pet fee.</li>
          <li><strong>Security deposit.</strong> 1,500 US dollars, refundable, held on Outdoorsy and returned after inspection.</li>
          <li><strong>Late return.</strong> 50 dollars an hour for the first 12 hours, then 600 dollars a day.</li>
          <li><strong>Her quirks.</strong> Rented as she is. A 2006; the leveling jacks are partly manual.</li>
        </ul>
        <p>The list above is the quick read. The full agreement on the page is what governs, and it should be read before sailing. Booking and current rates are at <a href="/ship/book">book a voyage</a>.</p>
      </article>
    `,
  },

  "/ship/guide": {
    html: `
      <article>
        <h1>The voyage guide: everything you need to sail her well</h1>
        <h2>Before you arrive</h2>
        <p>Pack light and pack clean. The Ship stocks her own soaps, cleaning materials, linens, towels and cookware, so most of that can stay at home. Bring clothes, a food plan and an open week. Read the water doctrine before packing a single toiletry, because it shapes what can and cannot come aboard.</p>
        <h2>The two-hour orientation</h2>
        <p>Every first-time crew starts with a two-hour orientation with the Ship Keeper: a walk of the whole ship, her systems hands-on, and the water doctrine, driving and turnover. Nothing in it is hard. The orientation is how it becomes second nature before you pull away.</p>
        <h2>Driving her: you are the captain</h2>
        <p>She is 40 feet long. The ship language exists to break the "just another car" mindset, because that mindset is dangerous in an RV. Wide turns, steer toward the center. The driver must be 25 or older, hold a valid license, be verified before the voyage, and be capable of driving a 40-foot vehicle on the chosen route. Staying on main roads and using the bikes around towns is strongly advised.</p>
        <p><strong>MCS: Mindful, Careful, Slow.</strong> Mindful is your full mind aware and present. Careful is your heart centered: never take the captain's seat angry, anxious or overwhelmed. Slow is taking it easy, because an accident causes far more traffic than going gently ever will.</p>
        <p><strong>The cannabis rule, plainly.</strong> She sails Oregon, Washington and California, where the sacrament is legal, and driving after partaking is never okay. You are liable for damages and the insurance deductible. Arrive, set up fully, confirm the Ship will not move again that day, and then enjoy what you enjoy.</p>
        <h2>Her quirks, honestly</h2>
        <p>She is twenty-plus years old and has the quirks of any ship her age. One leveling jack currently needs manual operation, and the jacks are a comfort rather than a requirement. Quirks like these are exactly why the trial year is discounted.</p>
        <p>See the <a href="/ship/terms">Voyage Covenant and rental terms</a> and <a href="/ship/book">open weeks and rates</a>.</p>
      </article>
    `,
  },

  "/custom-games": {
    html: `
      <article>
        <h1>Custom Games: a coordination game for your land project</h1>
        <p>A complete coordination game for a community, built on the same foundation as Amora and owned outright by the project running it. Three to five projects per season.</p>
        <h2>Who it is for</h2>
        <p><strong>Founders</strong> starting a land project who want clear agreements from day one: who decides, how money flows, how new people come in, written down and playable. <strong>Investors</strong> putting money into a land project who want a live window into decisions, money and progress without chasing anyone for updates.</p>
        <h2>The problem it addresses</h2>
        <p>Land projects fail on coordination long before they fail on permaculture. The soil improves, the gardens go in, and the project still unravels: coordination breaks first, then money opacity, then burnout in the two people carrying everything.</p>
        <p>Without a structure that can hold new people, every person who joins adds weight to the same two or three who carry the risk. More members should mean more capacity; instead it means more to hold, more to explain, more to chase. Structure is what turns willing people into contributing people, so the work spreads and the founders stop being the single point of failure.</p>
        <h2>Running in production</h2>
        <p>Amora is a regenerative village rising in Costa Rica and the first client. Their game runs today: four paths into the village, quests with consent-based crediting, a Gratitude currency, twelve stages of growth, a living map where every building traces back to a funded build or a claimed quest, and Maia, their own AI guide.</p>
        <h2>Build it yourselves</h2>
        <p>${quoted(PAGE_WORDS["/custom-games"].openSource)} ${quoted(PAGE_WORDS["/custom-games"].hosting)} See <a href="${VILLAGE_OS_PATH}">Village OS</a>, <a href="/season2">Season Two</a>, or <a href="/network">the network of games</a>.</p>
      </article>
    `,
  },

  // No "/loi" here on purpose. One landed on main first (see the entry above,
  // near the other fund pages) and it is the better of the two: it builds every
  // sentence from COOP in shared/fund.ts, so the cooperative's disclaimers
  // cannot drift between the page and the crawler. Mine hardcoded the same
  // sentences, which is exactly the drift that constants module exists to
  // prevent. Two lanes wrote this route on the same day and the duplicate key
  // failed CI with TS1117.

  "/calculator": {
    html: `
      <article>
        <h1>Contribution calculator: nine forms of capital</h1>
        <p>A tool for estimating the value of a contribution across the nine forms of capital, so a contribution that is not money can still be counted.</p>
        <p><strong>It is experimental, and the figures are not guaranteed rewards.</strong> The values are estimates to help someone think through their contributions holistically. It is impossible to fully quantify the intangible, and the argument for the tool is that if everyone uses the same one the results are more equitable. The calculator itself is evolved by proposals through the game.</p>
        <h2>What it counts</h2>
        <p>Financial capital covers direct contribution, funds raised or facilitated, revenue generated and costs saved, each with its own crediting standard. The other eight forms of capital are stepped through in turn, and a running total is carried across all nine.</p>
        <p>${escapeHtml(pageCopy.calculator.footer.body)} See <a href="/game-mechanics">game mechanics</a> for how contribution is valued in the wider game. Help given through a land project's crowdpooling campaign goes through that campaign's page and is recorded in the project's own token.</p>
      </article>
    `,
  },

  "/marketplace": {
    html: `
      <article>
        <h1>The Connection Hub: what you offer and what you need</h1>
        <p>${quoted(PAGE_WORDS["/marketplace"].share)} Members can list skills, resources, time, knowledge, land and capital, and can mark themselves as seeking collaborators or looking to join a project.</p>
        <p>Entries are shared from a member profile. Exchange also happens on LocalScale.org, which the hub links out to.</p>
        <p>Related ways to be matched to work: <a href="/bounties">open bounties</a>, <a href="/quest">the quest board</a> and <a href="/play">the player paths</a>.</p>
      </article>
    `,
  },
};

export function getStaticPageContent(reqPath: string): CrawlerContent | null {
  const entry = PAGE_CONTENT[reqPath];
  if (!entry) return null;
  return { bodyHtml: wrapForInjection(entry.html), jsonld: entry.jsonld };
}

// ── Learn hub: rendered from the shared content module ───────────────────────
// The React page (client/src/pages/LearnArticle.tsx) renders the same
// LearnArticle objects. One content source, two renderers, so what GPTBot
// fetches and what a human reads are the same words by construction.

function inlineToHtml(text: string): string {
  return parseInline(text)
    .map((t) =>
      t.type === "link"
        ? `<a href="${escapeHtml(t.href)}">${escapeHtml(t.label)}</a>`
        : escapeHtml(t.value),
    )
    .join("");
}

function sectionToHtml(s: LearnSection): string {
  const paras = (s.paragraphs || []).map((p) => `<p>${inlineToHtml(p)}</p>`).join("\n");
  const bullets = s.bullets?.length
    ? `<ul>${s.bullets.map((b) => `<li>${inlineToHtml(b)}</li>`).join("")}</ul>`
    : "";
  const table = s.table
    ? `<figure>
        <table>
          <caption>${escapeHtml(s.table.caption)}</caption>
          <thead><tr>${s.table.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join("")}</tr></thead>
          <tbody>${s.table.rows
            .map((r) => `<tr>${r.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`)
            .join("")}</tbody>
        </table>
        <figcaption>Source: ${
          s.table.sourceUrl
            ? `<a href="${escapeHtml(s.table.sourceUrl)}">${escapeHtml(s.table.source)}</a>`
            : escapeHtml(s.table.source)
        }</figcaption>
      </figure>`
    : "";
  const figure = s.figure
    ? `<figure>
        <p><strong>${escapeHtml(s.figure.value)}</strong> ${escapeHtml(s.figure.label)}</p>
        <figcaption>Source: ${
          s.figure.sourceUrl
            ? `<a href="${escapeHtml(s.figure.sourceUrl)}">${escapeHtml(s.figure.source)}</a>`
            : escapeHtml(s.figure.source)
        }</figcaption>
      </figure>`
    : "";
  return `<section>
      <h2>${escapeHtml(s.heading)}</h2>
      ${paras}
      ${bullets}
      ${table}
      ${figure}
    </section>`;
}

function learnArticleHtml(a: LearnArticle): string {
  const related = a.related
    .map((slug) => getLearnArticle(slug))
    .filter((x): x is LearnArticle => Boolean(x));

  return `
    <article>
      <h1>${escapeHtml(a.title)}</h1>
      <p><strong>${escapeHtml(stripInline(a.answer))}</strong></p>
      <p>By ${escapeHtml(a.author)}, ${escapeHtml(a.authorTitle)}.
        Published <time datetime="${a.published}">${a.published}</time>.
        Updated <time datetime="${a.updated}">${a.updated}</time>.</p>
      ${a.sections.map(sectionToHtml).join("\n")}
      <section>
        <h2>Questions people ask</h2>
        ${a.faqs.map((f) => `<h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(f.answer)}</p>`).join("\n")}
      </section>
      <section>
        <h2>Next step</h2>
        <ul>${a.nextSteps
          .map(
            (n) =>
              `<li><a href="${escapeHtml(n.href)}">${escapeHtml(n.label)}</a>: ${escapeHtml(n.blurb)}</li>`,
          )
          .join("")}</ul>
      </section>
      ${
        related.length
          ? `<section><h2>Related</h2><ul>${related
              .map((r) => `<li><a href="/learn/${r.slug}">${escapeHtml(r.title)}</a></li>`)
              .join("")}</ul></section>`
          : ""
      }
    </article>
  `;
}

function learnArticleJsonLd(a: LearnArticle): object {
  const url = `${SITE}/learn/${a.slug}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": `${url}#article`,
        headline: a.title,
        description: stripInline(a.answer),
        url,
        mainEntityOfPage: { "@type": "WebPage", "@id": url },
        author: { "@type": "Person", name: a.author, jobTitle: a.authorTitle },
        datePublished: a.published,
        dateModified: a.updated,
        publisher: ORG_REF,
        about: a.related.map((slug) => ({ "@type": "Thing", name: slug.replace(/-/g, " ") })),
      },
      {
        // Anchored to this URL so it wins over the shell's site-wide FAQPage,
        // which is scoped to the homepage in client/index.html.
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        url,
        mainEntityOfPage: { "@type": "WebPage", "@id": url },
        name: a.title,
        mainEntity: a.faqs.map((f) => ({
          "@type": "Question",
          name: f.question,
          acceptedAnswer: { "@type": "Answer", text: f.answer },
        })),
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "ReGen Civics", item: SITE },
          { "@type": "ListItem", position: 2, name: "Learn", item: `${SITE}/learn` },
          { "@type": "ListItem", position: 3, name: a.title, item: url },
        ],
      },
    ],
  };
}

function getLearnIndexContent(): CrawlerContent {
  const inner = `
    <article>
      <h1>Learn: practical answers for land projects and communities</h1>
      <p>Plain answers to the questions people ask before starting a community, funding a land project, or choosing how a group makes decisions. Written from what we run: a 13-week incubator for regenerative land projects, crowdpooling that accounts for what people bring to them, and a game that tracks contribution across nine forms of capital.</p>
      <ul>
        ${LEARN_ARTICLES.map(
          (a) =>
            `<li><a href="/learn/${a.slug}">${escapeHtml(a.title)}</a>: ${escapeHtml(stripInline(a.answer))}</li>`,
        ).join("\n")}
      </ul>
      <p>Start with <a href="/apply">the incubator</a>, <a href="/crowd-pooling">crowdpooling</a>, or <a href="/community">the community forum</a>.</p>
    </article>
  `;
  return {
    title: "Learn: Land, Community, Funding, Governance | ReGen Civics",
    description:
      "Practical answers on starting a community on your land, intentional community structures and funding, ecovillages, governance models, crowd pooling, and the nine forms of capital.",
    bodyHtml: wrapForInjection(inner),
    jsonld: {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "ReGen Civics Learn",
      url: `${SITE}/learn`,
      description:
        "Answer-first guides for land stewards, community founders, and funders of regenerative projects.",
      hasPart: LEARN_ARTICLES.map((a) => ({
        "@type": "Article",
        headline: a.title,
        url: `${SITE}/learn/${a.slug}`,
        description: stripInline(a.answer),
        datePublished: a.published,
        dateModified: a.updated,
        author: { "@type": "Person", name: a.author },
      })),
    },
  };
}

function getLearnContent(slug: string): CrawlerContent | null {
  const article = getLearnArticle(slug);
  if (!article) return null;
  return {
    title: `${article.metaTitle} | ReGen Civics`,
    description: article.metaDescription,
    bodyHtml: wrapForInjection(learnArticleHtml(article)),
    jsonld: learnArticleJsonLd(article),
  };
}

// ── Forum posts: DB-driven, cached ──────────────────────────────────────────
const FORUM_CACHE_TTL_MS = 10 * 60 * 1000;
const FORUM_CACHE_MAX = 500;
const forumCache = new Map<number, { at: number; value: CrawlerContent | null }>();

export async function getForumPostContent(id: number): Promise<CrawlerContent | null> {
  const cached = forumCache.get(id);
  if (cached && Date.now() - cached.at < FORUM_CACHE_TTL_MS) return cached.value;

  let value: CrawlerContent | null = null;
  try {
    const post = await db.getForumPostSnapshot(id);
    if (post) {
      const replies = await db.listForumReplies(id);
      const authorIds = [post.authorId, ...replies.map((r) => r.authorId)];
      const [authors, cats] = await Promise.all([
        db.getUsersByIds(authorIds),
        db.listForumCategories(),
      ]);
      const categorySlug = cats.find((c) => c.id === post.categoryId)?.slug;
      const team = landProjectTeamAttribution(categorySlug);
      const authorName = (uid: number) => authors[uid]?.name || "Anonymous";
      const postAuthorName = team?.authorName || authorName(post.authorId);
      const url = `${SITE}/community/post/${id}`;
      const iso = (d: Date | string | null | undefined) =>
        d ? new Date(d).toISOString() : undefined;

      const repliesHtml = replies
        .map(
          (r) => `
          <section>
            <h3>Reply from ${escapeHtml(authorName(r.authorId))}</h3>
            ${textToHtml(r.content)}
          </section>`,
        )
        .join("\n");

      const inner = `
        <article>
          <h1>${escapeHtml(post.title)}</h1>
          <p>Posted by ${escapeHtml(postAuthorName)} in the ReGen Civics community forum.</p>
          ${textToHtml(post.content)}
          ${replies.length ? `<h2>${replies.length} ${replies.length === 1 ? "reply" : "replies"}</h2>` : ""}
          ${repliesHtml}
        </article>
      `;

      const jsonld = {
        "@context": "https://schema.org",
        "@type": "DiscussionForumPosting",
        headline: post.title,
        text: post.content.slice(0, 2000),
        url,
        mainEntityOfPage: { "@type": "WebPage", "@id": url },
        author: team
          ? { "@type": "Organization", name: TEAM_USER_NAME }
          : jsonLdAuthor(authors[post.authorId]),
        datePublished: iso(post.createdAt),
        commentCount: replies.length,
        comment: replies.slice(0, 50).map((r) => ({
          "@type": "Comment",
          text: r.content.slice(0, 1000),
          author: jsonLdAuthor(authors[r.authorId]),
          dateCreated: iso(r.createdAt),
        })),
        publisher: ORG_REF,
      };

      const desc = post.content.replace(/\s+/g, " ").trim().slice(0, 160);
      value = {
        title: `${post.title} | ReGen Civics Community`,
        description: desc,
        bodyHtml: wrapForInjection(inner),
        jsonld,
      };
    }
  } catch (err) {
    console.warn(`[crawler-content] forum post ${id} render failed:`, (err as Error)?.message);
    value = null;
  }

  // Simple bounded cache: evict oldest entry when full.
  if (forumCache.size >= FORUM_CACHE_MAX) {
    const oldest = forumCache.keys().next().value;
    if (oldest !== undefined) forumCache.delete(oldest);
  }
  forumCache.set(id, { at: Date.now(), value });
  return value;
}

// ── Project pages: DB-driven, cached ────────────────────────────────────────
// /project/:key is the campaign page (build spec 2026-09-25, section 8.8).
// Keyed by the requested key; any slug for one id resolves to the same page,
// and canonicalPath names the real one.
const PROJECT_CACHE_TTL_MS = 10 * 60 * 1000;
const PROJECT_CACHE_MAX = 200;
const projectCache = new Map<string, { at: number; value: CrawlerContent | null }>();

/** Stored campaign text is entity-encoded once (sanitizeInput): decode, then escape. */
export function plain(s: string | null | undefined): string {
  return decodeBasicEntities(String(s ?? "")).trim();
}

/** A link to a project's own address, shown without its scheme. The address is checked before it gets here. */
function outsideLink(url: string): string {
  const shown = url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  return `<a href="${escapeHtml(url)}">${escapeHtml(shown)}</a>`;
}

export async function getProjectContent(key: string): Promise<CrawlerContent | null> {
  const cached = projectCache.get(key);
  if (cached && Date.now() - cached.at < PROJECT_CACHE_TTL_MS) return cached.value;

  let value: CrawlerContent | null = null;
  try {
    // Loaded on demand: the page read pulls in the campaigns router, which
    // the static and Learn routes never need.
    const { resolvePublicProjectPage } = await import("../lib/project-page");
    // A key that names an application says which one to ask about, so its
    // public facts are asked for beside the page read and the page waits no
    // longer for them. A key that names a campaign does not: its facts are
    // asked for once the page has said which application it belongs to.
    const named = parseProjectKey(key);
    const [page, factsBeside] = await Promise.all([
      resolvePublicProjectPage(key),
      named?.kind === "application" ? readProjectPublicFacts(named.id) : null,
    ]);
    if (page) {
      const name = plain(page.project.name) || "Land project";
      // One line for the place, as the page's own header draws it: a country
      // the location already ends on is said once.
      const place = placeLine(plain(page.project.location), plain(page.project.country));
      const url = `${SITE}${page.canonicalPath}`;
      const front = page.front;
      // An example campaign reads as an example here too, the way its page
      // shows EXAMPLE_BANNER to a visitor. The flag is already on the page
      // read: project.isDemo (every campaign shown is an example) and the
      // front campaign's own reading (progress.isExample). The page asks the
      // same function before it sets its own title.
      const isExample = isExampleProjectPage(page);

      let campaignHtml = "";
      let openLine: string | null = null;
      let descText = "";
      if (front) {
        const lines = progressLines(front.progress, serverCurrencyFormatter(front.currency));
        openLine = lines.open;
        descText = plain(front.description).replace(/\s+/g, " ");
        // A need whose window has passed takes no offers, so it is not asked
        // for: its card says so, and the Needs tab leaves it out.
        const open = front.items
          .filter((it) => {
            const np = front.progress.byNeed[it.id];
            return np && !np.filled && needVerb(kindForItem(it)) !== null && !needWindowPassed(it);
          })
          .slice(0, 12)
          .map((it) => {
            const np = front.progress.byNeed[it.id];
            return `<li>${escapeHtml(`${needVerb(kindForItem(it))}: ${plain(needTitle(it))} (${np.status.text})`)}</li>`;
          });
        // A real campaign's open needs are listed only while it is open for
        // offers, the rule its title follows (projectPageHead). Once it has
        // ended the words say how, in the line its page shows, and ask for
        // nothing. A cancelled campaign says so in its notice's own heading.
        const takingOffers = front.status === "active";
        const standing = takingOffers ? lines.open : front.status === "cancelled" ? CAMPAIGN_CANCELLED_LINE : lines.completion;
        // An example's figures are made up, so its words carry no amounts:
        // its own text, its needs under the Needs tab's example heading, and
        // what complete means on a real campaign.
        campaignHtml = isExample
          ? `
          <h2>${escapeHtml(plain(front.title))}</h2>
          ${textToHtml(plain(front.description))}
          ${open.length ? `<h2>${escapeHtml(NEEDS_TAB.examplesHeading)}</h2><ul>${open.join("")}</ul>` : ""}
          ${lines.completion ? `<p>${escapeHtml(lines.completion)}</p>` : ""}
        `
          : `
          <h2>${escapeHtml(plain(front.title))}</h2>
          ${textToHtml(plain(front.description))}
          <p>${escapeHtml(lines.inKind)}</p>
          <p>${escapeHtml(lines.money)}</p>
          ${standing ? `<p>${escapeHtml(standing)}</p>` : ""}
          ${takingOffers && open.length ? `<h2>What this project needs</h2><ul>${open.join("")}</ul>` : ""}
        `;
      }

      if (isExample) {
        // The head is the one the page sets once it loads
        // (exampleCampaignHead): the title is the example's share line, and
        // the description leads with the banner. The heading is that title
        // and the banner is the first paragraph. No Project node: a plain
        // WebPage that names the page as an example, with no figure in it.
        const head = exampleCampaignHead(name, descText);
        const inner = `
        <article>
          <h1>${escapeHtml(head.title)}</h1>
          <p>${escapeHtml(EXAMPLE_BANNER)}</p>
          ${place ? `<p>${escapeHtml(place)}</p>` : ""}
          ${campaignHtml}
        </article>
      `;
        value = {
          title: head.title,
          description: head.description,
          bodyHtml: wrapForInjection(inner),
          jsonld: {
            "@context": "https://schema.org",
            "@type": "WebPage",
            name: head.title,
            description: EXAMPLE_BANNER,
            url,
            isPartOf: WEBSITE_REF,
          },
          canonicalPath: page.canonicalPath,
        };
      } else {
        // A real project's public facts, as the public project feed already
        // publishes them (server/lib/project-public-facts.ts): its website
        // and video, when each is a whole http or https address of the
        // project's own. They are the ones asked for beside the page when
        // the key named this application, and are asked for now when it
        // named a campaign.
        const applicationId = page.project.applicationId;
        const facts =
          applicationId == null
            ? null
            : named?.kind === "application" && named.id === applicationId
              ? factsBeside
              : await readProjectPublicFacts(applicationId);
        const factItems = [
          facts?.websiteUrl ? `${escapeHtml(factLabel("websiteUrl"))}: ${outsideLink(facts.websiteUrl)}` : "",
          facts?.videoUrl ? `${escapeHtml(factLabel("videoUrl"))}: ${outsideLink(facts.videoUrl)}` : "",
        ].filter(Boolean);

        const inner = `
        <article>
          <h1>${escapeHtml(name)}</h1>
          ${place ? `<p>${escapeHtml(place)}</p>` : ""}
          ${factItems.length ? `<ul>${factItems.map((item) => `<li>${item}</li>`).join("")}</ul>` : ""}
          ${campaignHtml}
        </article>
      `;

        const jsonld = {
          "@context": "https://schema.org",
          "@type": "Project",
          name,
          ...(descText ? { description: descText.slice(0, 2000) } : {}),
          url,
          mainEntityOfPage: { "@type": "WebPage", "@id": url },
          ...(place ? { location: { "@type": "Place", name: place } } : {}),
          ...(facts?.websiteUrl ? { sameAs: [facts.websiteUrl] } : {}),
          publisher: ORG_REF,
        };

        // The head is the one the page sets once it loads (projectPageHead):
        // it asks for contributions only while the campaign is open for
        // offers, and its description ends on a whole piece of the campaign's
        // text. With no campaign text to describe the page, it is described
        // by the project's own name and place, which is all the page itself
        // is given, and by what the page is: a land project on ReGen Civics.
        const head = projectPageHead(name, {
          place,
          campaign: front ? { status: front.status, openLine, text: descText } : null,
        });
        value = {
          title: head.title,
          description: head.description,
          bodyHtml: wrapForInjection(inner),
          jsonld,
          canonicalPath: page.canonicalPath,
        };
      }
    }
  } catch (err) {
    console.warn(`[crawler-content] project page render failed:`, (err as Error)?.message);
    value = null;
  }

  // Simple bounded cache: evict oldest entry when full.
  if (projectCache.size >= PROJECT_CACHE_MAX) {
    const oldest = projectCache.keys().next().value;
    if (oldest !== undefined) projectCache.delete(oldest);
  }
  projectCache.set(key, { at: Date.now(), value });
  return value;
}

// ── The network of games: registry-driven, cached upstream ───────────────────
/**
 * /network, the other half of the foundation credit.
 *
 * Every custom game we deliver carries a credit line linking back here
 * (shared/foundationCredit.ts). This page links back out to each game, which is
 * what makes it a network rather than a one-way footer. The outbound links have
 * to be in the HTML a crawler fetches, so they are rendered here at request time
 * rather than by the React page: same reason the credit itself is injected on
 * the game's side.
 *
 * No caching layer of its own. getNetworkFeed() already caches for ten minutes,
 * and building this string from it is cheap.
 */
export async function getNetworkPageContent(): Promise<CrawlerContent | null> {
  try {
    const feed = await getNetworkFeed();
    const url = `${SITE}/network`;

    const entries = feed.games
      .map((g) => {
        const projectLink = g.projectUrl
          ? ` Project site: <a href="${escapeHtml(g.projectUrl)}">${escapeHtml(g.projectUrl.replace(/^https?:\/\//, ""))}</a>.`
          : "";
        const count =
          g.feed && g.feed.projectCount > 0
            ? ` Publishes ${g.feed.projectCount} project${g.feed.projectCount === 1 ? "" : "s"} to the federation feed.`
            : "";
        const state = g.status === "live" ? "Live" : "In build";
        return `
        <section>
          <h3><a href="${escapeHtml(g.url)}">${escapeHtml(g.name)}</a></h3>
          <p>${escapeHtml(g.blurb)} ${escapeHtml(g.location)}. ${state} since ${escapeHtml(g.since)}.${count}${projectLink}</p>
        </section>`;
      })
      .join("\n");

    const inner = `
      <article>
        <h1>The ReGen Civics network of regenerative games</h1>
        <p>Land projects run their own coordination game: a web app on their domain, in their brand, holding their data, that shows residents, business builders, core team, and investors how the project actually works. Each game below was built with ReGen Civics and is owned outright by the project running it. ${feed.games.length} ${feed.games.length === 1 ? "game is" : "games are"} in the network today.</p>
        <h2>Games in the network</h2>
        ${entries}
        <h2>${escapeHtml(NETWORK_PAGE_WORDS.joinHeading)}</h2>
        <p>${escapeHtml(NETWORK_PAGE_WORDS.join)} <a href="/custom-games">${escapeHtml(NETWORK_PAGE_WORDS.howLink)}</a>. <a href="/custom-games/apply">${escapeHtml(NETWORK_PAGE_WORDS.intakeLink)}</a>.</p>
        <p>ReGen Civics publishes a machine-readable directory of land projects at <a href="/api/federation/projects.json">/api/federation/projects.json</a>, and a game can publish its own at the same path on its own domain.</p>
      </article>
    `;

    const jsonld = {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "The ReGen Civics network of regenerative games",
      description: feed.description,
      url,
      isPartOf: WEBSITE_REF,
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: feed.games.length,
        itemListElement: feed.games.map((g, i) => ({
          "@type": "ListItem",
          position: i + 1,
          item: {
            "@type": "WebSite",
            name: g.name,
            url: g.url,
            description: g.blurb,
            ...(g.location ? { about: { "@type": "Place", name: g.location } } : {}),
          },
        })),
      },
      publisher: ORG_REF,
    };

    return {
      title: "The Network of Regenerative Games: ReGen Civics",
      description:
        "Land projects running their own coordination game, built with ReGen Civics and owned outright by the project.",
      bodyHtml: wrapForInjection(inner),
      jsonld,
    };
  } catch (err) {
    console.warn("[crawler-content] network page render failed:", (err as Error)?.message);
    return null;
  }
}

// ── Where the live sessions stand ────────────────────────────────────────────
// Season Two and the Open Access calls each have a switch an admin flips on
// Admin > Events, with no deploy (shared/livePause.ts), and the Season's weeks
// are rows that come and go with it (server/lib/seasonSchedule.ts). Every page
// here that says anything about live sessions asks this one reader, so the
// pages share one answer and one trip to the database.
//
// What a page may say is decided the way the pages themselves decide it. An
// invitation to a session is written only while one is on the calendar and its
// series reads running. Through a pause the page says what the site says, and
// between dates it points to the recordings. With no answer it says nothing
// about live sessions at all: it never guesses.
//
// /schedule is the one page that lists dated sessions, so it goes by the rows
// of the events table as well as by this reading (scheduleContent). A session
// it can read is listed whether or not the switches answer: a pause cancels
// its series' rows, and a cancelled row is not among the ones read. With no
// answer from the switches it says no pause.
//
// One read is five questions asked side by side, so one wait on the database:
// the two switches, and the Season's rows, its switch and its settings. The
// answer is kept for five minutes and shared by every page. A read that fails,
// or takes longer than two seconds, counts as no answer and is asked again
// after half a minute: most of these pages asked the database nothing until
// now, and none of them waits on one that is slow to answer.
const LIVE_KEPT_MS = 5 * 60 * 1000;
const LIVE_RETRY_MS = 30 * 1000;
const LIVE_READ_LIMIT_MS = 2000;

/** Where the active Season's weekly sessions stand (server/lib/seasonSchedule.ts). */
export type SeasonStanding = Awaited<ReturnType<typeof seasonStanding>>;

/** What was read about the live sessions. A part is null when it could not be read. */
export type LiveSessions = {
  /** Which series are paused. */
  pause: LivePauseStatus | null;
  /** Where the active Season stands: its phase, the weeks that ran and the next one. */
  season: SeasonStanding | null;
};

/** No answer: what a page gets when nothing could be read. */
export const NO_LIVE_ANSWER: LiveSessions = { pause: null, season: null };

let liveRead: { until: number; value: Promise<LiveSessions> } | null = null;

/** One part of the answer, or null when its read fails. */
async function orNull<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch {
    return null;
  }
}

async function askLive(): Promise<LiveSessions> {
  try {
    // With no database there is no answer: the readers below would report
    // every series as running.
    const database = await db.getDb();
    if (!database) return NO_LIVE_ANSWER;
    // Loaded on demand, like the project page read: the Season's module brings
    // in its letters and its sync, which no other route here needs.
    const { seasonStanding: standing } = await import("../lib/seasonSchedule");
    return await withLimit(LIVE_READ_LIMIT_MS, async () => {
      const [pause, season] = await Promise.all([
        orNull(() => livePauseStatus()),
        orNull(() => standing(database, SEASON_SCHEDULES[ACTIVE_SEASON], new Date())),
      ]);
      return { pause, season };
    });
  } catch {
    return NO_LIVE_ANSWER;
  }
}

/** Where the live sessions stand, read once for every page that asks. */
export function readLiveSessions(): Promise<LiveSessions> {
  const now = Date.now();
  if (liveRead && now < liveRead.until) return liveRead.value;
  const entry = { until: now + LIVE_KEPT_MS, value: askLive() };
  liveRead = entry;
  void entry.value.then((live) => {
    if (!live.pause || !live.season) entry.until = Math.min(entry.until, Date.now() + LIVE_RETRY_MS);
  });
  return entry.value;
}

/** What a page may say of one series' sessions. */
export type CallsState =
  /** A session is on the calendar and the series reads running. */
  | "ahead"
  | "paused"
  /** The series reads running and no session is on the calendar. */
  | "none"
  /** It could not be read. */
  | "unknown";

/**
 * The Open Access calls, by the rule the pages use (useOpenCallAhead in
 * client/src/components/SessionsButton.tsx): a call is ahead while the
 * catalog holds a date still to come and the switch reads running.
 */
export function openCalls(live: LiveSessions, now: Date = new Date()): CallsState {
  if (!live.pause) return "unknown";
  if (live.pause.open_access) return "paused";
  return catalogOpenAccessRows().some((row) => row.startTime.getTime() > now.getTime()) ? "ahead" : "none";
}

/**
 * The active Season's weekly sessions, by the rule its pages use
 * (shared/seasonProgress.ts, which seasonStanding reads the rows through): a
 * session is ahead while the Season is running or about to start.
 */
export function seasonCalls(live: LiveSessions): CallsState {
  const phase = live.season?.phase ?? "unknown";
  if (phase === "unknown") return "unknown";
  if (phase === "paused") return "paused";
  return phase === "running" || phase === "before" ? "ahead" : "none";
}

/** A link to the recordings, in the words the schedule uses. */
export const RECORDINGS_LINE = `<a href="${SITE}${LIVE_PAUSE_NOTICE.recordingsHref}">Recordings of past sessions</a> are free to watch.`;

/** What the site says while every live series is paused: its own notice (shared/livePause.ts). */
const ALL_PAUSED_HTML = `${escapeHtml(LIVE_PAUSE_NOTICE.heading)}. ${escapeHtml(LIVE_PAUSE_NOTICE.body)} <a href="${SITE}${LIVE_PAUSE_NOTICE.recordingsHref}">${escapeHtml(LIVE_PAUSE_NOTICE.recordingsLabel)}</a>.`;

/** What a page says of one series while the other still runs. */
const ONE_PAUSED_HTML: Record<LiveSeries, string> = {
  season2: `Season Two is on pause. ${RECORDINGS_LINE}`,
  open_access: `The Open Access Sessions are on pause. ${RECORDINGS_LINE}`,
};

/** The pause in words: the site's notice when every series is paused, one sentence when only this one is. */
export function pauseNoticeHtml(series: LiveSeries, everySeries: boolean): string {
  return everySeries ? ALL_PAUSED_HTML : ONE_PAUSED_HTML[series];
}

/**
 * What a page says about a paused series. Empty while the series runs, and
 * when the switches cannot be read.
 */
export function pausedHtml(pause: LivePauseStatus | null, series: LiveSeries): string {
  if (!pause || !pause[series]) return "";
  return pauseNoticeHtml(series, pause.season2 && pause.open_access);
}

// ── /play: the player paths ──────────────────────────────────────────────────
// Hand-written, like the static pages above, except where it speaks of the
// Open Access calls. The page asks "Not sure where to start?" and answers with
// a button that reads "Join an Open Session First" only while a call is ahead
// (SessionsButton). These words follow the same rule: the invitation while a
// call is ahead, the site's notice through a pause, the recordings between
// dates, and no word about sessions when the switch cannot be read.
//
// The tokens are named as the page names them, and the one sentence about
// what tokens are is COOP.tokensNote, which the page shows in the same place.

/** /play, for one reading of where the live sessions stand. */
export function playContent(live: LiveSessions, now: Date = new Date()): CrawlerContent {
  const calls = openCalls(live, now);
  const questBoard = `<a href="/quest">the quest board</a>`;
  const start =
    calls === "ahead"
      ? `If you are not sure where to start, <a href="/schedule">join an open session first</a>, or go straight to ${questBoard}.`
      : `If you are not sure where to start, go straight to ${questBoard}.`;
  const sessions = calls === "paused" ? pausedHtml(live.pause, "open_access") : calls === "none" ? RECORDINGS_LINE : "";

  const inner = `
      <article>
        <h1>Play the Infinite Game: ways in for five minutes or five years</h1>
        <p>Everyone can play. Whether you have five minutes or five years, there is a way to participate in regenerating civilization, and the level is yours to choose. Quests can be browsed without an account; signing in is what lets you earn $ReGen and submit deliverables.</p>
        <h2>Easy mode: low dedication, high impact</h2>
        <ul>
          <li><strong>Quest.</strong> Complete games and tasks.</li>
          <li><strong>Trade.</strong> Take part as a bioregional merchant.</li>
          <li><strong>Claim.</strong> Record the contributions you have already made.</li>
        </ul>
        <h2>High dedication</h2>
        <p>For people who want to build, lead, or root in: <strong>join</strong> an existing organization or village, or <strong>catalyze</strong> a new one.</p>
        <h2>ReGen Game Tokens + RGVoice</h2>
        <p>ReGen Game tokens are the in-game currency and RGVoice tokens carry governance. ${escapeHtml(COOP.tokensNote)} See <a href="/bionomics">the living economy</a> and <a href="/tokenomics">tokenomics</a>.</p>
        <p>${start} The mechanics are published in full at <a href="/game-mechanics">game mechanics</a>.</p>
        ${sessions ? `<p>${sessions}</p>` : ""}
      </article>
    `;

  // No title here: /play has its own in the route table (server/_core/vite.ts).
  return { bodyHtml: wrapForInjection(inner) };
}

/** /play as it stands now. One wait on the database when the shared answer is not in hand, and none when it is. */
export async function getPlayContent(): Promise<CrawlerContent | null> {
  return playContent(await readLiveSessions());
}

// ── Route resolution ─────────────────────────────────────────────────────────
// ── /schedule: the dated sessions ────────────────────────────────────────────
// The highest-value route on the site for an agent, and it was blank to one.
//
// The phase -2 baseline asked four models and ChatGPT the four funnel
// questions, 36 answers in total, and not one came back with a date. A
// specific dated session is the only object an agent can put on a calendar and
// set a reminder for; "explore our ecosystem" is not. The sessions have been
// in production for humans the whole time.
//
// Built from the events table rather than hand-written, because a hand-written
// date is wrong the week after it is written, and a stale date sends a
// stranger to a call that already happened. Future events only. How often the
// calls run is said only of calls that are dated, and a pause is said as the
// site says it (shared/livePause.ts).
const SESSION_KIND: Record<string, string> = {
  open: "Open Access Session",
  episode: "Season Two episode",
  special: "Special session",
};

/** The rows /schedule lists: the next events, as the events table holds them. */
type UpcomingEvents = Awaited<ReturnType<typeof db.getUpcomingEventsSnapshot>>;

/**
 * /schedule as it stands now. The rows and the reading of the switches are
 * each kept five minutes and asked for side by side: one wait on the database
 * when they are due, and none while they are in hand. The words are put
 * together for each request.
 *
 * The rows are kept no longer than the switches because the two change
 * together. A pause cancels its series' sessions and a resume opens them
 * again, so with the rows kept ten minutes a series that had come back read as
 * "No sessions are currently scheduled" for up to ten minutes after the
 * switch. Either change now shows within five.
 */
export async function getScheduleContent(): Promise<CrawlerContent | null> {
  const [upcoming, live] = await Promise.all([
    cachedList<UpcomingEvents>("schedule", () => db.getUpcomingEventsSnapshot(12), LIVE_KEPT_MS),
    readLiveSessions(),
  ]);
  if (!upcoming) return null;
  try {
    return scheduleContent(upcoming, live.pause);
  } catch {
    return null;
  }
}

/** /schedule, for one reading of the upcoming rows and of the pause switches. */
export function scheduleContent(upcoming: UpcomingEvents, pause: LivePauseStatus | null): CrawlerContent {
  // A paused series' sessions are off the calendar. One added since the last
  // sweep may not be yet, and the schedule page leaves it out too.
  const rows = upcoming.filter((e) => {
    const series = liveSeriesOf(e);
    return !(series && pause?.[series]);
  });
  const url = `${SITE}/schedule`;

  const dated = rows.map((e) => {
    const start = new Date(e.startTime as unknown as string);
    const kind = SESSION_KIND[e.type] ?? "Session";
    const episode =
      e.type === "episode" && e.episodeNumber
        ? ` (${e.season ? `${e.season}, ` : ""}episode ${e.episodeNumber})`
        : "";
    // Spelled out as well as ISO. A model reading prose lifts the readable
    // form; a model reading JSON-LD takes the ISO one. Both are the same
    // instant, and the timezone is named so neither has to guess.
    const readable = start.toLocaleDateString("en-US", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    });
    const time = start.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: "UTC",
    });
    return { e, start, kind, episode, readable, time };
  });

  const items = dated
    .map(
      ({ e, kind, episode, readable, time }) => `
      <section>
        <h3>${escapeHtml(e.title)}${escapeHtml(episode)}</h3>
        <p><strong>${escapeHtml(kind)}.</strong> ${escapeHtml(readable)} at ${escapeHtml(time)} UTC.</p>
        ${e.description ? textToHtml(e.description) : ""}
        <p><a href="${SITE}/schedule">Register on the schedule page</a>.</p>
      </section>`,
    )
    .join("\n");

  const next = dated[0];
  const recordings = RECORDINGS_LINE;
  // The site's notice when every call is paused, or the one series that is.
  const paused = pausedHtml(pause, "season2") || pausedHtml(pause, "open_access");
  const rhythm = [
    rows.some((e) => liveSeriesOf(e) === "open_access") && "Open Access Sessions run monthly",
    rows.some((e) => liveSeriesOf(e) === "season2") && "Season Two episodes run weekly through the incubator cohort",
  ].filter(Boolean).join(", and ");
  const lead = next
    ? `<p>The next session is ${escapeHtml(next.e.title)} on ${escapeHtml(next.readable)} at ${escapeHtml(next.time)} UTC. Sessions are open calls anyone can join${rhythm ? `: ${rhythm}` : ""}. Attending one is the lowest-commitment way to meet the people involved, and nothing is asked of you beforehand.</p>`
    : paused
      ? ""
      : `<p>No sessions are currently scheduled. ${recordings}</p>`;
  const closing = next
    ? `If none of these work, <a href="${SITE}/newsletter">the newsletter</a> carries the next dates, and <a href="${SITE}/community">the forum</a> is open to read without an account.`
    : `<a href="${SITE}/community">The forum</a> is open to read without an account.`;

  const inner = `
    <article>
      <h1>${next ? "Upcoming ReGen Civics sessions" : "ReGen Civics sessions"}</h1>
      ${lead}
      ${paused ? `<p>${paused}</p>` : ""}
      <h2>The schedule</h2>
      ${items || "<p>Nothing scheduled right now.</p>"}
      <p>${closing}</p>
    </article>
  `;

  // One Event node per session. This is the object a browsing agent extracts
  // to offer "add to calendar", and the reason this route was prioritised.
  const jsonld = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Upcoming ReGen Civics sessions",
    url,
    numberOfItems: dated.length,
    itemListElement: dated.map(({ e, start, kind }, i) => ({
      "@type": "ListItem",
      position: i + 1,
      item: {
        "@type": "Event",
        name: e.title,
        description: e.description ?? kind,
        startDate: start.toISOString(),
        ...(e.endTime
          ? { endDate: new Date(e.endTime as unknown as string).toISOString() }
          : {}),
        eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
        eventStatus: "https://schema.org/EventScheduled",
        // The join url is deliberately the schedule page, never the raw
        // meeting link: an agent that hands a stranger a live Zoom url has
        // routed round every gate the registration step exists to provide.
        location: { "@type": "VirtualLocation", url },
        organizer: ORG_REF,
      },
    })),
  };

  // The page keeps its own title in every state (server/_core/vite.ts).
  return { bodyHtml: wrapForInjection(inner), jsonld };
}

// ── /campaigns and /bounties: the two list routes ────────────────────────────
// Built from rows rather than written as prose, for the same reason /schedule
// is. A hand-written sentence about "active campaigns" goes stale the week a
// campaign closes, and a stale listing sends someone at something that is over.
// The rows are already public on the rendered page; this puts them where an
// agent that does not run JavaScript can read them.
//
// Both are deliberately thin. Only what a person needs to decide whether to
// look further, and a link to the page that holds the rest. No contact
// details, no internal ids.
const LIST_CACHE_TTL_MS = 10 * 60 * 1000;
const listCache = new Map<string, { at: number; value: unknown }>();

/**
 * What `build` made, kept under `key` for ten minutes, or for `keptMs` when
 * a list has to follow something that changes sooner. Null when it fails, and
 * that is kept too: as long as an answer, or for `nothingKeptMs`.
 */
async function cachedList<T = CrawlerContent>(
  key: string,
  build: () => Promise<T | null>,
  keptMs: number = LIST_CACHE_TTL_MS,
  nothingKeptMs: number = keptMs,
): Promise<T | null> {
  const hit = listCache.get(key);
  if (hit && Date.now() - hit.at < (hit.value === null ? nothingKeptMs : keptMs)) return hit.value as T | null;
  let value: T | null = null;
  try {
    value = await build();
  } catch {
    value = null;
  }
  listCache.set(key, { at: Date.now(), value });
  return value;
}

/**
 * The rows behind a page's words, kept like the lists above. Null when the
 * database did not answer within two seconds, or there is none: the page then
 * keeps its fixed words and says nothing about the rows, and asks again after
 * half a minute.
 */
function rowsFor<T>(key: string, read: () => Promise<T>): Promise<T | null> {
  return cachedList<T>(
    key,
    () =>
      withLimit(LIVE_READ_LIMIT_MS, async () => {
        if (!(await db.getDb())) throw new Error("no database");
        return read();
      }),
    LIST_CACHE_TTL_MS,
    LIVE_RETRY_MS,
  );
}

/** ItemList wrapper, the shape a browsing agent extracts a listing from. */
function itemList(name: string, url: string, items: object[]): object {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    url,
    numberOfItems: items.length,
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      item,
    })),
  };
}

/** A campaign row as the list reads it. isDemo marks a seeded example campaign. */
type ListedCampaign = {
  id: number;
  title?: string | null;
  projectName?: string | null;
  location?: string | null;
  description?: string | null;
  financialTarget?: unknown;
  currency?: string | null;
  isDemo?: boolean | number | null;
};

/** The reading shared/campaignProgress.ts uses: any isDemo but 0 is an example. */
function isExampleCampaign(c: ListedCampaign): boolean {
  const n = Number(c.isDemo ?? 0);
  return Number.isFinite(n) && n !== 0;
}

/** The line that counts the real campaigns: "2 land project campaigns are open for contributions right now." */
function openCampaignsLine(count: number): string {
  return `${count} land project ${count === 1 ? "campaign is" : "campaigns are"} open for contributions right now.`;
}

/** The longest description a page's head carries. */
const LIST_DESCRIPTION_MAX = 160;

/**
 * The description of a list with a real campaign on it: the count, and the
 * campaigns by name when every name fits. A list cut short would read as the
 * whole list, so when they do not all fit the count stands alone. Plain text;
 * it is escaped where the head is written (injectMetaTags in server/_core/vite.ts).
 */
function openCampaignsDescription(titles: string[]): string {
  const count = openCampaignsLine(titles.length);
  const named = `${count.slice(0, -1)}: ${titles.join(", ")}.`;
  return named.length <= LIST_DESCRIPTION_MAX ? named : count;
}

/** What /campaigns says when no campaign is listed, with no word about sessions. */
const NO_CAMPAIGNS_LINE = "No campaigns are open for contributions right now. New ones are announced in the newsletter.";

/**
 * /campaigns, for one reading of the list and of where the live sessions
 * stand. It has three states.
 *
 *   - A real campaign is listed. The page counts the real ones, lists them
 *     first and lets the list speak: its description is the count and their
 *     names, and its structured data is a list of them. None of the binding
 *     crowdpooling wording is printed, because its last sentence says the
 *     campaigns shown are examples. Examples, if any, follow under their own
 *     heading.
 *   - Every campaign listed is an example. The binding wording is printed
 *     whole, in the words and as the description. The structured data is a
 *     plain page with that description and no list: an example is never an
 *     item, and a list of zero would contradict the page.
 *   - Nothing is listed. The page says so. Its description says the same and
 *     nothing about examples, and its structured data is an empty list.
 *
 * The binding wording (CROWDPOOLING_WORDING) is printed whole or not at all.
 *
 * Two lines speak of the calls, and both follow the Open Access switch the way
 * the page's own link does (ForLandProjects in CrowdPoolingProjects.tsx): that
 * new campaigns are announced at the open sessions, and where the next dated
 * call is. They are written only while a call is ahead.
 */
export function campaignsListContent(rows: ListedCampaign[], live: LiveSessions, now: Date = new Date()): CrawlerContent {
  const url = `${SITE}/campaigns`;
  const real = rows.filter((c) => !isExampleCampaign(c));
  const examples = rows.filter((c) => isExampleCampaign(c));
  const calls = openCalls(live, now);
  const titleOf = (c: ListedCampaign) => plain(c.title) || plain(c.projectName) || "Campaign";

  const money = (n: unknown, currency: string | null | undefined) => {
    const v = Number(n ?? 0);
    if (!Number.isFinite(v) || v <= 0) return null;
    return `${currency || "USD"} ${v.toLocaleString("en-US")}`;
  };

  // An example states no figure. A real campaign states the money it asks
  // for and nothing more: how far it has come is read on its own page. Above
  // a real campaign stands the page's own line on how an offer works and
  // where money goes (GALLERY.howLine).
  const section = (c: ListedCampaign, example: boolean): string => {
    const where = [plain(c.projectName), plain(c.location)].filter(Boolean).join(" in ");
    const description = plain(c.description);
    const target = example ? null : money(c.financialTarget, c.currency);
    return `
        <section>
          <h3><a href="${SITE}/campaign/${c.id}">${escapeHtml(titleOf(c))}</a>${example ? ` (${escapeHtml(NEEDS_TAB.exampleTag)})` : ""}</h3>
          ${where ? `<p>${escapeHtml(where)}.</p>` : ""}
          ${description ? textToHtml(description.slice(0, 600)) : ""}
          ${target ? `<p>Target: ${escapeHtml(target)}.</p>` : ""}
        </section>`;
  };

  const lead = real.length
    ? openCampaignsLine(real.length)
    : examples.length
      ? escapeHtml(CROWDPOOLING)
      : calls === "ahead"
        ? `${NO_CAMPAIGNS_LINE.slice(0, -1)} and at the open sessions.`
        : NO_CAMPAIGNS_LINE;

  const exampleBlock = examples.length
    ? `
        <h2>${escapeHtml(GALLERY.examplesHeading)}</h2>
        <p>${escapeHtml(GALLERY.examplesCaption)}</p>
        ${examples.map((c) => section(c, true)).join("\n")}`
    : "";

  const nextCall = calls === "ahead" ? ` Next dated call: <a href="${SITE}/schedule">the schedule</a>.` : "";
  const sessions = calls === "paused" ? pausedHtml(live.pause, "open_access") : calls === "none" ? RECORDINGS_LINE : "";

  const inner = `
      <article>
        <h1>Land project campaigns</h1>
        <p>${lead}${rows.length ? " Each campaign below links to its own page with the full detail." : ""}</p>
        ${real.length ? `<p>${escapeHtml(GALLERY.howLine)}</p>` : ""}
        ${real.map((c) => section(c, false)).join("\n")}
        ${exampleBlock}
        <p>How an offer works, and a map of what you could bring: <a href="${SITE}/crowd-pooling">crowd pooling</a>. Every open need: <a href="${SITE}/campaigns?tab=needs">the Needs tab</a>.${nextCall}</p>
        ${sessions ? `<p>${sessions}</p>` : ""}
      </article>
    `;

  const jsonld =
    real.length || !examples.length
      ? // Real campaigns only: an example is never a Project node.
        itemList(
          "Land project campaigns",
          url,
          real.map((c) => {
            const description = plain(c.description);
            const location = plain(c.location);
            return {
              "@type": "Project",
              name: titleOf(c),
              description: description ? description.slice(0, 300) : undefined,
              url: `${SITE}/campaign/${c.id}`,
              ...(location ? { location: { "@type": "Place", name: location } } : {}),
            };
          }),
        )
      : {
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: "Land project campaigns",
          description: CROWDPOOLING,
          url,
          isPartOf: WEBSITE_REF,
        };

  return {
    // No title here: /campaigns has its own in the route table (server/_core/vite.ts).
    description: real.length ? openCampaignsDescription(real.map(titleOf)) : examples.length ? CROWDPOOLING : NO_CAMPAIGNS_LINE,
    bodyHtml: wrapForInjection(inner),
    jsonld,
  };
}

/**
 * /campaigns as it stands now. The list is kept ten minutes and the reading of
 * the switches five, and the two are asked for side by side: one wait on the
 * database when both are due, and none when both are in hand.
 */
export async function getCampaignsListContent(): Promise<CrawlerContent | null> {
  const [rows, live] = await Promise.all([
    // isDemo rides on every row, so examples are told apart with no second read.
    cachedList<ListedCampaign[]>("campaigns", () => db.listCampaigns("active")),
    readLiveSessions(),
  ]);
  return rows ? campaignsListContent(rows, live) : null;
}

export async function getBountiesListContent(): Promise<CrawlerContent | null> {
  return cachedList("bounties", async () => {
    const rows = await db.getOpenBountiesSnapshot(15);
    const url = `${SITE}/bounties`;

    const sections = rows
      .map((b: any) => {
        const tier = b.tier ? `<p>Tier: ${escapeHtml(String(b.tier))}.</p>` : "";
        return `
        <section>
          <h3>${escapeHtml(b.title ?? "Bounty")}</h3>
          ${b.body ? textToHtml(String(b.body).slice(0, 500)) : ""}
          ${tier}
        </section>`;
      })
      .join("\n");

    const count = `${rows.length} ${rows.length === 1 ? "bounty is" : "bounties are"} open for claiming.`;
    const lead = rows.length
      ? `${count} The board can be read without an account and a bounty can be claimed from anywhere, so this is one way to contribute without relocating.`
      : `No bounties are open right now. ${escapeHtml(QUESTS_MEANWHILE)} <a href="${SITE}/quest">See the quests</a>.`;
    const steps = HOW_A_BOUNTY_STARTS
      .map((step) => `<li>${escapeHtml(step.title)}. ${escapeHtml(step.body)}</li>`)
      .join("\n");

    const inner = `
      <article>
        <h1>Bounties in the Infinite Game</h1>
        <p>${escapeHtml(WHAT_A_BOUNTY_IS)} ${lead}</p>
        ${sections || ""}
        <h2>How a bounty starts</h2>
        <ol>${steps}</ol>
        <p>How rewards are worked out: <a href="${SITE}/game-mechanics">game mechanics</a>. Other ways in that need no relocation: <a href="${SITE}/play">the player paths</a> and <a href="${SITE}/quest">the quest board</a>.</p>
      </article>
    `;

    const jsonld = itemList(
      "Open bounties",
      url,
      rows.map((b: any) => ({
        "@type": "CreativeWork",
        name: b.title ?? "Bounty",
        description: b.body ? String(b.body).slice(0, 300) : undefined,
        url,
      })),
    );

    // No title here: /bounties has its own in ROUTE_META (server/_core/vite.ts).
    return { bodyHtml: wrapForInjection(inner), jsonld };
  });
}

// The legal pages are NOT served here, and that is a finding rather than an
// omission. See docs/agent-surface/LEGAL-PAGES-BLOCKED.md.
//
// scripts/extract-legal-content.mjs works and pulled 31 KB of verbatim policy
// text out of the four components. Wiring it up failed the fund-claims guard,
// which is right: the pages describe a Regulation D offering to accredited  fund-claims-allow: naming the retired claim is the whole point of this note; see docs/agent-surface/LEGAL-PAGES-BLOCKED.md
// investors, with a Private Placement Memorandum, preferred returns, token
// listings and secondary markets. On 2026-09-27 the fund became a cooperative
// in design, and that guard exists because "a purchasing cooperative keeps its
// bought-for-use footing only while nothing in the funnel promises upside".
//
// Publishing those pages to agents would re-assert, in the most quotable place
// on the site, the securities story the project retired the day before. The
// pages need rewriting by Rye and counsel first; the extractor is ready for
// them the moment they do.

/** An agreement as the words print it. */
type ListedAgreement = { title?: string | null; description?: string | null; category?: string | null };

/** How many agreements the words list. The page asks for as many (agreements.list). */
const AGREEMENTS_LISTED = 50;

/**
 * /community/guidelines: the community agreements, from rows.
 *
 * Built from the table rather than written, because the page says in its own
 * words that these "evolve as the community does": they are proposed and voted
 * on, so a frozen copy would be a promise the community did not make.
 *
 * The rows are the ones the page shows under "Active Agreements": status
 * "ratified", newest first (client/src/pages/CommunityGuidelines.tsx). No row
 * has ever had a status called "active". An open proposal is not an agreement
 * yet and is not listed. With no answer from the database the words say
 * nothing about how many there are, and there is no list.
 */
export async function getGuidelinesContent(): Promise<CrawlerContent | null> {
  const rows = await rowsFor<ListedAgreement[]>("guidelines", () =>
    db.listCommunityAgreements("newest", "ratified", AGREEMENTS_LISTED),
  );
  return guidelinesContent(rows);
}

/** /community/guidelines, for one reading of the agreements, or for none. Stored text is decoded once and escaped. */
export function guidelinesContent(rows: readonly ListedAgreement[] | null): CrawlerContent {
  const url = `${SITE}/community/guidelines`;

  const agreements = (rows ?? []).map((r) => ({
    title: plain(r.title),
    description: plain(r.description),
    category: plain(r.category) || "General",
  }));
  const byCategory = new Map<string, typeof agreements>();
  for (const a of agreements) {
    if (!byCategory.has(a.category)) byCategory.set(a.category, []);
    byCategory.get(a.category)!.push(a);
  }

  const sections = [...byCategory.entries()]
    .map(
      ([category, items]) => `
        <section>
          <h2>${escapeHtml(category)}</h2>
          ${items
            .map(
              (a) => `
          <h3>${escapeHtml(a.title)}</h3>
          ${a.description ? textToHtml(a.description) : ""}`,
            )
            .join("\n")}
        </section>`,
    )
    .join("\n");

  const lead = !rows
    ? ""
    : rows.length
      ? `${rows.length} ${rows.length === 1 ? "agreement is" : "agreements are"} active. `
      : "No agreements are active yet. ";

  const inner = `
      <article>
        <h1>Community agreements</h1>
        <p>The Gathering Grove is a space for people building a regenerative world, and these agreements keep it honest, generous and worth showing up for. ${lead}They evolve as the community does: anyone signed in can propose a change, and the community votes.</p>
        ${sections}
        <p>The forum is open to read without an account: <a href="${SITE}/community">the Gathering Grove</a>.</p>
      </article>
    `;

  const jsonld = rows
    ? itemList(
        "Community agreements",
        url,
        agreements.map((a) => ({
          "@type": "CreativeWork",
          name: a.title,
          description: a.description.slice(0, 300) || undefined,
          url,
        })),
      )
    : undefined;

  return { title: "Community agreements", bodyHtml: wrapForInjection(inner), jsonld };
}

// ── /tools: the library, from its rows ───────────────────────────────────────
// The page's opening sentence, then each approved tool by name with its
// one-line summary and a link to its own page here. Until 2026-12-31 this was
// a fixed paragraph about kinds of tool the library does not hold.

/** A tool as the words print it. */
export type ListedTool = { name: string; slug: string; shortSummary: string | null };

/** How many tools the words list: as many as the page does before anybody filters it (tools.list). */
const TOOLS_LISTED = 20;

/** /tools as it stands now. One wait on the database when the list is due. */
export async function getToolsContent(): Promise<CrawlerContent | null> {
  return toolsContent(await rowsFor<ListedTool[]>("tools", () => db.getToolsSnapshot(TOOLS_LISTED)));
}

/** /tools, for one reading of the library, or for none. Stored text is decoded once and escaped. */
export function toolsContent(rows: readonly ListedTool[] | null): CrawlerContent {
  const tools = (rows ?? []).map((tool) => ({
    name: plain(tool.name),
    summary: plain(tool.shortSummary),
    path: `/tools/${encodeURIComponent(tool.slug)}`,
  }));
  const list = tools.length
    ? `<h2>The tools</h2>
        <ul>
          ${tools
            .map((tool) => `<li><a href="${tool.path}">${escapeHtml(tool.name)}</a>${tool.summary ? `: ${escapeHtml(tool.summary)}` : ""}</li>`)
            .join("\n          ")}
        </ul>`
    : "";

  const inner = `
      <article>
        <h1>The Regen Civilization Tools Library</h1>
        <p>${quoted(PAGE_WORDS["/tools"].intro)}</p>
        ${list}
        <p><a href="/tools/submit">Submit a tool</a>. ${quoted(PAGE_WORDS["/tools"].account)} Each one is reviewed before it is added.</p>
      </article>
    `;

  const jsonld = tools.length
    ? itemList(
        "Regen Civilization Tools Library",
        `${SITE}/tools`,
        tools.map((tool) => ({
          "@type": "Thing",
          name: tool.name,
          description: tool.summary || undefined,
          url: `${SITE}${tool.path}`,
        })),
      )
    : undefined;

  // No title and no description here: /tools has its own in the route table (server/_core/vite.ts).
  return { bodyHtml: wrapForInjection(inner), jsonld };
}

// ── /assembly: the proposals and the Evolution Engine, from rows ─────────────
// What stands on the page changes with the first proposal somebody raises, and
// the machine's settings change by vote. Both are read when the page is asked
// for. With no answer the words keep what is true in every state and say
// nothing about either. When only the settings cannot be read, the built-in
// defaults stand in for them, as they do in the page's own panel
// (readEvolutionSettings in server/routes/assembly.ts).

/** A proposal as the words print it: its title, where it stands, and whether it is a walkthrough. */
export type ListedProposal = {
  title: string;
  status: string | null;
  lastCallStartedAt?: Date | string | null;
  restingSince?: Date | string | null;
  isExample?: boolean | number | null;
};

/** What was read for /assembly. */
export type AssemblyReading = { proposals: readonly ListedProposal[]; settings: EvolutionSettings };

/** How many proposals are read. Those the community raised come first (db.getAssemblyProposalsSnapshot). */
const PROPOSALS_READ = 25;

/** The section of the page a proposal stands in. */
function assemblyStage(p: ListedProposal): string {
  if (p.status === "signaling") return p.restingSince ? "Resting" : p.lastCallStartedAt ? "Last call" : "Forming";
  return p.status === "in_governance" ? "Deciding" : "Record";
}

/** /assembly as it stands now. One wait on the database when the reading is due. */
export async function getAssemblyContent(): Promise<CrawlerContent | null> {
  return assemblyContent(
    await rowsFor<AssemblyReading>("assembly", async () => {
      // Loaded on demand, like the Village OS switches: no other route here needs the Assembly's router.
      const { readEvolutionSettings } = await import("../routes/assembly");
      const [proposals, settings] = await Promise.all([db.getAssemblyProposalsSnapshot(PROPOSALS_READ), readEvolutionSettings()]);
      return { proposals, settings };
    }),
  );
}

/** What the words say of the proposals on the page today. */
function proposalsHtml(rows: readonly ListedProposal[]): string {
  if (!rows.length) return "<p>No proposal is on the page today.</p>";
  const raised = rows.filter((p) => !p.isExample);
  if (!raised.length) {
    return "<p>Every proposal on the page today is a walkthrough marked Example. Real ones appear beside them when the community raises them.</p>";
  }
  const walkthroughs = raised.length < rows.length ? "<p>Walkthrough proposals marked Example stand beside them.</p>" : "";
  return `<h2>Raised by the community</h2>
        <ul>
          ${raised.map((p) => `<li>${escapeHtml(plain(p.title))} (${assemblyStage(p)}).</li>`).join("\n          ")}
        </ul>
        ${walkthroughs}`;
}

/**
 * /assembly, for one reading of the proposals and the settings, or for none.
 * The sentence that a person checks each step goes once the community has voted
 * the sign-off away: the line on the sign-off then says the opposite.
 */
export function assemblyContent(reading: AssemblyReading | null): CrawlerContent {
  const words = PAGE_WORDS["/assembly"];
  const s = reading?.settings;
  const settings = s
    ? `<p>${escapeHtml(tierLine(s.tier))}. ${escapeHtml(tierMeaning(s.tier))}</p>
        <ul>
          <li>${escapeHtml(waitingPeriodLine(s.launchWindowHours))}</li>
          <li>${escapeHtml(signOffLine(s.launchRequireApproval))}</li>
          <li>${escapeHtml(automaticStopLine(s.circuitBreakerFailures))}</li>
        </ul>`
    : "";

  const inner = `
      <article>
        <h1>The Assembly: community governance for the Game</h1>
        <p>The Assembly is the community-governed space of the ReGen Civics Game. ${quoted(words.whoDecides)}</p>
        ${reading ? proposalsHtml(reading.proposals) : ""}
        <h2>How a proposal moves</h2>
        <ul>
          <li>Forming: the idea gathers signals and a synthesized read of the forum conversation.</li>
          <li>Last call: a final window for late objections before the vote opens.</li>
          <li>Deciding: the binding vote runs on Hypha on Base.</li>
          <li>Record: the full trail of every ratified change stays public: the conversation, the vote, and what changed.</li>
        </ul>
        <h2>The Evolution Engine</h2>
        <p>${quoted(words.grows)} ${quoted(words.automation)}${s?.launchRequireApproval === false ? "" : ` ${quoted(words.personChecks)}`}</p>
        ${settings}
        <p>Ideas start in the <a href="/community">community forum</a>. Read <a href="/governance">how governance works</a> or see the <a href="/tokenomics">token model</a> behind voting voice.</p>
      </article>
    `;

  // No title and no description here: /assembly has its own in the route table (server/_core/vite.ts).
  return { bodyHtml: wrapForInjection(inner) };
}

// ── Village OS: /village-os and /village-os/host ─────────────────────────────
// Every word comes from shared/villageOsOffer.ts, the module the two pages
// read, in the page's order, so the page and these words cannot drift. The
// Village OS repository names /village-os as the project's own page.
//
// The words say what Village OS is, who it is for and the three ways to
// start, each with its price where the page states one.
//
// The code link switch is the page's own (villageOs.offer, from
// VILLAGE_OS_SHOW_REPO). While it is off these words carry no link to the
// code, the starter kit or either setup guide, no address into the
// repository and no note that sends a reader to the setup guide, and the
// node carries no codeRepository. No version is stated in
// the words or the node; with the switch on, the links carry the pinned
// release, as the page's do. The hosting page's words follow the same switch:
// they say Village OS can be run today only once /village-os links to the code.
//
// They say nothing about membership or giving, whichever way the membership
// switch is set, and the hosting notes keep their own line: hosting never
// depends on giving.
//
// Some sentences the pages show are left out in every state of the switches
// (VILLAGE_OS_HELD_BACK in the module): the line that says the code is still
// to open, the fact about languages, the sentences on who hosts a village and
// who keeps it running, and who a custom build is contracted with. A step of
// the hosting quest whose words are held back is left out with them, and so
// is the "Good to know" heading while it has no fact to stand over.

/** The two switches as villageOs.offer serves them to the page (server/routes/villageOs.ts). */
export type VillageOsFlags = {
  showRepo: boolean;
  repoUrl: string | null;
  starterKitUrl: string | null;
  guideUrl: string | null;
  setupPromptUrl: string | null;
  membershipUrl: string | null;
};

/** Both switches off: what the page shows while its own switches load. */
const VILLAGE_OS_CLOSED: VillageOsFlags = {
  showRepo: false,
  repoUrl: null,
  starterKitUrl: null,
  guideUrl: null,
  setupPromptUrl: null,
  membershipUrl: null,
};

/** An address the page would draw as a link: https only, the check the page itself makes. */
function httpsOnly(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/** A link, or nothing when there is no address to link to. */
function linkTo(href: string | null, label: string): string {
  return href ? `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>` : "";
}

/** The code's address once the code link switch is on, and null while it is off. */
function openCodeLink(flags: VillageOsFlags): string | null {
  return flags.showRepo ? httpsOnly(flags.repoUrl) : null;
}

/** One way to get Village OS, as its card reads: the title, the tag or the price, and the notes. */
type OfferDoor = { title: string; tag: string; priceBadge?: string; lines: readonly string[] };

/**
 * The notes of a card as these words carry them: the card's own, without the
 * held-back sentences, and while the code link is off without the ones that
 * speak of what it opens.
 */
function servedNotesHtml(lines: readonly string[], codeIsOpen = true): string {
  const notes = codeIsOpen ? servedLines(lines) : servedLinesWithoutCode(lines);
  return notes.map((line) => `<li>${escapeHtml(line)}</li>`).join("");
}

/** A door and what the page offers to do next from it. */
function offerDoorHtml(card: OfferDoor, next: string, codeIsOpen = true): string {
  return `
        <section>
          <h3>${escapeHtml(card.title)}</h3>
          <p><strong>${escapeHtml(card.priceBadge ?? card.tag)}.</strong></p>
          <ul>${servedNotesHtml(card.lines, codeIsOpen)}</ul>
          ${next}
        </section>`;
}

/** The hosting steps, as /village-os lists them under "The hosting quest", without a step whose words are held back. */
function hostingStepsHtml(): string {
  return VILLAGE_OS_OFFER.howHostingWorks
    .filter((step) => servedLines([step.body]).length > 0)
    .map((step) => `<li><strong>${escapeHtml(step.title)}.</strong> ${escapeHtml(step.body)}</li>`)
    .join("");
}

/**
 * The facts /village-os lists under "Good to know", without the held-back
 * ones (VILLAGE_OS_SERVED_FACTS in shared/villageOsOffer.ts), under the
 * page's heading. Nothing at all while no fact is served.
 */
function villageOsFactsHtml(): string {
  if (VILLAGE_OS_SERVED_FACTS.length === 0) return "";
  return `<h2>${escapeHtml(VILLAGE_OS_OFFER.fieldGuide.title)}</h2>
        <ul>${VILLAGE_OS_SERVED_FACTS.map((fact) => `<li>${escapeHtml(fact)}</li>`).join("")}</ul>`;
}

/** /village-os, with the switches as given. */
export function villageOsContent(flags: VillageOsFlags = VILLAGE_OS_CLOSED): CrawlerContent {
  const o = VILLAGE_OS_OFFER;
  const url = `${SITE}${VILLAGE_OS_PATH}`;
  const repoUrl = openCodeLink(flags);

  // Run it yourself: the setup guide, the starter kit, the step-by-step guide
  // and the code once the switch is on. Before that the card's notes stand
  // alone, without the one that sends a reader to the setup guide: the page's
  // line that says these open soon is not served.
  const selfLinks = [
    linkTo(httpsOnly(flags.setupPromptUrl), o.selfOpenGuidePrompt),
    linkTo(httpsOnly(flags.starterKitUrl), o.selfStarterKit),
    linkTo(httpsOnly(flags.guideUrl), o.selfReadGuide),
    linkTo(repoUrl, o.selfButton),
  ].filter(Boolean);
  const selfNext = repoUrl
    ? `<p>${escapeHtml(o.selfGuideHint)}</p>
          <ul>${selfLinks.map((link) => `<li>${link}</li>`).join("")}</ul>`
    : "";

  const inner = `
      <article>
        <h1>${escapeHtml(VILLAGE_OS_HEAD.name)}: ${escapeHtml(o.heroTitle)}</h1>
        <p>${escapeHtml(VILLAGE_OS_HEAD.line)}</p>
        <p>${linkTo(AMORA_VILLAGE_URL, o.amoraLine)}</p>
        <h2>${escapeHtml(o.standardLabel)}</h2>
        <ul>${o.standardModules.map((mod) => `<li><strong>${escapeHtml(mod.name)}.</strong> ${escapeHtml(mod.line)}</li>`).join("")}</ul>
        <h2>${escapeHtml(o.title)}</h2>
        ${offerDoorHtml(o.self, selfNext, repoUrl !== null)}
        ${offerDoorHtml(o.hosted, `<p>${linkTo(VILLAGE_OS_HOST_PATH, o.hostedButton)}</p>`)}
        ${offerDoorHtml(o.custom, `<p>${linkTo("/custom-games", o.customButton)}</p>`)}
        <h2>${escapeHtml(o.questTitle)}</h2>
        <ol>${hostingStepsHtml()}</ol>
        ${villageOsFactsHtml()}
      </article>
    `;

  // One software node. No offers, no price, no flag that stands in for one
  // and no version; the repository is named only once the page itself links
  // to it. That the software is free is said in the node's description and in
  // the words, in the software's own sentence.
  const jsonld = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": `${url}#software`,
    name: VILLAGE_OS_HEAD.product,
    url,
    description: VILLAGE_OS_HEAD.description,
    disambiguatingDescription: VILLAGE_OS_HEAD.identity,
    applicationCategory: VILLAGE_OS_HEAD.category,
    publisher: { "@type": "Organization", "@id": `${SITE}/#organization`, name: "ReGen Civics", url: `${SITE}/` },
    ...(repoUrl ? { codeRepository: repoUrl } : {}),
  };

  return {
    title: VILLAGE_OS_HEAD.title,
    description: VILLAGE_OS_HEAD.description,
    bodyHtml: wrapForInjection(inner),
    jsonld,
  };
}

/**
 * /village-os/host: a few lines on who hosting is for and how to ask.
 *
 * The page is a request form, and the app keeps it out of search (noIndex in
 * client/src/pages/VillageOsHost.tsx). So it is served with the same robots
 * tag, the title and description the page itself sets, no structured data of
 * its own, and only these lines:
 *   - the heading, the tag and the hosting notes, which the page shows every
 *     reader before it asks them to sign in;
 *   - `eligibility`, what a signed-in founder with no accepted project yet is
 *     told. It follows the Season 2 intake window, so it is read at request
 *     time;
 *   - the steps of asking, as the words of /village-os carry them.
 * What a hosted village stores and where is said on the page of /village-os
 * and in the consent on the form itself.
 *
 * The sentence and the link about running Village OS yourself are served only
 * once the code link switch is on. While it is off, the words of /village-os
 * link to no code, and these words do not say it can be run today.
 */
export function villageOsHostContent(
  flags: VillageOsFlags = VILLAGE_OS_CLOSED,
  eligibility: NotEligibleCopy = notEligibleCopy(),
): CrawlerContent {
  const o = VILLAGE_OS_OFFER;
  const codeIsOpen = openCodeLink(flags) !== null;
  const nextLinks = [
    eligibility.showApply ? linkTo("/apply", o.notEligible.applyButton) : "",
    codeIsOpen ? linkTo(VILLAGE_OS_PATH, o.self.title) : "",
  ].filter(Boolean);

  const inner = `
      <article>
        <h1>${escapeHtml(o.hostedButton)}</h1>
        <p>${linkTo(VILLAGE_OS_PATH, VILLAGE_OS_HEAD.name)}. ${escapeHtml(VILLAGE_OS_HEAD.line)}</p>
        <p><strong>${escapeHtml(o.hosted.tag)}.</strong></p>
        <ul>${servedNotesHtml(o.hosted.lines)}</ul>
        <h2>${escapeHtml(eligibility.title)}</h2>
        <p>${escapeHtml(codeIsOpen ? eligibility.body : eligibility.hosting)}</p>
        ${nextLinks.length ? `<ul>${nextLinks.map((link) => `<li>${link}</li>`).join("")}</ul>` : ""}
        <h2>${escapeHtml(o.questTitle)}</h2>
        <ol>${hostingStepsHtml()}</ol>
      </article>
    `;

  return {
    title: VILLAGE_OS_HEAD.hostTitle,
    description: VILLAGE_OS_HEAD.hostDescription,
    bodyHtml: wrapForInjection(inner),
    robots: VILLAGE_OS_HEAD.hostRobots,
  };
}

/** The switches the page itself is served (villageOs.offer). Both off when they cannot be read. */
async function readVillageOsFlags(): Promise<VillageOsFlags> {
  try {
    // Loaded on demand, like the project page read: the router is not needed
    // by any other route here.
    const [{ villageOsOfferFlags }, { ENV }] = await Promise.all([import("../routes/villageOs"), import("./env")]);
    return villageOsOfferFlags(ENV);
  } catch (err) {
    // Both switches stay off, which is how the page looks before it has them.
    console.warn("[crawler-content] village os switches not read:", (err as Error)?.message);
    return VILLAGE_OS_CLOSED;
  }
}

/** /village-os with the switches the page itself is served. */
export async function getVillageOsContent(): Promise<CrawlerContent | null> {
  return villageOsContent(await readVillageOsFlags());
}

/** /village-os/host with the same switches. */
export async function getVillageOsHostContent(): Promise<CrawlerContent | null> {
  return villageOsHostContent(await readVillageOsFlags());
}

export async function resolveCrawlerContent(reqPath: string): Promise<CrawlerContent | null> {
  if (reqPath === VILLAGE_OS_PATH) return getVillageOsContent();
  if (reqPath === VILLAGE_OS_HOST_PATH) return getVillageOsHostContent();
  if (reqPath === "/schedule") return getScheduleContent();
  if (reqPath === "/play") return getPlayContent();
  if (reqPath === "/season2" || reqPath === "/season-schedule") {
    // Loaded on demand: the two Season pages have their own file, which reads this one.
    const season = await import("./crawler-season");
    return reqPath === "/season2" ? season.getSeason2Content() : season.getSeasonScheduleContent();
  }
  if (reqPath === "/community/guidelines") return getGuidelinesContent();
  if (reqPath === "/tools") return getToolsContent();
  if (reqPath === "/assembly") return getAssemblyContent();
  if (reqPath === "/campaigns") return getCampaignsListContent();
  if (reqPath === "/bounties") return getBountiesListContent();
  if (reqPath === "/map") {
    // Loaded on demand, like the Season pages: the map's words have their own file, which reads this one.
    const map = await import("./crawler-map");
    return map.getMapContent();
  }
  if (reqPath === "/learn") return getLearnIndexContent();
  const learnMatch = reqPath.match(/^\/learn\/([a-z0-9-]+)$/);
  if (learnMatch) return getLearnContent(learnMatch[1]);
  const projectMatch = reqPath.match(/^\/project\/([a-z0-9-]+)$/);
  if (projectMatch) return getProjectContent(projectMatch[1]);
  const forumMatch = reqPath.match(/^\/community\/post\/(\d+)$/);
  if (forumMatch) return getForumPostContent(Number(forumMatch[1]));
  if (reqPath === "/network") return getNetworkPageContent();
  return getStaticPageContent(reqPath);
}
