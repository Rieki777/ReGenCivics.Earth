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
import { weekList } from "./seasonProgress";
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

export type ReturnLetterSession = { title: string; week: number | null; start: Date };

export type ReturnLetterPerson = {
  /** Null leaves the greeting out. */
  name: string | null;
  footer: ListFooter;
};

export type ReturnLetter = { subject: string; html: (person: ReturnLetterPerson) => string };

const P = `class="rc-text" style="color:${EMAIL_BODY_TEXT};font-size:16px;line-height:1.6;margin:0 0 16px 0;"`;
/** 48px high, so a thumb finds it. */
const button = (href: string, label: string) =>
  `<a class="rc-button" href="${esc(href)}" style="display:inline-block;background-color:${EMAIL_BANNER_BG};color:${EMAIL_HEADER_TEXT};padding:14px 28px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:16px;line-height:20px;">${esc(label)}</a>`;
const link = (href: string, label: string) =>
  `<a href="${esc(href)}" style="color:${EMAIL_BODY_TEXT};font-weight:700;text-decoration:underline;">${esc(label)}</a>`;

function letter(opts: {
  subject: string;
  eyebrow: string;
  heading: string;
  /** Paragraphs of finished HTML, before and after the dates. */
  before: string[];
  sessions: readonly ReturnLetterSession[];
  feed: CalendarFeed;
  after: string[];
}): ReturnLetter {
  const dates = opts.sessions
    .map((s) => `<li style="margin:0 0 12px 0;line-height:1.5;"><strong>${esc(sessionWhen(s.start))}</strong><br/>${esc(s.title)}</li>`)
    .join("");
  const html = (person: ReturnLetterPerson) => emailDocumentHtml(`
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
      ${emailBannerHtml(opts.eyebrow)}
      <div class="rc-card" style="padding:28px 24px;background-color:${EMAIL_CARD_BG};border:1px solid #e0e0e0;border-top:none;">
        <h2 class="rc-heading" style="color:${EMAIL_BODY_TEXT};margin:0 0 18px 0;font-size:22px;line-height:1.3;">${esc(opts.heading)}</h2>
        ${person.name?.trim() ? `<p ${P}>Hi ${esc(person.name.trim())},</p>` : ""}
        ${opts.before.map((line) => `<p ${P}>${line}</p>`).join("")}
        <ul class="rc-text" style="color:${EMAIL_BODY_TEXT};font-size:16px;padding:0;margin:0 0 20px 0;list-style:none;">${dates}</ul>
        <p style="margin:0 0 12px 0;">${button(opts.feed.googleUrl, "Add to Google Calendar")}</p>
        <p ${P}>Apple, Outlook or another calendar: ${link(opts.feed.httpsUrl, "subscribe with this link")}. Your calendar shows each session in your own time, and keeps up if a date changes.</p>
        ${opts.after.map((line) => `<p ${P}>${line}</p>`).join("")}
      </div>
      <div class="rc-card" style="background-color:${EMAIL_SUMMARY_BG};padding:20px 24px;text-align:center;border-radius:0 0 8px 8px;border:1px solid #e0e0e0;border-top:none;">
        ${listLegalFooterHtml(person.footer)}
      </div>
    </div>`, opts.subject);
  return { subject: opts.subject, html };
}

/** The Season's letter: every session still to come. */
export function seasonReturnLetter(opts: {
  /** "Season Two" */
  seasonName: string;
  /** "Wednesdays at 10am Pacific" */
  slotLabel: string;
  sessions: readonly ReturnLetterSession[];
  /** Whether the projects vote on the weekly time. Never while an admin has set it by hand. */
  voteOpen: boolean;
}): ReturnLetter {
  const weeks = weekList(opts.sessions.flatMap((s) => (s.week == null ? [] : [s.week])));
  const one = opts.sessions.length === 1;
  return letter({
    subject: `${opts.seasonName} is back: ${opts.slotLabel}`,
    eyebrow: `${opts.seasonName} live sessions`,
    heading: "The next dates are set",
    before: [
      `We said we would write when the next dates were set, and now they are. ${esc(opts.seasonName)}'s live sessions are back. ${esc(weeks || "The next sessions")} ${one ? "meets" : "meet"} on these dates, all in Pacific time:`,
    ],
    sessions: opts.sessions,
    feed: CALENDAR_FEEDS.season2,
    after: [
      `Projects in the Season get a reminder with the link before each session. Anyone can watch live: ${link(`${SITE_ORIGIN}/schedule`, "see the schedule")}.`,
      ...(opts.voteOpen
        ? [`The projects choose the weekly time together, so it can still move. If your project can't make this one, ${link(`${SITE_ORIGIN}/season-schedule`, "change your picks")}.`]
        : []),
    ],
  });
}

/** The Circle's letter, which its pause notice promised "first with the new time". */
export function circleReturnLetter(opts: {
  /** "Wednesdays, 10am Pacific", as the Circle's own pages say it. */
  slotLabel: string;
  sessions: readonly ReturnLetterSession[];
}): ReturnLetter {
  return letter({
    subject: `The ${INTEROP_CIRCLE_TITLE} is back: ${opts.slotLabel}`,
    eyebrow: INTEROP_CIRCLE_TITLE,
    heading: "The Circle is back",
    before: [
      `We said we would write to you first with the new time. The Circle meets ${esc(opts.slotLabel)}, every week. The next sessions, all in Pacific time:`,
    ],
    sessions: opts.sessions,
    feed: CALENDAR_FEEDS.interopCircle,
    after: [
      `You are still signed up, so there is nothing to do. A reminder comes the day before and an hour before.`,
      `The group votes on the time. If this one doesn't work for you, ${link(`${SITE_ORIGIN}/interop-sessions`, "change your vote")}.`,
    ],
  });
}
