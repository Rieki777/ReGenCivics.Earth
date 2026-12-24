/**
 * server/routes/calendarFeed.ts
 *
 * The subscribe endpoints behind every "add to calendar" button on the site.
 *
 *   GET /calendar/all.ics           every session
 *   GET /calendar/open-access.ics   the monthly open sessions + Selection Day
 *   GET /calendar/season2.ics       the thirteen Season 2 weeks
 *   GET /calendar/event/:id.ics     one session
 *   GET /regen-civics-all-events.ics  legacy alias, see below
 *   GET /join                       on-site join page
 *   GET /join?e=<eventId>           that event's stored room, or the join page
 *                                   (either one says so while the calls are paused)
 *
 * Raw Express rather than tRPC: calendar clients issue a plain unauthenticated
 * GET and expect `text/calendar`. tRPC's JSON envelope would be meaningless.
 *
 * These MUST be registered before serveStatic(). express.static serves
 * client/public with `maxAge: 1y, immutable`, and until 2026-09-07 that is
 * exactly what happened to the old static feed: every CDN and client cached it
 * for a year with instructions never to revalidate, so a schedule change could
 * not reach a subscriber even after a redeploy.
 */

import type { Express, Request, Response } from "express";
import crypto from "node:crypto";
import { logger } from "../_core/logger";
import {
  loadFeedRows,
  renderFeed,
  renderSingleEvent,
  type FeedKind,
  type FeedRow,
} from "../lib/calendarFeed";
import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { events } from "../../drizzle/schema";
import {
  joinLandingHtml,
  joinPauseFor,
  parseJoinEventId,
  resolveJoinRedirectTarget,
  type JoinPauseStatus,
} from "../lib/joinRedirect";
import { livePauseStatus } from "../lib/livePause";
import { isCirclePaused } from "../lib/interopCircle";
import { activeSeasonVoteOpen } from "../lib/seasonSchedule";

const log = logger("calendar-feed");

/**
 * Fifteen minutes.
 *
 * Long enough that a crawler or a hot-reload loop is cheap, short enough that
 * an edit in Admin > Events is visible to the next poll. Google re-reads a
 * subscribed ICS on its own schedule (hours, not minutes) and ignores our
 * headers; this bounds how stale an intermediary is allowed to be, which is the
 * part we control. `immutable` is deliberately absent.
 */
const FEED_CACHE_CONTROL = "public, max-age=900, s-maxage=900, must-revalidate";

function sendCalendar(res: Response, body: string, filename: string): void {
  const etag = `W/"${crypto.createHash("sha1").update(body).digest("hex").slice(0, 24)}"`;
  res.setHeader("Content-Type", "text/calendar; charset=utf-8");
  res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
  res.setHeader("Cache-Control", FEED_CACHE_CONTROL);
  res.setHeader("ETag", etag);
  // The feed is public but it is not a page. Keep it out of the index.
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.status(200).send(body);
}

/** What is paused right now. Unreadable counts as running: a database hiccup must not shut a live call. */
async function joinPauses(): Promise<JoinPauseStatus> {
  try {
    const [live, circle] = await Promise.all([livePauseStatus(), isCirclePaused()]);
    return { ...live, circle };
  } catch (err) {
    log.error("join pause lookup failed", { err });
    return { season2: false, open_access: false, circle: false };
  }
}

async function serveFeed(kind: FeedKind, filename: string, res: Response): Promise<void> {
  const rows = await loadFeedRows();
  sendCalendar(res, renderFeed(rows, kind), filename);
}

/** Accepts `/calendar/event/12` and `/calendar/event/12.ics`. */
function parseEventId(raw: string): number | null {
  const id = Number(raw.replace(/\.ics$/i, ""));
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function registerCalendarFeedRoutes(app: Express): void {
  const feeds: Array<{ path: string; kind: FeedKind; filename: string }> = [
    { path: "/calendar/all.ics", kind: "all", filename: "regen-civics-all-sessions.ics" },
    {
      path: "/calendar/open-access.ics",
      kind: "open-access",
      filename: "regen-civics-open-sessions.ics",
    },
    { path: "/calendar/season2.ics", kind: "season2", filename: "regen-civics-season-2.ics" },
    {
      path: "/calendar/interop-circle.ics",
      kind: "interop-circle",
      filename: "regen-civics-interoperability-circle.ics",
    },
    // The URL every existing subscriber is already polling. It has to keep
    // answering for as long as anyone holds it, which is forever.
    {
      path: "/regen-civics-all-events.ics",
      kind: "all",
      filename: "regen-civics-all-sessions.ics",
    },
  ];

  for (const feed of feeds) {
    app.get(feed.path, async (_req: Request, res: Response) => {
      try {
        await serveFeed(feed.kind, feed.filename, res);
      } catch (err) {
        log.error(`calendar feed failed: ${feed.path}`, err);
        res.status(503).type("text/plain").send("Calendar temporarily unavailable.");
      }
    });
  }

  app.get("/calendar/event/:id", async (req: Request, res: Response) => {
    const id = parseEventId(String(req.params.id ?? ""));
    if (id == null) {
      res.status(404).type("text/plain").send("Not found.");
      return;
    }
    try {
      const rows = await loadFeedRows();
      const row: FeedRow | undefined = rows.find((r) => r.id === id);
      if (!row) {
        res.status(404).type("text/plain").send("Not found.");
        return;
      }
      sendCalendar(res, renderSingleEvent(row), `regen-civics-event-${id}.ics`);
    } catch (err) {
      log.error("single event feed failed", err);
      res.status(503).type("text/plain").send("Calendar temporarily unavailable.");
    }
  });

  /**
   * The join link in every calendar invite and every reminder email.
   * Invites live on people's phones for months, so they point here.
   *
   * Optional `?e=<eventId>`: look up that event and redirect to a stored
   * http(s) room on another host. The old studio host is skipped. Missing
   * id, missing row, or no safe room → the on-site join page.
   *
   * A paused series answers with the pause page before any room is looked at.
   */
  app.get("/join", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "public, max-age=300");

    const paused = await joinPauses();
    const eventId = parseJoinEventId(req.query.e);
    let pause = joinPauseFor(null, paused);
    let target: string | null = null;
    if (eventId != null) {
      try {
        const database = await getDb();
        if (database) {
          const [row] = await database
            .select({
              title: events.title,
              type: events.type,
              season: events.season,
              riversideRoomUrl: events.riversideRoomUrl,
              zoomUrl: events.zoomUrl,
            })
            .from(events)
            .where(eq(events.id, eventId))
            .limit(1);
          pause = joinPauseFor(row ?? null, paused);
          target = pause ? null : resolveJoinRedirectTarget(row ?? null);
        }
      } catch (err) {
        log.error("join redirect event lookup failed", { eventId, err });
        target = null;
      }
    }

    if (target) {
      res.redirect(302, target);
      return;
    }

    res.status(200).type("html").send(joinLandingHtml(pause, { callTimeVote: await activeSeasonVoteOpen() }));
  });
}
