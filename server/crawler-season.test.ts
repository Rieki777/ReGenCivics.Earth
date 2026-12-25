/**
 * /season2 and /season-schedule for a reader without JavaScript.
 *
 * Until this change /season2 answered with the home page's title and carried
 * lines its page had dropped (a token swap that made a project and the
 * alliance "co-invested", a standard "an investor will actually apply", two
 * sentences about the cooperative that are not COOP's), and it said "the
 * upcoming sessions" through a pause. /season-schedule gave no words at all.
 *
 * Three things are held here. Every sentence copied from a page is still in
 * that page's file. Every line about following or joining live reads the
 * Season's state, in all of its states, and with no answer nothing is said
 * about live sessions. And the sentences about the cooperative are COOP's.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { COOP } from "../shared/fund";
import {
  ACCEPTANCE_LINE,
  APPLY_ANYTIME_LINE,
  CROWDPOOL_ROUND_LINE,
  FOLLOW_ALONG_HREF,
  FOLLOW_ALONG_LABEL,
  NEXT_SEASON_LINE,
  applicationCopy,
  intakeStatus,
} from "../shared/applicationWindow";
import { CROWDPOOLING_WORDING, MONEY_ROUTE_LINE } from "../shared/crowdpoolCopy";
import { SEASON2_FULL_TITLE, SEASON2_HEAD } from "../shared/season2Head";
import { LIVE_PAUSE_NOTICE } from "../shared/livePause";
import { DATES_BY_EMAIL } from "../shared/seasonProgress";
import { ACTIVE_SEASON, SEASON_SCHEDULES } from "../shared/seasonSchedule";
import { sessionWhen } from "../shared/sessionClock";

/** The pause switches, the Season's standing and the database, as the shared reader asks for them. */
const live = vi.hoisted(() => ({
  database: true,
  pause: async (): Promise<unknown> => ({ season2: false, open_access: false }),
  season: async (): Promise<unknown> => ({ phase: "running", ran: [], week: null, next: null, setByHand: false }),
  asked: 0,
}));

vi.mock("./db", () => ({ getDb: async () => (live.database ? {} : null) }));
vi.mock("./lib/livePause", () => ({ livePauseStatus: () => live.pause() }));
vi.mock("./lib/seasonSchedule", () => ({
  seasonStanding: () => {
    live.asked++;
    return live.season();
  },
}));

import type { CrawlerContent, LiveSessions } from "./_core/crawler-content";
import {
  SEASON2_PAGE_WORDS,
  SEASON_SCHEDULE_PAGE_WORDS,
  applicationLines,
  season2Content,
  seasonScheduleContent,
} from "./_core/crawler-season";

const root = resolve(__dirname, "..");
/** A page's file as one line, so a sentence that wraps in the file is still found. */
const pageFile = (path: string) => readFileSync(resolve(root, path), "utf8").replace(/\s+/g, " ");
const season2Page = pageFile("client/src/pages/Season2.tsx");
const schedulePage = pageFile("client/src/pages/SeasonSchedule.tsx");

const SEASON = SEASON_SCHEDULES[ACTIVE_SEASON];

/** Weeks 1 to 6, as they ran before the pause of 2026-11-09. */
const SIX_RAN = [
  "2026-09-26", "2026-10-07", "2026-10-14", "2026-10-21", "2026-10-28", "2026-11-04",
].map((day, i) => ({ week: i + 1, start: new Date(`${day}T18:00:00Z`) }));
const ALL_RAN = Array.from({ length: SEASON.weeks.length }, (_, i) => ({ week: i + 1, start: new Date(Date.UTC(2026, 8, 26 + 7 * i, 18)) }));
const NEXT = { week: 7, start: new Date("2027-01-27T18:00:00Z"), title: "Week 7: Legal Structures Part 1" };

const standing = (phase: string, more: Record<string, unknown> = {}) =>
  ({ phase, ran: SIX_RAN, week: null, next: null, setByHand: false, ...more }) as never;
const ON = { season2: false, open_access: false };

const RUNNING: LiveSessions = { pause: ON, season: standing("running", { next: NEXT }) };
const BEFORE: LiveSessions = { pause: ON, season: standing("before", { ran: [], next: NEXT }) };
const PAUSED: LiveSessions = { pause: { season2: true, open_access: false }, season: standing("paused") };
const ALL_PAUSED: LiveSessions = { pause: { season2: true, open_access: true }, season: standing("paused") };
const BETWEEN: LiveSessions = { pause: ON, season: standing("between") };
const FINISHED: LiveSessions = { pause: ON, season: standing("finished", { ran: ALL_RAN }) };
const NO_ANSWER: LiveSessions = { pause: null, season: null };
/** The switches answered and the Season's rows did not. */
const NO_SEASON: LiveSessions = { pause: ON, season: null };
const NO_ROWS: LiveSessions = { pause: ON, season: standing("unknown", { ran: null }) };

/** While Season 2 takes rolling applications (October 1, 2026 to March 20, 2027). */
const ROLLING = intakeStatus(new Date("2026-12-24T12:00:00Z"));
/** A Design Season with no rolling intake: applications are held and the copy says to follow along. */
const FOLLOWING = intakeStatus(new Date("2027-10-15T12:00:00Z"));
/** The Rest Season: review for the next Season is open. */
const REVIEWING = intakeStatus(new Date("2027-07-10T12:00:00Z"));
/** The Build Season: applications are held and no Season is live. */
const HELD = intakeStatus(new Date("2027-04-10T12:00:00Z"));

/** The off-screen copy of the words: what an HTML-fetching crawler reads. */
function words(c: CrawlerContent): string {
  return c.bodyHtml.match(/<div id="__crawler_content__"[^>]*>([\s\S]*)<\/div>/)?.[1] ?? "";
}

/** Any word about a session, a call, a pause, a recording or a way to follow one. */
const ABOUT_SESSIONS =
  /\bsessions?\b|\bcalls?\b|pause|recording|follow along|tune in|upcoming|weekly|calendar|streams? live|href="(?:https:\/\/regencivics\.earth)?\/schedule|href="\/season-schedule/i;

/** A description that speaks of the Season meeting. One that does is given only while a session is ahead. */
const SPEAKS_OF_MEETING = /when it meets each week|every session/;

const quiet: [string, LiveSessions][] = [
  ["paused", PAUSED],
  ["every series paused", ALL_PAUSED],
  ["between dates", BETWEEN],
  ["finished", FINISHED],
];
const unreadable: [string, LiveSessions][] = [
  ["no answer", NO_ANSWER],
  ["no answer about the Season", NO_SEASON],
  ["no rows for the Season", NO_ROWS],
];
const every: [string, LiveSessions][] = [["running", RUNNING], ["about to start", BEFORE], ...quiet, ...unreadable];

describe("the intake fixtures", () => {
  it("are the four states of the applications window", () => {
    expect([ROLLING.rolling, ROLLING.reviewing, ROLLING.followAlong]).toEqual([true, true, false]);
    expect([FOLLOWING.rolling, FOLLOWING.reviewing, FOLLOWING.followAlong]).toEqual([false, false, true]);
    expect([REVIEWING.rolling, REVIEWING.reviewing, REVIEWING.followAlong]).toEqual([false, true, false]);
    expect([HELD.rolling, HELD.reviewing, HELD.followAlong]).toEqual([false, false, false]);
  });
});

describe("the sentences copied from the two pages are still in their files", () => {
  const flat = (value: unknown): string[] =>
    typeof value === "string" ? [value] : Array.isArray(value) ? value.flatMap(flat) : value && typeof value === "object" ? Object.values(value).flatMap(flat) : [];

  it.each(flat(SEASON2_PAGE_WORDS))("/season2 still says: %s", (sentence) => {
    expect(season2Page).toContain(sentence);
  });

  it("copies more than a handful of sentences from /season2, so the check above has something to hold", () => {
    expect(flat(SEASON2_PAGE_WORDS).length).toBeGreaterThanOrEqual(25);
  });

  it.each(flat(SEASON_SCHEDULE_PAGE_WORDS))("/season-schedule still says: %s", (sentence) => {
    expect(schedulePage).toContain(sentence);
  });

  it("the two titles /season-schedule changes to are the page's own templates", () => {
    expect(schedulePage).toContain("`${seasonName} is on pause`");
    expect(schedulePage).toContain("`${seasonName} has finished`");
    expect(SEASON_SCHEDULE_PAGE_WORDS.pausedTitle("Season Two")).toBe("Season Two is on pause");
    expect(SEASON_SCHEDULE_PAGE_WORDS.finishedTitle("Season Two")).toBe("Season Two has finished");
  });

  it("the two descriptions /season-schedule sets while a session is ahead are the page's own templates", () => {
    // The page fills them with config.name. Here each is filled the same way and looked for in the page's file.
    const asInPage = (template: (season: string) => string) => `\`${template("${config.name}")}\``;
    expect(schedulePage).toContain(asInPage(SEASON_SCHEDULE_PAGE_WORDS.descriptionWithVote));
    expect(schedulePage).toContain(asInPage(SEASON_SCHEDULE_PAGE_WORDS.descriptionWithTime));
    expect(SEASON_SCHEDULE_PAGE_WORDS.descriptionWithTime("Season Two")).toBe("Sign up for Season Two, see when it meets each week, and add every session to your calendar.");
    expect(SEASON_SCHEDULE_PAGE_WORDS.descriptionWithVote("Season Two")).toMatch(/^Sign up for Season Two and vote on when it meets each week\. /);
    // The third, for every other state, is the one the route table holds.
    expect(schedulePage).toContain("`The weeks of ${config.name} so far, with their recordings, and the projects taking part.`");
    expect(pageFile("server/_core/vite.ts")).toContain("description: `The weeks of ${SEASON_SCHEDULES[ACTIVE_SEASON].name} so far, with their recordings, and the projects taking part.`");
  });

  it("the shared sentences are the ones the pages read", () => {
    for (const name of ["DATES_BY_EMAIL", "LIVE_PAUSE_NOTICE", "FOLLOW_ALONG_HREF", "FOLLOW_ALONG_LABEL", "COOP.statement", "COOP.notAnOffer", "APPLY_BUTTON_LABEL", "READINESS_HREF"]) {
      expect(season2Page, name).toContain(name);
    }
    for (const name of ["DATES_BY_EMAIL", "LIVE_PAUSE_NOTICE", "ranLine", "restLine", "APPLY_BUTTON_LABEL", "READINESS_HREF"]) {
      expect(schedulePage, name).toContain(name);
    }
  });
});

describe("/season2 in every state", () => {
  it.each(every)("opens on the page's title and its own words: %s", (_state, state) => {
    const text = words(season2Content(state, ROLLING));
    expect(text).toContain(`<h1>${SEASON2_HEAD.title}</h1>`);
    expect(text).toContain("Season Two selects thirteen regenerative land projects across every stage, scale, and approach to regeneration.");
    expect(text).toContain(`<h2>${SEASON2_PAGE_WORDS.arcHeading}</h2>`);
    for (const step of SEASON2_PAGE_WORDS.arc) expect(text).toContain(`<li><strong>${step.title}.</strong> ${step.body.replace(/'/g, "'")}</li>`);
    for (const item of SEASON2_PAGE_WORDS.gets) expect(text).toContain(`<li><strong>${item.title}.</strong> ${item.body}</li>`);
    expect(text).toContain(`<p>${SEASON2_PAGE_WORDS.openSourced}</p>`);
  });

  it.each(every)("answers what the Season costs whole or not at all, and here not at all: %s", (_state, state) => {
    const c = season2Content(state, ROLLING);
    const all = `${c.title} ${c.description} ${words(c)}`;
    // The page answers in one paragraph: its fees, and what a team brings, a swap among them.
    expect(season2Page).toContain(
      "No fee to apply. No fee to take part. What you bring is your team's time and a token swap that ties your project and the alliance to each other.",
    );
    expect(season2Page).toContain("What it costs");
    // Neither the heading nor either sentence on fees is served, so half an answer is never given.
    expect(all).not.toMatch(/What it costs|No fee|Free to enter/i);
  });

  it.each(every)("carries none of the lines the page dropped: %s", (_state, state) => {
    const text = words(season2Content(state, ROLLING));
    // The old words, by the phrases that marked them.
    for (const gone of ["co-invested", "an investor will actually apply", "thirteen seats, selected on the Equinox", "is being designed to steward", "rather than alone", "the aim is all thirteen"]) {
      expect(text, gone).not.toContain(gone);
    }
    expect(text).not.toMatch(/\binvest/i);
    expect(text).not.toMatch(/rather than/);
  });

  it.each(every)("says nothing about tokens or a swap: %s", (_state, state) => {
    const text = words(season2Content(state, ROLLING));
    expect(text).not.toMatch(/token|swap|\$RCivics|RCVoice|RGVoice/i);
    // The page's own sentence on the swap stays on the page.
    expect(season2Page).toContain("a token swap that ties your project and the alliance to each other");
  });

  it.each(every)("speaks of the cooperative in COOP's sentences only, with its disclaimer once: %s", (_state, state) => {
    const text = words(season2Content(state, ROLLING));
    expect(text).toContain(`<h2>${COOP.name}</h2>`);
    expect(text.split(COOP.statement)).toHaveLength(2);
    expect(text.split(COOP.notAnOffer)).toHaveLength(2);
    expect(text).toContain(`<a href="/fund">${SEASON2_PAGE_WORDS.coopLink}</a>`);
    // Take COOP's own strings and the page's link away, and nothing about the cooperative is left.
    const rest = [COOP.statement, COOP.notAnOffer, COOP.name, SEASON2_PAGE_WORDS.coopLink].reduce((left, part) => left.split(part).join(""), text);
    expect(rest).not.toMatch(/cooperative|treasury|co-own/i);
  });

  it.each(every)("says where money goes, in the page's last step, and prints no binding wording: %s", (_state, state) => {
    const text = words(season2Content(state, ROLLING));
    // The page's last step ends on the sentence on where money goes, and so does the step served.
    const last = SEASON2_PAGE_WORDS.arc[3];
    expect(last.body.endsWith(` ${MONEY_ROUTE_LINE}`)).toBe(true);
    expect(season2Page).toContain(`body: "${last.body}"`);
    expect(text).toContain(`<li><strong>${last.title}.</strong> ${last.body}</li>`);
    // Once, and nowhere else.
    expect(text.split(MONEY_ROUTE_LINE)).toHaveLength(2);
    // The binding wording is printed whole or not at all, and here it is not printed.
    expect(text).not.toContain(CROWDPOOLING_WORDING);
    expect(text).not.toMatch(/campaigns shown today|coordinates and accounts/);
  });

  it.each(every)("carries the head the page sets, from the one constant: %s", (_state, state) => {
    const c = season2Content(state, ROLLING);
    expect(c.title).toBe(SEASON2_FULL_TITLE);
    expect(c.title).toBe(`${SEASON2_HEAD.title} | ReGen Civics`);
    expect(c.description).toBe(SEASON2_HEAD.description);
    expect(c.jsonld).toBeUndefined();
    expect(c.robots).toBeUndefined();
  });

  it("the page sets that head from the same constant, and says nothing about the cooperative in it", () => {
    expect(season2Page).toContain("title={SEASON2_HEAD.title}");
    expect(season2Page).toContain("description={SEASON2_HEAD.description}");
    expect(season2Page).not.toMatch(/description="Season Two selects/);
    expect(`${SEASON2_HEAD.title} ${SEASON2_HEAD.description}`).not.toMatch(/cooperative|treasury|co-own|token|swap|invest/i);
    // Its sentences are the opening two of the page's own.
    expect(SEASON2_HEAD.description.split(". ")).toHaveLength(2);
  });

  it("the route table's own entry, which stands when the words cannot be built, holds the same head", () => {
    const routes = readFileSync(resolve(root, "server/_core/vite.ts"), "utf8");
    expect(routes).toContain(`"/season2":     { title: "${SEASON2_FULL_TITLE}", description: "${SEASON2_HEAD.description}",`);
  });
});

describe("/season2 and its live sessions", () => {
  it.each([["running", RUNNING], ["about to start", BEFORE]] as [string, LiveSessions][])("%s: says how to follow along, in the page's words", (_state, state) => {
    const text = words(season2Content(state, ROLLING));
    expect(text).toContain(`<p><a href="${FOLLOW_ALONG_HREF}">${FOLLOW_ALONG_LABEL}</a>. ${SEASON2_PAGE_WORDS.followAlong}</p>`);
    expect(text).toContain(`<li><a href="/season-schedule">${SEASON2_PAGE_WORDS.scheduleLink}</a></li>`);
    expect(text).not.toMatch(/pause|recording/i);
  });

  it("paused: says so in the site's words, and that dates come by email", () => {
    const text = words(season2Content(PAUSED, ROLLING));
    expect(text).toContain(`<p>Season Two is on pause. <a href="https://regencivics.earth${LIVE_PAUSE_NOTICE.recordingsHref}">Recordings of past sessions</a> are free to watch. ${DATES_BY_EMAIL}</p>`);
    // The applications line says it too, as the page's notice does.
    expect(text).toContain(`${LIVE_PAUSE_NOTICE.heading}. ${LIVE_PAUSE_NOTICE.ifAccepted}`);
  });

  it("every series paused: carries the site's whole notice", () => {
    const text = words(season2Content(ALL_PAUSED, ROLLING));
    expect(text).toContain(`<p>${LIVE_PAUSE_NOTICE.heading}. ${LIVE_PAUSE_NOTICE.body} `);
    expect(text).toContain(`>${LIVE_PAUSE_NOTICE.recordingsLabel}</a>. ${DATES_BY_EMAIL}</p>`);
  });

  it("between dates: says the next sessions have no dates yet", () => {
    const text = words(season2Content(BETWEEN, ROLLING));
    expect(text).toContain(`<p>${SEASON2_PAGE_WORDS.betweenDates.replace(/'/g, "'")}. ${DATES_BY_EMAIL} <a href="https://regencivics.earth/recordings">Recordings of past sessions</a> are free to watch.</p>`);
    expect(text).not.toMatch(/on pause/i);
  });

  it("finished: says the weekly sessions are done", () => {
    const text = words(season2Content(FINISHED, ROLLING));
    expect(text).toContain(`<p>${SEASON2_PAGE_WORDS.finished}. <a href="https://regencivics.earth/recordings">Recordings of past sessions</a> are free to watch.</p>`);
  });

  it.each(quiet)("%s: no word invites anyone to a session that is not ahead", (_state, state) => {
    const text = words(season2Content(state, ROLLING));
    expect(text).not.toContain(FOLLOW_ALONG_LABEL);
    expect(text).not.toMatch(/follow along live|streams live|tune in|upcoming sessions|sessions are running/i);
    expect(text).not.toContain('href="/season-schedule"');
    expect(text).not.toContain(FOLLOW_ALONG_HREF);
  });

  it.each(unreadable)("%s: says nothing about live sessions at all", (_state, state) => {
    for (const intake of [ROLLING, FOLLOWING, REVIEWING, HELD]) {
      const text = words(season2Content(state, intake));
      expect(text).not.toMatch(ABOUT_SESSIONS);
      expect(text).not.toMatch(/<p>\s*<\/p>|<li>\s*<\/li>/);
      // The page is still there, with how to apply.
      expect(text).toContain(`<a href="/apply">${applicationCopy(intake).buttonLabel}</a>`);
    }
  });

  it("the pattern for a word about sessions would catch each line it guards against", () => {
    for (const line of [
      SEASON2_PAGE_WORDS.followAlong,
      FOLLOW_ALONG_LABEL,
      `href="${FOLLOW_ALONG_HREF}"`,
      'href="/season-schedule"',
      SEASON2_PAGE_WORDS.betweenDates,
      SEASON2_PAGE_WORDS.finished,
      "Season Two is on pause.",
      LIVE_PAUSE_NOTICE.heading,
      LIVE_PAUSE_NOTICE.recordingsLabel,
      ACCEPTANCE_LINE,
      "the upcoming sessions",
      SEASON_SCHEDULE_PAGE_WORDS.nextSession,
      SEASON_SCHEDULE_PAGE_WORDS.allRecordings,
    ]) {
      expect(ABOUT_SESSIONS.test(line), line).toBe(true);
    }
  });
});

describe("where applications stand, beside the Season's state", () => {
  it("rolling: the headline, what being accepted means, and the pause when there is one", () => {
    const copy = applicationCopy(ROLLING);
    expect(applicationLines("ahead", ROLLING)).toEqual([copy.headline, ACCEPTANCE_LINE]);
    expect(applicationLines("none", ROLLING)).toEqual([copy.headline, ACCEPTANCE_LINE]);
    expect(applicationLines("paused", ROLLING)).toEqual([copy.headline, ACCEPTANCE_LINE, `${LIVE_PAUSE_NOTICE.heading}. ${LIVE_PAUSE_NOTICE.ifAccepted}`]);
    // Being accepted means watching the sessions, so that line waits for an answer about them.
    expect(applicationLines("unknown", ROLLING)).toEqual([copy.headline]);
    expect(copy.headline).not.toMatch(ABOUT_SESSIONS);
  });

  it("after the round opens: says to follow along live only while a session is ahead", () => {
    const copy = applicationCopy(FOLLOWING);
    expect(copy.headline).toMatch(/follow along live/);
    expect(applicationLines("ahead", FOLLOWING)).toEqual([copy.headline, CROWDPOOL_ROUND_LINE, NEXT_SEASON_LINE]);
    for (const calls of ["paused", "none", "unknown"] as const) {
      const lines = applicationLines(calls, FOLLOWING);
      expect(lines).toEqual([copy.closedLine, CROWDPOOL_ROUND_LINE, NEXT_SEASON_LINE]);
      expect(lines.join(" ")).not.toMatch(ABOUT_SESSIONS);
    }
  });

  it("in review and while held: the page's own lines, which say nothing of sessions", () => {
    for (const calls of ["ahead", "paused", "none", "unknown"] as const) {
      expect(applicationLines(calls, REVIEWING)).toEqual([applicationCopy(REVIEWING).headline]);
      expect(applicationLines(calls, HELD)).toEqual([applicationCopy(HELD).headline, APPLY_ANYTIME_LINE]);
      expect([...applicationLines(calls, REVIEWING), ...applicationLines(calls, HELD)].join(" ")).not.toMatch(ABOUT_SESSIONS);
    }
  });
});

describe("/season-schedule", () => {
  it.each(every)("has words in every state, from its page: %s", (_state, state) => {
    const c = seasonScheduleContent(state, ROLLING);
    const text = words(c);
    expect(text).toMatch(/<h1>[^<]*Season Two[^<]*<\/h1>/);
    expect(text).toContain(`<h2>${SEASON_SCHEDULE_PAGE_WORDS.join}</h2>`);
    expect(text).toContain(`<strong>${applicationCopy(ROLLING).headline}</strong>`);
    expect(text).toContain(`<a href="/apply">${applicationCopy(ROLLING).buttonLabel}</a>`);
    expect(text).toContain(`<a href="/create-campaign#ready">${SEASON_SCHEDULE_PAGE_WORDS.readinessLink}</a>`);
    expect(c.title).toBeUndefined();
    expect(c.jsonld).toBeUndefined();
    expect(text).not.toMatch(/token|swap|\binvest/i);
    expect(text).not.toMatch(/<p>\s*<\/p>|<li>\s*<\/li>/);
  });

  it.each([["running", RUNNING], ["about to start", BEFORE]] as [string, LiveSessions][])("%s: is described as its page describes itself, by the vote on the weekly time while that vote is open", (_state, state) => {
    // The fixtures leave the weekly time to the vote.
    expect(seasonScheduleContent(state, ROLLING).description).toBe(SEASON_SCHEDULE_PAGE_WORDS.descriptionWithVote("Season Two"));
    // Once the time is set by hand, there is no vote to describe.
    const byHand: LiveSessions = { pause: state.pause, season: { ...state.season!, setByHand: true } };
    expect(seasonScheduleContent(byHand, ROLLING).description).toBe(SEASON_SCHEDULE_PAGE_WORDS.descriptionWithTime("Season Two"));
    // Neither depends on where applications stand.
    for (const intake of [FOLLOWING, REVIEWING, HELD]) {
      expect(seasonScheduleContent(state, intake).description).toBe(seasonScheduleContent(state, ROLLING).description);
    }
  });

  it.each([...quiet, ...unreadable])("%s: leaves the description to the route's own, which invites to no session", (_state, state) => {
    for (const setByHand of [false, true]) {
      const given: LiveSessions = { pause: state.pause, season: state.season ? { ...state.season, setByHand } : null };
      expect(seasonScheduleContent(given, ROLLING).description).toBeUndefined();
    }
  });

  it("both descriptions speak of the Season meeting, which is why they are given only while a session is ahead", () => {
    for (const template of [SEASON_SCHEDULE_PAGE_WORDS.descriptionWithVote, SEASON_SCHEDULE_PAGE_WORDS.descriptionWithTime]) {
      expect(template("Season Two")).toMatch(/^Sign up for Season Two/);
      expect(template("Season Two")).toMatch(SPEAKS_OF_MEETING);
    }
  });

  it("running: names the next session and how to follow along", () => {
    const text = words(seasonScheduleContent(RUNNING, ROLLING));
    expect(text).toContain("<h1>Season Schedule: Season Two</h1>");
    expect(text).toContain(`<p><strong>Next session.</strong> Week 7: Legal Structures Part 1, ${sessionWhen(NEXT.start)}.</p>`);
    expect(sessionWhen(NEXT.start)).toMatch(/^Wednesday, January 27 at 10:00\sAM PST$/);
    expect(text).toContain(`<p><a href="${FOLLOW_ALONG_HREF}">${FOLLOW_ALONG_LABEL}</a>.</p>`);
    expect(text).not.toMatch(/pause|no dates? yet/i);
  });

  it("running with a week that has no title: names it by its number", () => {
    const state: LiveSessions = { pause: ON, season: standing("running", { next: { ...NEXT, title: "" } }) };
    expect(words(seasonScheduleContent(state, ROLLING))).toContain("<strong>Next session.</strong> Week 7, Wednesday, January 27");
  });

  it("escapes a session's title", () => {
    const state: LiveSessions = { pause: ON, season: standing("running", { next: { ...NEXT, title: 'Week 7 </p><script>x</script> & "more"' } }) };
    const text = words(seasonScheduleContent(state, ROLLING));
    expect(text).toContain("Week 7 &lt;/p&gt;&lt;script&gt;x&lt;/script&gt; &amp; &quot;more&quot;,");
    expect(text).not.toContain("<script>");
  });

  it("paused: is titled as its page is, says what ran, and says the pause in the site's words", () => {
    const text = words(seasonScheduleContent(PAUSED, ROLLING));
    expect(text).toContain("<h1>Season Two is on pause</h1>");
    expect(text).toContain("<p>Six of the 13 weeks ran, from September 26 to November 4. Weeks 7 to 13 have no dates yet.</p>");
    expect(text).toContain(`<p>${DATES_BY_EMAIL}</p>`);
    expect(text).toContain("<p>Season Two is on pause. ");
    expect(words(seasonScheduleContent(ALL_PAUSED, ROLLING))).toContain(`<p>${LIVE_PAUSE_NOTICE.heading}. ${LIVE_PAUSE_NOTICE.body} `);
  });

  it("between dates: says what ran and that the rest have no dates yet", () => {
    const text = words(seasonScheduleContent(BETWEEN, ROLLING));
    expect(text).toContain("<h1>Season Schedule: Season Two</h1>");
    expect(text).toContain("<p>Six of the 13 weeks ran, from September 26 to November 4. Weeks 7 to 13 have no dates yet.</p>");
    expect(text).toContain(`<p>${DATES_BY_EMAIL}</p>`);
    expect(text).not.toMatch(/on pause/);
  });

  it("finished: is titled as its page is and says every week ran", () => {
    const text = words(seasonScheduleContent(FINISHED, ROLLING));
    expect(text).toContain("<h1>Season Two has finished</h1>");
    expect(text).toMatch(/<p>All 13 weeks ran, from September 26 to December \d+\.<\/p>/);
    expect(text).not.toMatch(/no dates? yet|on pause/);
    expect(text).not.toContain(DATES_BY_EMAIL);
  });

  it.each(quiet)("%s: points to the recordings and invites to no session", (_state, state) => {
    const text = words(seasonScheduleContent(state, ROLLING));
    expect(text).toContain(`<a href="${LIVE_PAUSE_NOTICE.recordingsHref}">${SEASON_SCHEDULE_PAGE_WORDS.allRecordings}</a>`);
    expect(text).not.toContain(FOLLOW_ALONG_LABEL);
    expect(text).not.toContain(SEASON_SCHEDULE_PAGE_WORDS.nextSession);
  });

  it.each(unreadable)("%s: says nothing about live sessions at all", (_state, state) => {
    for (const intake of [ROLLING, FOLLOWING, REVIEWING, HELD]) {
      const text = words(seasonScheduleContent(state, intake));
      expect(text).toContain("<h1>Season Schedule: Season Two</h1>");
      expect(text).not.toMatch(ABOUT_SESSIONS);
      expect(text).not.toMatch(/weeks ran|no dates? yet/);
    }
  });
});

describe("the two Season pages as the server resolves them", () => {
  beforeEach(() => {
    live.database = true;
    live.asked = 0;
    live.pause = async () => ON;
    live.season = async () => standing("running", { next: NEXT });
    // The shared answer is kept for five minutes, so each case needs fresh module state.
    vi.resetModules();
  });

  const resolved = async (path: string) => (await import("./_core/crawler-content")).resolveCrawlerContent(path);

  it("running: both pages follow along, from one read", async () => {
    const season2 = words((await resolved("/season2"))!);
    const schedule = words((await resolved("/season-schedule"))!);
    expect(season2).toContain(SEASON2_PAGE_WORDS.followAlong);
    expect(schedule).toContain("<strong>Next session.</strong> Week 7: Legal Structures Part 1");
    // The schedule is described as its page describes itself while a session is ahead. /season2 carries its page's own head.
    expect((await resolved("/season-schedule"))!.description).toBe(SEASON_SCHEDULE_PAGE_WORDS.descriptionWithVote("Season Two"));
    expect((await resolved("/season2"))!.description).toBe(SEASON2_HEAD.description);
    expect(live.asked).toBe(1);
  });

  it("paused: both pages say so and neither invites", async () => {
    live.pause = async () => ({ season2: true, open_access: true });
    live.season = async () => standing("paused");
    const season2 = words((await resolved("/season2"))!);
    const schedule = words((await resolved("/season-schedule"))!);
    for (const text of [season2, schedule]) {
      expect(text).toContain(LIVE_PAUSE_NOTICE.heading);
      expect(text).not.toContain(FOLLOW_ALONG_LABEL);
    }
    expect(schedule).toContain("<h1>Season Two is on pause</h1>");
  });

  it("read failed: both pages are still served, with no word about live sessions", async () => {
    live.pause = async () => { throw new Error("database unavailable"); };
    live.season = async () => { throw new Error("database unavailable"); };
    for (const path of ["/season2", "/season-schedule"]) {
      const c = await resolved(path);
      expect(c, path).not.toBeNull();
      expect(words(c!), path).not.toMatch(ABOUT_SESSIONS);
      // /season-schedule keeps the description the route table holds, and /season2 its page's own, which is the same there.
      expect(c!.description, path).toBe(path === "/season2" ? SEASON2_HEAD.description : undefined);
      expect(words(c!).length, path).toBeGreaterThan(300);
    }
  });

  it("no database: the same as a failed read", async () => {
    live.database = false;
    for (const path of ["/season2", "/season-schedule"]) expect(words((await resolved(path))!), path).not.toMatch(ABOUT_SESSIONS);
    expect(live.asked).toBe(0);
  });

  it("/season2 is no longer a fixed entry of the static table", async () => {
    const { getStaticPageContent } = await import("./_core/crawler-content");
    expect(getStaticPageContent("/season2")).toBeNull();
    expect(getStaticPageContent("/season-schedule")).toBeNull();
  });
});
