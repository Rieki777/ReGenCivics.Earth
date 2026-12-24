/**
 * "The next dates are set": the one letter people were promised while the live
 * sessions were on pause (LIVE_PAUSE_NOTICE.whenBack, DATES_BY_EMAIL, and the
 * Circle's own pause notice). Who gets it and when it goes is
 * server/lib/returnLetter.ts. Pure, so the Admin preview, the design audit and
 * the letter people open are the same words.
 */
import {
  EMAIL_BODY_TEXT,
  EMAIL_CARD_BG,
  EMAIL_SUMMARY_BG,
  emailBannerHtml,
  emailDocumentHtml,
  EMAIL_BANNER_BG,
  EMAIL_HEADER_TEXT,
} from "./emailChrome";
import { textForEmail as esc } from "./htmlText";
import { INTEROP_CIRCLE_TITLE, pacificYmd } from "./interopCircle";
import { listLegalFooterHtml, type ListFooter } from "./letterHtml";
import { sessionDay, weekList } from "./seasonProgress";
import type { LetterFacts } from "./seasonReturn";
import { SESSION_TIME_ZONE, sessionWhen } from "./sessionClock";
import { SITE_ORIGIN } from "./siteContext";

/** The two series that promised a letter. */
export const RETURN_SERIES = ["season2", "interop_circle"] as const;
export type ReturnSeries = (typeof RETURN_SERIES)[number];

/** Why someone gets the letter. The Admin card counts people by it, and the letter's last line says it. */
export const RETURN_REASONS = {
  project: { admin: "Accepted projects in the Season", letter: "Your project is in the Season." },
  reminder: { admin: "Asked to be reminded of one of these sessions", letter: "You asked to be reminded of one of these sessions." },
  asked: { admin: "Asked for the dates on the schedule page", letter: "You asked us to tell you when the next dates are set." },
  /** Joined the newsletter with no page noted, since the schedule page began to ask. Only on an admin's tick. */
  maybe: { admin: "May have asked for the dates", letter: "You joined our newsletter." },
  always: { admin: "Get every session reminder", letter: "You are on the list for every session reminder." },
  /** Has a date that has changed since, and is on the list for nothing else: their one session was cancelled, say. */
  reader: { admin: "Had the letter before a date changed", letter: "You had our letter about these sessions." },
  circle: { admin: "Signed up for the Circle", letter: `You are signed up for the ${INTEROP_CIRCLE_TITLE}.` },
} as const;
export type ReturnReason = keyof typeof RETURN_REASONS;

export type ReturnLetterPerson = {
  /** Null leaves the greeting out. */
  name: string | null;
  footer: ListFooter;
  /** When they had a letter about earlier dates, which these replace. */
  replaces: Date | null;
};

export type ReturnLetter = {
  subject: (replaces: Date | null) => string;
  html: (person: ReturnLetterPerson) => string;
};

const P = `class="rc-text" style="color:${EMAIL_BODY_TEXT};font-size:16px;line-height:1.6;margin:0 0 16px 0;"`;
/** 48px high, so a thumb finds it. */
const button = (href: string, label: string) =>
  `<a class="rc-button" href="${esc(href)}" style="display:inline-block;background-color:${EMAIL_BANNER_BG};color:${EMAIL_HEADER_TEXT};padding:14px 28px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:16px;line-height:20px;">${esc(label)}</a>`;
const link = (href: string, label: string) =>
  `<a href="${esc(href)}" style="color:${EMAIL_BODY_TEXT};font-weight:700;text-decoration:underline;">${esc(label)}</a>`;

/**
 * "18:00 UTC, and 17:00 UTC from March 17". Pacific time alone sent a steward
 * in Bali to the wrong day; the Pacific clock moves in March and November, and
 * UTC does not. With sessions at several hours, the first one stands for them.
 *
 * From 4pm Pacific on, the hour in UTC belongs to the next day, and the letter
 * says so: "Wednesday 4:00 PM PST (00:00 UTC)" brought anyone who counts from
 * UTC a day early.
 */
export function utcNote(starts: readonly Date[]): string {
  const nextDay = (d: Date) => d.toISOString().slice(0, 10) !== pacificYmd(d);
  const late = starts.some(nextDay);
  const clock = (d: Date) => `${d.toISOString().slice(11, 16)} UTC${nextDay(d) ? " the next day" : late ? " the same day" : ""}`;
  const runs = starts.filter((d, i) => i === 0 || clock(d) !== clock(starts[i - 1]));
  if (runs.length === 2) return `${clock(runs[0])}, and ${clock(runs[1])} from ${sessionDay(runs[1])}`;
  return runs.length === 1 ? clock(runs[0]) : `the first at ${clock(runs[0])}`;
}

/** How far a place's clock is ahead of the Pacific one, in minutes. */
function aheadOfPacific(d: Date, timeZone: string): number {
  const clock = (zone: string) => Date.parse(`${d.toLocaleString("sv-SE", { timeZone: zone }).replace(" ", "T")}Z`);
  return (clock(timeZone) - clock(SESSION_TIME_ZONE)) / 60_000;
}

/**
 * The sessions that start an hour off in Europe, whose clocks change two weeks
 * after the Pacific ones in March and a week before them in the fall. Empty
 * when none do, or when all of them do: then there is no usual time to differ
 * from. clockBlip() (seasonSchedule.ts) finds only a week with a usual one
 * after it, and the last session can be the odd one.
 */
export function europeNote(starts: readonly Date[]): string {
  const gaps = starts.map((d) => aheadOfPacific(d, "Europe/Rome"));
  const usual = Math.max(...gaps);
  const odd = starts.filter((_, i) => gaps[i] !== usual).map(sessionDay);
  if (!odd.length) return "";
  const days = odd.length === 1 ? odd[0] : `${odd.slice(0, -1).join(", ")} and ${odd[odd.length - 1]}`;
  return `Clocks in Europe change on other days than ours, so there the ${odd.length === 1 ? "session" : "sessions"} of ${days} ${odd.length === 1 ? "starts" : "start"} an hour earlier than the rest.`;
}

function letter(opts: {
  /** "Season Two", "the Interoperability Circle". */
  what: string;
  facts: LetterFacts;
  /** The subject, the heading and the first words for someone who has had no letter yet. */
  fresh: { subject: string; heading: string; opening: string };
  eyebrow: string;
  /** What meets on the dates: "Weeks 7 to 13 meet". */
  who: string;
  /** Where the one button leads: the dates in the reader's own time, with the calendar buttons beside them. */
  page: string;
  after: string[];
}): ReturnLetter {
  const starts = opts.facts.sessions.map((s) => new Date(s.start));
  const europe = europeNote(starts);
  const dates = opts.facts.sessions
    .map((s, i) => `<li style="margin:0 0 12px 0;line-height:1.5;"><strong>${esc(sessionWhen(starts[i]))}</strong>${s.week == null ? "" : `<br/>${esc(s.title)}`}</li>`)
    .join("");
  const subject = (replaces: Date | null) => (replaces ? `New dates for ${opts.what}: ${opts.facts.slotLabel}` : opts.fresh.subject);
  const html = (person: ReturnLetterPerson) => emailDocumentHtml(`
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
      ${emailBannerHtml(opts.eyebrow)}
      <div class="rc-card" style="padding:28px 24px;background-color:${EMAIL_CARD_BG};border:1px solid #e0e0e0;border-top:none;">
        <h2 class="rc-heading" style="color:${EMAIL_BODY_TEXT};margin:0 0 18px 0;font-size:22px;line-height:1.3;">${esc(person.replaces ? `New dates for ${opts.what}` : opts.fresh.heading)}</h2>
        ${person.name?.trim() ? `<p ${P}>Hi ${esc(person.name.trim())},</p>` : ""}
        <p ${P}>${person.replaces ? `These dates replace the ones in our letter of ${esc(sessionDay(person.replaces))}.` : esc(opts.fresh.opening)}</p>
        <p ${P}>${esc(opts.who)} on ${starts.length === 1 ? "this date" : "these dates"}, in Pacific time (${esc(utcNote(starts))}):</p>
        <ul class="rc-text" style="color:${EMAIL_BODY_TEXT};font-size:16px;padding:0;margin:0 0 20px 0;list-style:none;">${dates}</ul>
        ${europe ? `<p ${P}>${esc(europe)}</p>` : ""}
        <p style="margin:0 0 12px 0;">${button(opts.page, "See these in your time zone")}</p>
        <p ${P}>You can add them to your calendar there, and it keeps up if a date changes.</p>
        ${opts.after.map((line) => `<p ${P}>${line}</p>`).join("")}
        <p ${P}>The ReGen Civics Team</p>
        <p ${P}>Questions? Use our ${link(`${SITE_ORIGIN}/connect?path=something_else`, "Connect form")}. We don't read replies to this address.</p>
      </div>
      <div class="rc-card" style="background-color:${EMAIL_SUMMARY_BG};padding:20px 24px;text-align:center;border-radius:0 0 8px 8px;border:1px solid #e0e0e0;border-top:none;">
        ${listLegalFooterHtml(person.footer)}
      </div>
    </div>`, subject(person.replaces));
  return { subject, html };
}

/** The Season's letter: every session still to come. */
export function seasonReturnLetter(seasonName: string, facts: LetterFacts): ReturnLetter {
  const weeks = weekList(facts.sessions.flatMap((s) => (s.week == null ? [] : [s.week])));
  return letter({
    what: seasonName,
    facts,
    fresh: {
      subject: `${seasonName} is back: ${facts.slotLabel}`,
      heading: "The next dates are set",
      opening: `Thank you for waiting. We said we would write when the next dates were set, and now they are: ${seasonName}'s live sessions are back.`,
    },
    eyebrow: `${seasonName} live sessions`,
    who: `${weeks || "The next sessions"} ${facts.sessions.length === 1 ? "meets" : "meet"}`,
    page: `${SITE_ORIGIN}/season-schedule#weeks`,
    after: [
      `Projects in the Season get a reminder with the link before each session. So does anyone who asked for one, for the session they chose. Anyone can watch live: ${link(`${SITE_ORIGIN}/schedule`, "see the schedule")}.`,
      ...(facts.voteOpen
        ? [`The projects choose the weekly time together, so it can still move, and we will write to you if it does. If your project can't make this one, ${link(`${SITE_ORIGIN}/season-schedule`, "change your picks")}.`]
        : []),
    ],
  });
}

/** The Circle's letter, which its pause notice promised "first with the new time". */
export function circleReturnLetter(facts: LetterFacts): ReturnLetter {
  return letter({
    what: `the ${INTEROP_CIRCLE_TITLE}`,
    facts,
    fresh: {
      subject: `The ${INTEROP_CIRCLE_TITLE} is back: ${facts.slotLabel}`,
      heading: "The Circle is back",
      opening: "Thank you for waiting. We said we would write to you first with the new time, and here it is.",
    },
    eyebrow: INTEROP_CIRCLE_TITLE,
    who: `The Circle meets ${facts.slotLabel}, every week. The next ${facts.sessions.length === 1 ? "session is" : "sessions are"}`,
    page: `${SITE_ORIGIN}/interop-sessions#sessions`,
    after: [
      "You are still signed up, so there is nothing to do. A reminder comes the day before and an hour before.",
      ...(facts.voteOpen
        ? [`The group votes on the time. If this one doesn't work for you, ${link(`${SITE_ORIGIN}/interop-sessions`, "change your vote")}.`]
        : []),
    ],
  });
}
