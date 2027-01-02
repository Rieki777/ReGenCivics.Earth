/**
 * Get your Village OS: the offer, in one place (ADR-69).
 *
 * Rye, 2026-10-02: one front door at /village-os with two ways to start a
 * village on Village OS, plus the paid custom build. The rulings this file
 * carries:
 *   - Run it yourself: free and open source.
 *   - We host it: 13 covered places a season, for accepted Season 2 projects (applications approved
 *     or active, season 2). We draft a first version of the village from the
 *     project's application, and the founders choose what goes live. Hosting
 *     never depends on giving (`HOSTING_DEPENDS_ON_GIFT`).
 *   - Membership: a recurring gift to CORE, the Church of the Regenerative
 *     Earth, makes someone a member of the church, and members join the weekly
 *     founders circles CORE is starting. The membership sentence and button
 *     stay off until the Legal session rules (`VILLAGE_OS_MEMBERSHIP_URL`
 *     unset). Nothing on the hosting card mentions giving.
 *   - The code is open to everybody since 2026-12-28 (Rye, ADR-103): the
 *     links show unless `VILLAGE_OS_SHOW_REPO` is "0". Running it yourself
 *     needs nothing from us, and the words say so.
 *
 * Every surface that describes the offer reads its words from here: the
 * /village-os page, the hosting request at /village-os/host, the last stage of
 * every session board, and /custom-games. `shared/villageOsOffer.test.ts`
 * holds the copy to the writing rules and keeps fee words off the free cards.
 *
 * The request form's input schema lives here too, so the page and the router
 * (server/routes/villageOs.ts) validate the same thing.
 */
import { z } from "zod";
import { intakeStatus, type IntakeStatus } from "./applicationWindow";
import { CUSTOM_GAME_PRICE } from "./customGamePrice";
import { stripHiddenText } from "./hiddenText";

/** Hosting never depends on giving. A test pins this; changing it is a Legal question first. */
export const HOSTING_DEPENDS_ON_GIFT = false as const;

export const VILLAGE_OS_PATH = "/village-os";
export const VILLAGE_OS_HOST_PATH = "/village-os/host";
export const VILLAGE_OS_REPO_URL = "https://github.com/ReGen-Civics/village-os";
/**
 * The Village OS release the "Run it yourself" card points at, so the setup
 * guide, the starter kit and the image a founder gets all match. Bump it with
 * each release; every link below follows.
 */
export const VILLAGE_OS_RELEASE = "1.10.6";
/**
 * The commit tag v1.10.6 points at. The setup prompt goes into an AI assistant
 * that can run commands on a founder's computer, so the server reads it by
 * commit, which no one can move the way a tag can: the words a founder pastes
 * are the ones reviewed for this release. Those words then send the assistant
 * to the repo's current guides (AGENTS.md and START_HERE.md on main) and its
 * latest release, which the Village OS lane keeps; the pin covers the pasted
 * text, not what the assistant reads next. Bump with the release:
 * `git ls-remote https://github.com/ReGen-Civics/village-os.git "refs/tags/v<release>^{}"`.
 */
export const VILLAGE_OS_RELEASE_COMMIT = "96a4a98f21d48db85753863b742eff54023cd83a";
/** The starter kit and the step-by-step guide of one release. The server hands out the newest one it has read (server/lib/village-os-release.ts). */
export const villageOsStarterKitUrl = (release: string) => `${VILLAGE_OS_REPO_URL}/releases/download/v${release}/village-os-starter-${release}.zip`;
export const villageOsGuideUrl = (release: string) => `${VILLAGE_OS_REPO_URL}/blob/v${release}/START_HERE.md`;
export const VILLAGE_OS_STARTER_KIT_URL = villageOsStarterKitUrl(VILLAGE_OS_RELEASE);
/** The step-by-step guide for a person. */
export const VILLAGE_OS_GUIDE_URL = villageOsGuideUrl(VILLAGE_OS_RELEASE);
/** The setup prompt for a founder's own AI assistant: the raw file the server reads, and its page for people. */
export const VILLAGE_OS_SETUP_PROMPT_RAW_URL = `https://raw.githubusercontent.com/ReGen-Civics/village-os/${VILLAGE_OS_RELEASE_COMMIT}/docs/FOUNDER_SETUP_PROMPT.md`;
export const VILLAGE_OS_SETUP_PROMPT_URL = `${VILLAGE_OS_REPO_URL}/blob/v${VILLAGE_OS_RELEASE}/docs/FOUNDER_SETUP_PROMPT.md`;
/** A setup prompt longer than this is refused rather than cut short. */
export const SETUP_PROMPT_MAX_CHARS = 20_000;

/**
 * The part of the founder setup prompt that goes into an AI assistant:
 * everything after the first line that is exactly "---". Above it are notes
 * for the person, so a file without that line gives null and nothing is
 * copied. Hidden characters go; line breaks and indents stay. A body over
 * SETUP_PROMPT_MAX_CHARS also gives null, since half a prompt is worse than none.
 */
export function setupPromptBody(markdown: string | null | undefined): string | null {
  if (typeof markdown !== "string") return null;
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const rule = lines.findIndex((line) => line.trim() === "---");
  if (rule < 0) return null;
  const body = stripHiddenText(lines.slice(rule + 1).join("\n")).trim();
  if (!body || body.length > SETUP_PROMPT_MAX_CHARS) return null;
  return body;
}
export const AMORA_VILLAGE_URL = "https://amora.regencivics.earth";
/** Amora's circles map, the page "Open the map" links to. */
export const AMORA_CIRCLES_URL = `${AMORA_VILLAGE_URL}/map/circles`;
/**
 * Amora's map-only, public view of its circles, which the Week 2 board frames
 * once Amora lets us. The full page opens on Amora's header and search, and
 * would run in the viewer's own Amora session (an admin's view on a stream).
 */
export const AMORA_CIRCLES_EMBED_URL = `${AMORA_VILLAGE_URL}/embed/circles`;
export const CORE_SITE_URL = "https://core.regencivics.earth";
/** Shown when churchDonations.zeffyEnabled has no form. */
export const CORE_DONATE_PAGE_URL = `${CORE_SITE_URL}/donate`;

/**
 * The public Zeffy form page for an embed URL from churchDonations.zeffyEnabled.
 *
 * The endpoint returns the dashboard embed address
 * (`/embed/donation-form/<id>`). Donate links to the same form without `/embed/`,
 * so it opens as a page. Query and hash are dropped. Monthly-as-default is a
 * Zeffy dashboard setting, so this adds no parameter. Anything that is not an
 * https donation-form URL returns null.
 */
export function zeffyFormPageUrl(embedUrl: string | null | undefined): string | null {
  if (typeof embedUrl !== "string" || !embedUrl.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(embedUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  parsed.pathname = parsed.pathname.replace(/\/embed\/(?=donation-form\/)/, "/");
  if (!/\/donation-form\/[^/]+\/?$/.test(parsed.pathname)) return null;
  parsed.search = "";
  parsed.hash = "";
  return parsed.toString().replace(/\/$/, "");
}

/** Hosting this season is for accepted Season 2 projects (Rye, 2026-10-02). */
export const HOSTING_SEASON = 2;
export const ACCEPTED_APPLICATION_STATUSES = ["approved", "active"] as const;

export function isAcceptedForHosting(app: { status: string | null | undefined; season: number | null | undefined }): boolean {
  return (
    app.season === HOSTING_SEASON &&
    (ACCEPTED_APPLICATION_STATUSES as readonly string[]).includes(app.status ?? "")
  );
}

/* ------------------------------------------------------------------- copy */

export type OfferCard = {
  key: "self" | "hosted" | "custom";
  kicker: string;
  gate: string;
  path: string;
  title: string;
  tag: string;
  blurb: string;
  lines: string[];
  priceBadge?: string;
};

/** The software in one sentence, the way the Village OS repository describes it. */
const VILLAGE_OS_LINE =
  "Free and open source software for running a village: a land project, a co-op, a community of any size.";

/** Who hosting is for, on the hosting card and in the head of /village-os/host. */
const HOSTED_TAG = "Free places for accepted Season 2 projects";
/**
 * How many villages have their hosting covered, and which (Rye, 2026-12-31:
 * "the top 13 most active villages get their hosting covered and we update
 * this each season to pick the top 13").
 */
export const HOSTED_VILLAGES_PER_SEASON = 13;
const HOSTED_WHO_LINE =
  `Each season we cover the hosting of ${HOSTED_VILLAGES_PER_SEASON} villages, the ${HOSTED_VILLAGES_PER_SEASON} most active, and pick again every season. This season, accepted Season 2 projects can ask. Asking is not a promise of a place.`;
/** What happens after a founder asks, in the hosting card's notes and the same head. */
const HOSTED_DRAFT_LINE =
  "We draft a first version of your village from your Season 2 application. You review it and choose what goes live.";

/*
 * Sentences the two pages show that the server leaves out of the HTML it
 * serves (server/_core/crawler-content.ts), whichever way the page's two
 * switches are set. Each is named here so VILLAGE_OS_HELD_BACK can list it.
 * The pages keep showing them: nothing a visitor reads changes.
 */

/**
 * What the "Run it yourself" card says until the code link switch is on. The
 * code is already public, so the served words do not say it is still to open.
 */
const CODE_OPENS_SOON_LINE = "The code, the setup guide and the starter kit open here soon.";

/**
 * The note on the "Run it yourself" card that sends a founder to the setup
 * guide. The served words carry it only once the code link switch is on
 * (VILLAGE_OS_NEEDS_CODE_LINK): while the switch is off they link to no setup
 * guide, and the page's line that says one opens soon is held back, so the
 * note would point a reader at something the words do not give.
 */
const SETUP_GUIDE_NOTE =
  "Give the setup guide to an AI assistant that can run commands on your computer and it walks you through each step. If you're technical, follow it yourself.";

/** Where a founder who runs it themselves turns. It names the project's page, so it is served with the links. */
const NO_SUPPORT_DESK_NOTE =
  "There is no support desk. The guides and your own AI assistant take you through it, and the project's page on GitHub is where to report a problem.";

/**
 * What /village-os says about the software's languages, under "Good to know".
 * It said English only until 2026-12-28, and so did the hosting consent below;
 * the words follow Village OS's own START_HERE.md at the pinned release.
 */
const LANGUAGE_FACT = "The software reads in English and Spanish. Much of the Spanish still waits for a native speaker's review.";

/**
 * Who hosts a village, as the pages say it today: the hosting card twice and
 * the weekly support section once. The three do not name the same host, and
 * one agreed sentence is due to replace them.
 */
const HOSTED_BLURB =
  "We run your village at its own web address and draft a first version from your Season 2 application.";
const HOSTED_BY_LINE = "The ReGen Civics team runs your village at its own web address and updates it about once a month.";
const CORE_HOSTING_LINE = "CORE is the fiscal sponsor of village hosting, as part of our spiritual purpose. We run on donations.";
/** The last step of the hosting quest, and two facts under "Good to know": the three other sentences about who keeps a hosted village running, and where. */
const HOSTING_LIVE_STEP = "Your village runs at its own web address. We update it about once a month, and you can take over the hosting any time.";
const TEAM_READS_FACT =
  "On hosted villages, our team can read everything a village stores, members' details, messages and private journals included. We never inspect it unless the village asks us to, or it's part of fixing or improving features.";
const KEPT_WHERE_FACT = "Hosted villages are kept with Railway in the United States.";

/** Who a custom build is contracted with, as its card says it today. One agreed sentence is due here too. */
const CUSTOM_CONTRACT_LINE = "A personal contract with the ReGen Civics team, separate from village hosting.";

/**
 * The head of /village-os and /village-os/host: what a browser tab, a search
 * result and a reader without JavaScript are told these pages are. The
 * /village-os page sets `title` and `description` itself, and the server puts
 * the same two in the HTML it serves, with the page's words
 * (server/_core/crawler-content.ts), so every reader gets one title.
 *
 *   - `name` says whose Village OS this is. A page says it on first mention.
 *   - `line` opens the page's words and is the first sentence of `description`.
 *   - `description` stays within 160 characters.
 *   - `product`, `identity` and `category` are for the page's structured data.
 *   - `hostTitle`, `hostDescription` and `hostRobots` are the head of
 *     /village-os/host: who hosting is for and what happens after a founder
 *     asks, in the hosting card's own words. The page is a request form, kept
 *     out of search. It reads the first two here and passes `noIndex` to the
 *     app's SEO component, which writes `hostRobots`; the server serves all
 *     three, so the page a browser ends on has the head it was served with.
 */
export const VILLAGE_OS_HEAD = {
  name: "Village OS by ReGen Civics",
  product: "Village OS",
  line: VILLAGE_OS_LINE,
  title: "Village OS by ReGen Civics: software for running a village",
  description: `${VILLAGE_OS_LINE} Village OS is developed by ReGen Civics.`,
  identity: "Village OS by ReGen Civics, the software Amora runs its village on.",
  category: "Community software",
  hostTitle: "Ask us to host your village on Village OS | ReGen Civics",
  hostDescription: `${HOSTED_TAG}. ${HOSTED_DRAFT_LINE}`,
  hostRobots: "noindex, nofollow",
} as const;

/**
 * What Village OS is, in one sentence that opens with its full name: the
 * head's `name` and its `line`, joined. For prose a machine reads, where the
 * first mention names whose Village OS this is.
 */
export const VILLAGE_OS_SENTENCE = `${VILLAGE_OS_HEAD.name} is ${VILLAGE_OS_HEAD.line.charAt(0).toLowerCase()}${VILLAGE_OS_HEAD.line.slice(1)}`;

export const VILLAGE_OS_OFFER = {
  /** Link text on other pages. The /village-os heading is heroTitle. */
  title: "Get your Village OS",
  heroTitle: "Start your own game",
  lede:
    "Village OS is an open-source, infinitely customizable foundation, with an open library of modules we openly share for how we create our Games. The Game includes a Game Guide. Amora runs on it today, and the code is open to every village: take it and start building yours.",
  amoraLine: "See a village running on it at amora.regencivics.earth.",
  /**
   * The four modules Village OS ships with and will not let a village switch
   * off (village-os docs/MODULES.md, "The four core modules"). Stages & Roles
   * is the module this site already describes as circles and seats. Profiles
   * is the fourth. The registry also says "journeys" on Profiles; that word
   * is banned in member-facing copy, so the line names the rest. Game Guide
   * is in the lede and is not one of the four.
   */
  standardLabel: "Games come standard with:",
  /** Over the three ways to get it. */
  gatesTitle: "Three gates",
  standardModules: [
    { name: "Quests", line: "Post work, claim it, submit it, and consent to release recognition." },
    { name: "Gratitude", line: "Recognition sends, lunar cycles, and the value pool distributed at each close." },
    { name: "Stages & Roles", line: "Circles and roles: stages, capabilities, and appointments." },
    { name: "Profiles", line: "Handles, balances, and each member's own ledger." },
  ],

  self: {
    key: "self",
    kicker: "Option 1",
    gate: "Gate 1",
    path: "Build it",
    title: "Run it yourself",
    tag: "Free and open source",
    blurb: "Take the code and start today. You need no application, no invitation and no help from us.",
    lines: [
      "Village OS is free and open source. Host it on your own server, choose your settings and modules, and change any part of the code.",
      SETUP_GUIDE_NOTE,
      "The software is free. You pay your own hosting provider, and setup needs a computer. Connect email early: until it works, nobody can reset a forgotten password.",
      "New modules you offer back to the shared Module Library get reviewed and can reach every village.",
      "The licence is AGPL-3.0. Use it and change it freely, and when other people use your changed version, share its code with them.",
      NO_SUPPORT_DESK_NOTE,
    ],
  } satisfies OfferCard,
  selfButton: "Get the code",
  selfCopyGuide: "Copy the setup guide",
  selfCopied: "Copied. Paste it into an AI assistant that can run commands on your computer, such as Claude Code.",
  selfCopyFailed: "Copying didn't work in this browser. Open the setup guide and copy it from there.",
  selfOpenGuidePrompt: "Open the setup guide",
  selfStarterKit: "Download the starter kit",
  selfReadGuide: "Read the step-by-step guide",
  selfGuideHint:
    "The setup guide is a prompt for an AI assistant that can read files and run commands on your computer, such as Claude Code or any assistant with a terminal. A chat app in your browser can't do the steps. The assistant explains each step, asks before it runs anything, and never asks for your passwords.",
  selfPending: CODE_OPENS_SOON_LINE,

  hosted: {
    key: "hosted",
    kicker: "Option 2",
    gate: "Gate 2",
    path: "We host it",
    title: "We host it for you",
    tag: HOSTED_TAG,
    blurb: HOSTED_BLURB,
    lines: [
      HOSTED_BY_LINE,
      HOSTED_DRAFT_LINE,
      "Your village's data stays yours. Ask any time and we export it and help you move to your own server.",
      "Hosting is free and never depends on giving.",
      HOSTED_WHO_LINE,
    ],
  } satisfies OfferCard,
  hostedButton: "Ask us to host your village",

  custom: {
    key: "custom",
    kicker: "Or",
    gate: "Gate 3",
    path: "Contract the team",
    title: "A custom build with our team",
    tag: "A paid build",
    /** At a glance. The milestone sentence stays in lines. */
    priceBadge: `A paid build, ${CUSTOM_GAME_PRICE}`,
    blurb: CUSTOM_CONTRACT_LINE,
    lines: [
      "For a project that wants its Game designed and built with the core team over a season.",
      `It is a ${CUSTOM_GAME_PRICE} build, paid in milestones. You own the result completely.`,
    ],
  } satisfies OfferCard,
  customButton: "See custom builds",

  circle: {
    kicker: "Weekly support",
    title: "Sessions for Game Creators",
    /**
     * lines[1] is the membership sentence. /village-os shows it only once
     * VILLAGE_OS_MEMBERSHIP_URL is set, after the Legal session rules on it.
     * lines[3] is the weekly meeting. While our live calls are paused the page
     * says `paused` in its place, and the button leads to the recordings: the
     * call's own page would only say that nobody is there.
     */
    lines: [
      "The Church of the Regenerative Earth (CORE) is the spiritual heart of ReGen Civics. We are the Earth, choosing to heal itself.",
      "Setting up a recurring gift to CORE makes you a member of the church, and members join the founders circles.",
      CORE_HOSTING_LINE,
      "Each week, Game Creators meet to walk through starting a village on Village OS.",
      "Circles offer spiritual and peer support. For medical or mental health care, please see a licensed professional.",
    ],
    button: "Become a member of CORE",
    donateButton: "Donate",
    joinButton: "Join the call",
    paused: "Game Creators meet on our live calls to walk through starting a village on Village OS. The calls are on pause at the moment, and these meetings come back with them.",
  },

  forge: {
    kicker: "Your own module",
    title: "Forge your own module",
    body: "Plug in your own AI agents to build modules and bring your Game to life in a way we can all learn from. New modules you offer back to the shared Module Library get reviewed and can reach every village.",
  },

  /**
   * Tools integrating with Village OS. Add a row to grow the list.
   * Hypha and LocalScale URLs are the ones already used on this site.
   * Saberra has no public URL in this repo (village-os module `saberra`,
   * Organisational Memory). Spell the name as Saberra.
   */
  tools: {
    kicker: "Interoperability",
    title: "Tools in the ecosystem",
    integrateTitle: "Integrate your tool",
    integrateBody: "Tool builders join the interoperability sessions to bring a tool into the Village OS ecosystem we're co-creating.",
    integrateButton: "Join the interoperability sessions",
    integrateHref: "/interop-sessions",
    items: [
      { name: "Hypha", url: "https://app.hypha.earth/", line: "Governance and DAO tooling." },
      { name: "LocalScale", url: "https://localscale.org/", line: "Bioregional economic tools." },
      {
        name: "Saberra",
        url: "",
        line: "Keeps a record of how a village is organized, and suggests changes to its circles and roles.",
      },
    ],
  },

  questTitle: "The hosting quest",
  fieldGuide: {
    kicker: "Field guide",
    title: "Good to know",
    open: "Open the field guide",
    close: "Close the field guide",
  },
  notesOpen: "Open the notes",
  notesClose: "Hide the notes",

  howHostingWorks: [
    { title: "Ask", body: "Sign in, pick your accepted Season 2 application, and tell us a few things about your village." },
    { title: "We draft", body: "A person on our team reads your request and drafts a first version of your village from your application." },
    { title: "You choose", body: "You review the draft, change what you like, and choose what goes live." },
    { title: "You're live", body: HOSTING_LIVE_STEP },
  ],

  facts: [
    LANGUAGE_FACT,
    TEAM_READS_FACT,
    KEPT_WHERE_FACT,
  ],

  thankYou: {
    title: "Thank you. Your request is in.",
    body: "A person from our team reads every request and writes to you with next steps.",
    giftLine:
      "If you'd like to join the founders circles, you can become a member of CORE with a recurring gift. It is separate from your request and changes nothing about it.",
    notNow: "Not now",
  },

  /** The body follows the intake window: see notEligibleCopy below. */
  notEligible: {
    title: "Hosting this season is for accepted Season 2 projects",
    applyButton: "Apply to Season 2",
  },

  /** The last page of every session board (ADR-68, ADR-69). Date-free, so closed boards stay true. */
  board: {
    title: "Get your Village OS",
    lede: "Amora runs its village on Village OS. Your project can too. Pick the way that fits your team.",
    selfLine: "Free, open source and open to every village. Host it yourself, with your own AI assistant as your guide.",
    hostedLine: `We cover the hosting of ${HOSTED_VILLAGES_PER_SEASON} villages each season. Accepted Season 2 projects can ask, and we draft your first version with you.`,
    link: "regencivics.earth/village-os",
  },
} as const;

/**
 * What the server leaves out of the words and the head it serves for
 * /village-os and /village-os/host, by name, in every state of the page's two
 * switches (server/crawler-village-os.test.ts holds each one out):
 *
 *   - `codeOpensSoon`: the line that says the code is still to open.
 *   - `languages`: the sentence on which languages the software reads in.
 *   - `whoHosts`: the three sentences that say who runs a hosted village and
 *     who is behind it: the hosting card's blurb and first note, and the line
 *     in the weekly support section. They agree since 2026-12-31
 *     (the ReGen Civics team runs it, CORE is the fiscal sponsor) and wait for
 *     Legal to read "fiscal sponsor" (ADR-104).
 *   - `whoContracts`: the sentence on who a custom build is contracted with.
 *   - `hostedVillages`: three more sentences about who keeps a hosted
 *     village running, and where: the last step of the hosting quest ("We
 *     update it"), and two facts under "Good to know", that our team
 *     can read what a hosted village stores, and where hosted villages are
 *     kept. They wait with `whoHosts` for the page's own wording
 *     (docs/planning/LLM_DISCOVERABILITY_PLAN.md, section 11, item 15).
 *
 * A sentence leaves this list when its new words are agreed, and the served
 * words pick it up from the card it sits on.
 */
export const VILLAGE_OS_HELD_BACK = {
  codeOpensSoon: [CODE_OPENS_SOON_LINE],
  languages: [LANGUAGE_FACT],
  whoHosts: [HOSTED_BLURB, HOSTED_BY_LINE, CORE_HOSTING_LINE],
  whoContracts: [CUSTOM_CONTRACT_LINE],
  hostedVillages: [HOSTING_LIVE_STEP, TEAM_READS_FACT, KEPT_WHERE_FACT],
} as const;

const HELD_BACK_LINES: ReadonlySet<string> = new Set<string>(Object.values(VILLAGE_OS_HELD_BACK).flat());

/** A card's notes or a list as the server serves them: the page's own lines, in its order, without the held-back ones. */
export function servedLines(lines: readonly string[]): string[] {
  return lines.filter((line) => !HELD_BACK_LINES.has(line));
}

/**
 * Sentences the server serves only once the code link switch is on, because
 * each speaks of something that switch opens. The page shows them in both
 * states, with its own line about what opens soon beside them.
 */
export const VILLAGE_OS_NEEDS_CODE_LINK: readonly string[] = [SETUP_GUIDE_NOTE, NO_SUPPORT_DESK_NOTE];

/** servedLines while the code link switch is off: without the sentences that need it on. */
export function servedLinesWithoutCode(lines: readonly string[]): string[] {
  return servedLines(lines).filter((line) => !VILLAGE_OS_NEEDS_CODE_LINK.includes(line));
}

/**
 * The facts the server serves with the words of /village-os
 * (server/_core/crawler-content.ts): the page's own list, in its order,
 * without the held-back ones. While every fact on the page is held back this
 * list is empty, and the words carry no "Good to know" heading.
 */
export const VILLAGE_OS_SERVED_FACTS: readonly string[] = servedLines(VILLAGE_OS_OFFER.facts);

/** What notEligibleCopy returns. */
export type NotEligibleCopy = {
  title: string;
  /** The paragraph the page shows: `hosting`, a space, `selfHost`. */
  body: string;
  /** Who hosting is for this season, and how to apply while Season 2 takes applications. */
  hosting: string;
  /** The sentence about running Village OS yourself. */
  selfHost: string;
  showApply: boolean;
};

/**
 * What /village-os/host tells a signed-in founder with no accepted Season 2
 * project. Season 2 takes rolling applications only until its crowdpooling
 * round opens (intakeStatus in shared/applicationWindow.ts), so the apply
 * sentence and the apply button show only while that window is open. After
 * it closes, a new applicant can no longer become eligible this season, and
 * the copy points to running Village OS yourself.
 *
 * The page shows `body`. Its two parts are also given apart, because the
 * server serves the sentence about running Village OS yourself only once the
 * code link switch is on (villageOsHostContent in server/_core/crawler-content.ts).
 */
export function notEligibleCopy(intake: IntakeStatus = intakeStatus()): NotEligibleCopy {
  const title = VILLAGE_OS_OFFER.notEligible.title;
  const rolling = intake.rolling && intake.openSeason === HOSTING_SEASON;
  const hosting = rolling
    ? "Season 2 applications are open and rolling until " +
      intake.closesOn +
      ". Apply, and once your project is accepted you can ask us to host your village."
    : "Hosting this season is for projects accepted into Season 2.";
  const selfHost = rolling ? "You can also run Village OS yourself today." : "You can run Village OS yourself today.";
  return { title, body: `${hosting} ${selfHost}`, hosting, selfHost, showApply: rolling };
}

/** Words the free and hosted surfaces never use. The custom card may say it is paid. */
export const OFFER_FORBIDDEN_WORDS = [
  /\bfee(s)?\b/i,
  /\bprice(d|s)?\b/i,
  /\bsubscri(be|ption)/i,
  /\bpay (to|for) host/i,
  /\bunlock/i,
  /\bin exchange for\b/i,
  /\byour gift gets you\b/i,
  /tax[- ]deductible/i,
  /\bcharitable\b/i,
  /\btherapy\b/i,
  /\bcounsel(l)?ing\b/i,
  /\bclinical\b/i,
  /\bconfidential\b/i,
];

/* --------------------------------------------------------------- the form */

const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));

/**
 * What the hosting request asks. Bounded well above the stored lengths only
 * where the server trims; consents must be exactly true.
 */
export const hostingRequestInput = z.object({
  applicationId: z.number().int().positive(),
  villageName: z.string().trim().min(2).max(120),
  /** A name for its web address, letters, digits and hyphens. */
  preferredAddress: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/, "Use letters, numbers and hyphens, like riverbend.")
    .optional()
    .or(z.literal("")),
  ownDomain: optionalText(253),
  country: optionalText(80),
  timeZone: optionalText(64),
  language: optionalText(40),
  memberWord: optionalText(40),
  currencyName: optionalText(40),
  tagline: optionalText(160),
  circleInterest: z.boolean().optional(),
  consentDraft: z.literal(true),
  consentHosting: z.literal(true),
  /** Which hosting words the page showed (CONSENT_HOSTING_VERSION). A page left open across a deploy sends none, and is kept as the first words. */
  hostingWords: z.number().int().min(1).optional(),
});
export type HostingRequestInput = z.infer<typeof hostingRequestInput>;

export const HOSTING_REQUEST_STATUSES = ["requested", "reviewing", "drafting", "live", "declined", "withdrawn"] as const;
export type HostingRequestStatus = (typeof HOSTING_REQUEST_STATUSES)[number];

export const HOSTING_STATUS_LABEL: Record<HostingRequestStatus, string> = {
  requested: "Request received",
  reviewing: "A person is reading it",
  drafting: "Drafting your village",
  live: "Your village is live",
  declined: "Not this season",
  withdrawn: "Withdrawn",
};

/**
 * What a founder agrees we may use (Rye, 2026-12-26: "we'll use ANY
 * information they give us to provide them the best experience").
 *
 * The request keeps WHICH words were ticked in `consentDraft`: 1 is the first
 * wording, which named the Season 2 application's own fields and nothing else;
 * 2 is this one. A founder who ticked 1 agreed to the application only, so the
 * admin queue says so. New words that change what is agreed take the next
 * number, never an old one.
 */
export const CONSENT_DRAFT_VERSION = 2;
export const CONSENT_DRAFT_LINE =
  "Use any information we give ReGen Civics, now or later, to draft our village and give us the best experience you can. That includes our application, this request, our answers in the weekly sessions and our Village profile.";

/** What a stored `consentDraft` agreed to. */
export type DraftConsent = "none" | "application" | "everything";
export function draftConsentOf(stored: number | null | undefined): DraftConsent {
  if (!stored) return "none";
  return stored >= 2 ? "everything" : "application";
}
/**
 * What a founder agrees to about hosting. The request keeps WHICH words were
 * ticked in `consentHosting`: 1 named "the settings and keys" alone; 2 says
 * everything a host can read, and what we promise about it (Rye, 2026-12-31).
 */
export const CONSENT_HOSTING_VERSION = 2;
/** Whether a stored request was ticked against the words that say our team can read everything. */
export const agreedToFullHosting = (stored: number | null | undefined): boolean => (stored ?? 0) >= 2;
export const CONSENT_HOSTING_LINE =
  "I understand the ReGen Civics team runs the server and can read everything my village stores, including members' details, messages and private journals. The team acts in full integrity and never inspects our data unless we ask, or it's part of fixing or improving features. We can take over the hosting at any time. The data is kept with Railway in the United States.";

/* ---------------------------------------------------- the first draft */

/**
 * The application fields the first-draft seed reads, and only these. They are
 * the ones the first consent wording named, so the seed is inside what every
 * founder agreed to, whichever wording they ticked.
 */
export const DRAFT_FIELDS = [
  "projectName",
  "location",
  "country",
  "vision",
  "landStatus",
  "teamSize",
  "governanceApproach",
  "regenerativePractices",
  "communityEngagement",
  "meetingFrequency",
] as const;
export type DraftField = (typeof DRAFT_FIELDS)[number];

export type VillageSeed = {
  villageName: string | null;
  place: string | null;
  purpose: string | null;
  land: string | null;
  teamSize: string | null;
  governance: string | null;
  practices: string | null;
  community: string | null;
  rhythm: string | null;
  memberWord: string | null;
  currencyName: string | null;
  tagline: string | null;
  /** What the draft still needs a person to fill in. Nothing is invented. */
  gaps: string[];
};

const text = (v: unknown): string | null => {
  if (v == null) return null;
  if (Array.isArray(v)) {
    const parts = v.map((x) => String(x).trim()).filter(Boolean);
    return parts.length ? parts.join(", ") : null;
  }
  const s = String(v).trim();
  return s ? s : null;
};

/**
 * A starting set for a village from its application and its request. Pure:
 * reads only DRAFT_FIELDS plus the request's own words, invents nothing, and
 * lists every gap for the person drafting.
 */
export function applicationToVillageSeed(
  app: Partial<Record<DraftField, unknown>>,
  request: { villageName?: string | null; memberWord?: string | null; currencyName?: string | null; tagline?: string | null } = {},
): VillageSeed {
  const place = [text(app.location), text(app.country)].filter(Boolean).join(", ") || null;
  const seed: VillageSeed = {
    villageName: text(request.villageName) ?? text(app.projectName),
    place,
    purpose: text(app.vision),
    land: text(app.landStatus),
    teamSize: text(app.teamSize),
    governance: text(app.governanceApproach),
    practices: text(app.regenerativePractices),
    community: text(app.communityEngagement),
    rhythm: text(app.meetingFrequency),
    memberWord: text(request.memberWord),
    currencyName: text(request.currencyName),
    tagline: text(request.tagline),
    gaps: [],
  };
  const labels: [keyof VillageSeed, string][] = [
    ["villageName", "the village's name"],
    ["place", "where it is"],
    ["purpose", "what it is for"],
    ["governance", "how it decides"],
    ["memberWord", "what members are called"],
    ["currencyName", "what its gratitude or credits are called"],
    ["tagline", "a one-line welcome"],
  ];
  seed.gaps = labels.filter(([k]) => !seed[k]).map(([, label]) => label);
  return seed;
}
