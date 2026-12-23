/**
 * The calendars people can subscribe to, for the site's buttons and for our
 * letters (shared/returnLetter.ts). A subscription follows a session that
 * moves; a one-off add does not.
 */
import { SITE_ORIGIN } from "./siteContext";

export type CalendarFeed = {
  /** Path on our own origin. */
  path: string;
  /** What Google, and any "add by URL" box, wants. */
  httpsUrl: string;
  /** What Apple Calendar and Outlook want. */
  webcalUrl: string;
  /** One click into Google's "add calendar by URL" flow. */
  googleUrl: string;
};

export function calendarFeed(path: string): CalendarFeed {
  const httpsUrl = `${SITE_ORIGIN}${path}`;
  const webcalUrl = `webcal://regencivics.earth${path}`;
  return {
    path,
    httpsUrl,
    webcalUrl,
    // `render?cid=` with a URL-encoded webcal:// value. This exact form is the
    // one Rye confirmed by hand on 2026-09-07 when a reader could not subscribe:
    // it added "ReGen Civics All Events" under Other calendars. The codebase
    // already had a CALENDAR_SUBSCRIBE_GOOGLE constant using `/calendar/u/0/r?`
    // with an https value, wired into no component and never verified. Not the
    // form to guess with when fixing a reported bug.
    //
    // No `/u/0/` either way: that segment pins the flow to whichever Google
    // account happens to be first, which is the wrong one for anybody signed
    // into more than one.
    googleUrl: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl)}`,
  };
}

/** The things a reader can subscribe to. */
export const CALENDAR_FEEDS = {
  all: calendarFeed("/calendar/all.ics"),
  openAccess: calendarFeed("/calendar/open-access.ics"),
  season2: calendarFeed("/calendar/season2.ics"),
  /** Follows the Circle's time vote, so it moves when the group moves. */
  interopCircle: calendarFeed("/calendar/interop-circle.ics"),
} as const;
