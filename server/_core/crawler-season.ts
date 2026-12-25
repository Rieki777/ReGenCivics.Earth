/**
 * /season2 and /season-schedule for a reader without JavaScript.
 *
 * Both pages speak of Season Two's weekly sessions, so both are built when
 * they are asked for, from the shared reading of where the live sessions stand
 * (readLiveSessions in crawler-content.ts). That reading goes through
 * shared/seasonProgress.ts, the rule the two pages use themselves, so the
 * words and the page give one answer:
 *
 *   - running, or about to start: the way to follow along, and the next session;
 *   - paused: what the site says about the pause, in its own words;
 *   - between dates, or finished: what ran, and the recordings;
 *   - no answer: nothing about live sessions at all.
 *
 * Where the words come from. Sentences the pages read from shared modules are
 * read from the same modules here. The rest are the pages' own sentences,
 * copied word for word into the two lists below, and
 * server/crawler-season.test.ts fails when one of them is no longer in its
 * page's file. Nothing is written fresh, and three kinds of sentence are
 * handled on their own:
 *
 *   - The cooperative. The page ties the cohort to it with COOP.statement and
 *     COOP.notAnOffer, and so do these words. Every sentence about it is
 *     COOP's (shared/fund.ts).
 *   - The token swap. The page has a sentence on it, which is no shared
 *     constant and is not this file's to word, so nothing about a swap is
 *     served. The line these words carried until now ("co-invested in each
 *     other") left the page on 2026-09-27.
 *   - Crowdpooling's binding wording is printed whole or not at all
 *     (shared/crowdpoolCopy.ts), and it is not printed here. Its sentence on
 *     where money goes is a constant of its own (MONEY_ROUTE_LINE). The
 *     page's last step ends on it, and so does the step served here.
 *   - What the Season costs. The page answers in one paragraph: its fees,
 *     and what a team brings, a swap among them. That paragraph is not this
 *     file's to word, so the price is answered whole or not at all: neither
 *     the page's heading over it nor its sentences on fees are served.
 *
 * /season2's title and description are the ones its page sets, from one
 * constant (shared/season2Head.ts). /season-schedule has no title of its own
 * here. Each page has an entry in the route table too (server/_core/vite.ts),
 * which stands when these words cannot be built, with a description that is
 * true in every state. /season-schedule's page describes itself differently
 * while a session is ahead, and then these words carry that description, so
 * the page is described the same before and after it loads.
 */
import { COOP } from "../../shared/fund";
import {
  ACCEPTANCE_LINE,
  APPLICATIONS,
  APPLY_ANYTIME_LINE,
  CROWDPOOL_ROUND_LINE,
  FOLLOW_ALONG_HREF,
  FOLLOW_ALONG_LABEL,
  NEXT_SEASON_LINE,
  applicationCopy,
  type IntakeStatus,
} from "../../shared/applicationWindow";
import { MONEY_ROUTE_LINE } from "../../shared/crowdpoolCopy";
import { READINESS_HREF } from "../../shared/crowdpoolReadiness";
import { LIVE_PAUSE_NOTICE } from "../../shared/livePause";
import { SEASON2_FULL_TITLE, SEASON2_HEAD } from "../../shared/season2Head";
import { DATES_BY_EMAIL, ranLine, restLine, takesTimeVotes } from "../../shared/seasonProgress";
import { ACTIVE_SEASON, SEASON_SCHEDULES } from "../../shared/seasonSchedule";
import { sessionWhen } from "../../shared/sessionClock";
import {
  RECORDINGS_LINE,
  escapeHtml,
  pauseNoticeHtml,
  readLiveSessions,
  seasonCalls,
  wrapForInjection,
  type CallsState,
  type CrawlerContent,
  type LiveSessions,
} from "./crawler-content";

/** The Season these two pages are about: its name ("Season Two") and how many weeks it has. */
const SEASON = SEASON_SCHEDULES[ACTIVE_SEASON];

/**
 * Sentences copied word for word from client/src/pages/Season2.tsx. A test
 * reads that file and fails when one of these is no longer in it.
 */
export const SEASON2_PAGE_WORDS = {
  lede:
    "Season Two selects thirteen regenerative land projects across every stage, scale, and approach to regeneration. We build your models together, then launch the whole cohort, with every community project that's ready, into one shared crowdpooling campaign where the world decides what to pool into.",
  arcHeading: "How a season works",
  arc: [
    {
      title: "Selected",
      body: "A season council of players from past seasons picks thirteen projects on the Equinox, built for range across maturity, scale, and approach to regeneration.",
    },
    {
      title: "Built",
      body: "Thirteen teams design their governance, legal, economic, and financial models together, reviewing each other's work against the standard the public will apply at launch.",
    },
    {
      title: "Graduated",
      body: "Projects that finish the thirteen weeks with everything they need go live together at the March equinox, in one shared crowdpooling campaign. At least nine, and we want all thirteen. Community projects that are ready join them.",
    },
    {
      title: "Pooled and funded",
      // The page's step ends on the sentence on where money goes, which is a constant of its own.
      body: `The world decides which projects to pool their money, land, equipment, and labor into. ${MONEY_ROUTE_LINE}`,
    },
  ],
  /** The one sentence served from the page's paragraphs on what the Season costs: it names no price. */
  openSourced: "Every model, template, legal structure, and framework built during the season gets open-sourced.",
  gets: [
    {
      title: "Thirteen weeks of accelerator",
      body: "Governance, legal structure, economics, and financing, designed alongside twelve other projects and the people who have done it before.",
    },
    {
      title: "Every model, open-sourced",
      body: "The templates, legal structures, and frameworks built in the season are published. You keep them, and so does everyone who comes after.",
    },
    {
      title: "The weight gets shared",
      body: "A network that carries some of what usually falls on one or two founders, and acknowledgment systems that make every kind of contribution count.",
    },
    {
      title: "A shared launch",
      body: "One shared crowdpooling launch at the March equinox, so your project raises alongside the whole network.",
    },
  ],
  /** What the page says under "Follow along live" while a session is ahead. */
  followAlong: "Every Season Two session streams live for anyone. Add the season to your calendar and tune in each week.",
  betweenDates: "Season Two's next sessions have no dates yet",
  finished: "Season Two's weekly sessions are done",
  scheduleLink: "See the Season Schedule",
  readinessLink: "What a project needs to crowdpool",
  coopLink: "How the cooperative treasury works",
} as const;

/**
 * The same for client/src/pages/SeasonSchedule.tsx. `pausedTitle` and
 * `finishedTitle` are the page's own templates, filled with the Season's name.
 */
export const SEASON_SCHEDULE_PAGE_WORDS = {
  name: "Season Schedule",
  pausedTitle: (season: string) => `${season} is on pause`,
  finishedTitle: (season: string) => `${season} has finished`,
  /**
   * The page's description while a session is ahead: while the land projects'
   * vote sets the weekly time, and once the time is set by hand. With no
   * session ahead the page sets the description the route table holds.
   */
  descriptionWithVote: (season: string) =>
    `Sign up for ${season} and vote on when it meets each week. Tap every time that works for your project; the time most projects can make becomes the Season's time, and it keeps following the vote.`,
  descriptionWithTime: (season: string) => `Sign up for ${season}, see when it meets each week, and add every session to your calendar.`,
  nextSession: "Next session",
  join: "Join the season",
  readinessLink: "What a project needs to crowdpool",
  allRecordings: "All recordings",
} as const;

/** A link on this site, or to an address a shared module gives. */
function link(href: string, label: string): string {
  return `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
}

/**
 * Where applications stand, in the lines the pages show (ApplicationsNotice,
 * from shared/applicationWindow.ts), for one reading of the Season.
 *
 * Two of those lines speak of the sessions, so they follow the reading. The
 * headline that says "you can follow along live" is used only while a session
 * is ahead; otherwise the plain closed line stands in. And the line on what
 * being accepted means tells a project to watch the sessions, so it is served
 * once the Season's state is known, with the pause said beside it as the page
 * says it.
 */
export function applicationLines(calls: CallsState, intake: IntakeStatus = APPLICATIONS): string[] {
  const copy = applicationCopy(intake);
  if (intake.rolling) {
    if (calls === "unknown") return [copy.headline];
    return [
      copy.headline,
      ACCEPTANCE_LINE,
      ...(calls === "paused" ? [`${LIVE_PAUSE_NOTICE.heading}. ${LIVE_PAUSE_NOTICE.ifAccepted}`] : []),
    ];
  }
  if (intake.reviewing) return [copy.headline];
  if (intake.followAlong) return [calls === "ahead" ? copy.headline : copy.closedLine, CROWDPOOL_ROUND_LINE, NEXT_SEASON_LINE];
  return [copy.headline, APPLY_ANYTIME_LINE];
}

/** The applications paragraph: the headline in bold, then the rest. */
function applicationsHtml(calls: CallsState, intake: IntakeStatus): string {
  const [headline, ...rest] = applicationLines(calls, intake);
  return `<p><strong>${escapeHtml(headline)}</strong>${rest.length ? ` ${rest.map(escapeHtml).join(" ")}` : ""}</p>`;
}

/** The pause, in the site's words: its whole notice when the Open Access calls are paused too. */
function seasonPauseHtml(live: LiveSessions): string {
  return pauseNoticeHtml("season2", !!live.pause?.open_access);
}

/**
 * What /season2 says about its live sessions, as one paragraph, or nothing
 * when the Season's state could not be read.
 */
function season2SessionsHtml(live: LiveSessions): string {
  const w = SEASON2_PAGE_WORDS;
  const phase = live.season?.phase ?? "unknown";
  switch (phase) {
    case "running":
    case "before":
      return `<p>${link(FOLLOW_ALONG_HREF, FOLLOW_ALONG_LABEL)}. ${escapeHtml(w.followAlong)}</p>`;
    case "paused":
      return `<p>${seasonPauseHtml(live)} ${escapeHtml(DATES_BY_EMAIL)}</p>`;
    case "between":
      return `<p>${escapeHtml(w.betweenDates)}. ${escapeHtml(DATES_BY_EMAIL)} ${RECORDINGS_LINE}</p>`;
    case "finished":
      return `<p>${escapeHtml(w.finished)}. ${RECORDINGS_LINE}</p>`;
    default:
      return "";
  }
}

/** /season2, for one reading of where the live sessions stand. */
export function season2Content(live: LiveSessions, intake: IntakeStatus = APPLICATIONS): CrawlerContent {
  const w = SEASON2_PAGE_WORDS;
  const calls = seasonCalls(live);
  // With no session ahead the schedule has no dates to show, and the page's own button applies instead.
  const seeAlso = [
    link("/apply", applicationCopy(intake).buttonLabel),
    calls === "ahead" ? link("/season-schedule", w.scheduleLink) : "",
    link(READINESS_HREF, w.readinessLink),
  ].filter(Boolean);

  const inner = `
      <article>
        <h1>${escapeHtml(SEASON2_HEAD.title)}</h1>
        <p>${escapeHtml(w.lede)}</p>
        ${applicationsHtml(calls, intake)}
        ${season2SessionsHtml(live)}
        <h2>${escapeHtml(w.arcHeading)}</h2>
        <ul>${w.arc.map((step) => `<li><strong>${escapeHtml(step.title)}.</strong> ${escapeHtml(step.body)}</li>`).join("")}</ul>
        <p>${escapeHtml(w.openSourced)}</p>
        <ul>${w.gets.map((item) => `<li><strong>${escapeHtml(item.title)}.</strong> ${escapeHtml(item.body)}</li>`).join("")}</ul>
        <h2>${escapeHtml(COOP.name)}</h2>
        <p>${escapeHtml(COOP.statement)}</p>
        <p>${escapeHtml(COOP.notAnOffer)}</p>
        <p>${link("/fund", w.coopLink)}.</p>
        <ul>${seeAlso.map((item) => `<li>${item}</li>`).join("")}</ul>
      </article>
    `;

  // The head the page sets once it has loaded, in every state.
  return { title: SEASON2_FULL_TITLE, description: SEASON2_HEAD.description, bodyHtml: wrapForInjection(inner) };
}

/** /season-schedule, for one reading of where the live sessions stand. */
export function seasonScheduleContent(live: LiveSessions, intake: IntakeStatus = APPLICATIONS): CrawlerContent {
  const w = SEASON_SCHEDULE_PAGE_WORDS;
  const calls = seasonCalls(live);
  const season = live.season;
  const phase = season?.phase ?? "unknown";
  const total = SEASON.weeks.length;
  const ran = season?.ran ?? [];
  // The weeks that ran, and, while none is ahead, the weeks that have no date yet.
  const ranSoFar = ran.length ? ranLine(ran, total) : "";
  const standing = [ranSoFar, ran.length && phase !== "finished" ? restLine(ran, total) : ""].filter(Boolean).join(" ");

  const heading =
    phase === "paused" ? w.pausedTitle(SEASON.name) : phase === "finished" ? w.finishedTitle(SEASON.name) : `${w.name}: ${SEASON.name}`;

  let sessions = "";
  if (calls === "ahead") {
    const next = season?.next;
    const nextLine = next
      ? `<p><strong>${escapeHtml(w.nextSession)}.</strong> ${escapeHtml(next.title || `Week ${next.week}`)}, ${escapeHtml(sessionWhen(next.start))}.</p>`
      : "";
    sessions = `${nextLine}
        <p>${link(FOLLOW_ALONG_HREF, FOLLOW_ALONG_LABEL)}.</p>`;
  } else if (phase === "paused") {
    sessions = `${standing ? `<p>${escapeHtml(standing)}</p>` : ""}
        <p>${escapeHtml(DATES_BY_EMAIL)}</p>
        <p>${seasonPauseHtml(live)}</p>`;
  } else if (phase === "between") {
    sessions = `${standing ? `<p>${escapeHtml(standing)}</p>` : ""}
        <p>${escapeHtml(DATES_BY_EMAIL)}</p>
        <p>${RECORDINGS_LINE}</p>`;
  } else if (phase === "finished") {
    sessions = `${standing ? `<p>${escapeHtml(standing)}</p>` : ""}
        <p>${RECORDINGS_LINE}</p>`;
  }

  const links = [
    link("/apply", applicationCopy(intake).buttonLabel),
    link(READINESS_HREF, w.readinessLink),
    // The recordings are named only once the Season's state is known.
    calls === "unknown" ? "" : link(LIVE_PAUSE_NOTICE.recordingsHref, w.allRecordings),
    link("/season2", SEASON2_PAGE_WORDS.arcHeading),
  ].filter(Boolean);

  const inner = `
      <article>
        <h1>${escapeHtml(heading)}</h1>
        ${sessions}
        <h2>${escapeHtml(w.join)}</h2>
        ${applicationsHtml(calls, intake)}
        <ul>${links.map((item) => `<li>${item}</li>`).join("")}</ul>
      </article>
    `;

  // While a session is ahead the page describes itself by how to sign up, and
  // by the vote on the weekly time while that vote is open (takesTimeVotes,
  // the rule the page uses). In every other state, and with no answer, the
  // route table's description stands.
  const description =
    calls === "ahead"
      ? takesTimeVotes(phase, season?.setByHand ?? false)
        ? w.descriptionWithVote(SEASON.name)
        : w.descriptionWithTime(SEASON.name)
      : null;

  return { ...(description ? { description } : {}), bodyHtml: wrapForInjection(inner) };
}

/** /season2 as it stands now. One wait on the database when the shared answer is not in hand, and none when it is. */
export async function getSeason2Content(): Promise<CrawlerContent | null> {
  return season2Content(await readLiveSessions());
}

/** /season-schedule as it stands now, at the same cost. */
export async function getSeasonScheduleContent(): Promise<CrawlerContent | null> {
  return seasonScheduleContent(await readLiveSessions());
}
