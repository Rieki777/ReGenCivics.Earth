/**
 * "The next dates are set": the one letter people were promised while the live
 * sessions were on pause (LIVE_PAUSE_NOTICE.whenBack, DATES_BY_EMAIL, and the
 * Circle's own pause notice). Who gets it and when it goes is
 * server/lib/returnLetter.ts. Pure, so the Admin preview, the design audit and
 * the letter people open are the same words.
 */
import { CALENDAR_FEEDS, type CalendarFeed } from "./calendarFeeds";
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
import { INTEROP_CIRCLE_TITLE } from "./interopCircle";
import { listLegalFooterHtml, type ListFooter } from "./letterHtml";
import { sessionDay, weekList } from "./seasonProgress";
import type { LetterFacts } from "./seasonReturn";
import { sessionWhen } from "./sessionClock";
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
 */
export function utcNote(starts: readonly Date[]): string {
  const clock = (d: Date) => `${d.toISOString().slice(11, 16)} UTC`;
  const runs = starts.filter((d, i) => i === 0 || clock(d) !== clock(starts[i - 1]));
  if (runs.length === 2) return `${clock(runs[0])}, and ${clock(runs[1])} from ${sessionDay(runs[1])}`;
  return runs.length === 1 ? clock(runs[0]) : `the first at ${clock(runs[0])}`;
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
  feed: CalendarFeed;
  /** The page that shows the dates in the reader's own time and has the calendar buttons. */
  page: { url: string; name: string };
  after: string[];
}): ReturnLetter {
  const starts = opts.facts.sessions.map((s) => new Date(s.start));
  const dates = opts.facts.sessions
    .map((s, i) => `<li style="margin:0 0 12px 0;line-height:1.5;"><strong>${esc(sessionWhen(starts[i]))}</strong><br/>${esc(s.title)}</li>`)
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
        <p ${P}>${link(opts.page.url, "See these in your own time")}.</p>
        <p style="margin:0 0 12px 0;">${button(opts.feed.googleUrl, "Add to Google Calendar")}</p>
        <p ${P}>Apple or Outlook: use the button on ${link(opts.page.url, opts.page.name)}. Your calendar then keeps up if a date changes.</p>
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
    feed: CALENDAR_FEEDS.season2,
    // The page's own list of the weeks ahead, in the reader's zone, with both calendar buttons.
    page: { url: `${SITE_ORIGIN}/season-schedule#weeks`, name: "the Season Schedule" },
    after: [
      `Projects in the Season, and anyone who asked for one, get a reminder with the link before each session. Anyone can watch live: ${link(`${SITE_ORIGIN}/schedule`, "see the schedule")}.`,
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
    feed: CALENDAR_FEEDS.interopCircle,
    page: { url: `${SITE_ORIGIN}/interop-sessions`, name: "the Circle's page" },
    after: [
      "You are still signed up, so there is nothing to do. A reminder comes the day before and an hour before.",
      ...(facts.voteOpen
        ? [`The group votes on the time. If this one doesn't work for you, ${link(`${SITE_ORIGIN}/interop-sessions`, "change your vote")}.`]
        : []),
    ],
  });
}
