/**
 * Events + Event Signups tRPC Router
 * Powers the Schedule page (public) and Admin > Events (admin CRUD).
 * Also handles per-event reminder email signups.
 */

import { adminProcedure, protectedProcedure, publicProcedure, rateLimited, router } from "../_core/trpc";

/**
 * An unsubscribe link carrying a signed token rather than the address.
 *
 * The old shape put the recipient's email in a query string, so it reached
 * browser history, referrers and any log along the way, and let anyone who
 * knew an address cancel that person's reminders. The token proves the caller
 * received the mail and says nothing else.
 */
async function unsubscribeUrlFor(eventId: number, email: string): Promise<string> {
  const token = await buildPrefsToken(email);
  return `${APP_BASE_URL}/schedule?unsubscribe=${eventId}&token=${encodeURIComponent(token)}`;
}
import { z } from "zod";
import { getDb } from "../db";
import { sweepEventStatuses } from "../lib/eventStatusSweep";
import { events, eventSignups, eventAttendance, eventAutoReminders, eventAutoReminderSends, regenTokenLedger, agendaSuggestions, type Event } from "../../drizzle/schema";
import { recordings, applications, users } from "../../drizzle/schema";
import { isMissingSchema } from "../lib/schemaTolerance";
import { resolveAutoReminderRecipients, sendToAlwaysIncluded } from "../jobs/eventReminders";
import { sendSignupReminderBlast } from "../lib/signupReminderBlast";
import { formatEventWhen, reminderJoinLabel, reminderJoinUrl } from "../lib/eventReminderEmail";
import {
  cancellingOpensASeat,
  duplicateSignupNext,
  receivesSessionFollowup,
  signupKindForCapacity,
} from "../lib/eventSignupSeats";
import { checkinUrlForToken, signCheckinToken, verifyCheckinToken } from "../lib/checkinToken";
import { ALWAYS_INCLUDE_REMINDER_RECIPIENTS } from "../lib/reminderAlwaysInclude";
import {
  ALLOWED_AUTO_REMINDER_OFFSETS,
  AUTO_REMINDER_AUDIENCE_MODES,
  CUSTOM_APPLICATION_STATUSES,
  NEWSLETTER_AUDIENCE_SOURCES,
  audienceModeLabel,
  canEnableAutoReminders,
  isDuplicateKeyError,
  defaultAudienceMode,
  parseAudienceConfig,
  parseOffsetMinutes,
} from "@shared/eventAutoReminders";
import { pickPublic } from "../lib/public-projection";
import { and, asc, desc, eq, ne, gte, lte, lt, isNull, sql, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { getGameVariableOr } from "../game";
import { sendEmail, APP_BASE_URL } from "../_core/email";
import { sendSeasonRollupEmails } from "../lib/seasonRollup";
import { localTimeCtaHtml } from "@shared/localTimeCta";
import { notifyNewEvent } from "../_core/notify";
import { getOrCreateCoreUserId } from "../lib/core-user";
import { audienceForTopic, buildPrefsToken, verifyPrefsToken } from "../lib/emailPrefs";
import { pushEventToGoogleCalendar } from "../_core/googlecal";
import * as db from "../db";
import crypto from "crypto";
import { syncCatalogEvents } from "../lib/syncCatalogEvents";
import { isSeriesPaused, livePauseStatus, setSeriesPaused, upcomingSeriesSessions } from "../lib/livePause";
import { LIVE_SERIES } from "@shared/livePause";
import { leaveCircle, syncInteropCircle } from "../lib/interopCircle";
import { syncSeasonSchedules } from "../lib/seasonSchedule";
import { INTEROP_CIRCLE_SEASON } from "@shared/interopCircle";
import { SEASON2_CURRICULUM, episodeTitle } from "@shared/season2Curriculum";
import {
  SEASON2_EPISODE_DATES,
  SESSION_TIME_ZONE,
  sessionEndUtc,
  sessionStartUtc,
  zoneName,
} from "@shared/sessionClock";

// ─────────────────────────────────────────────────────────────
// Seed data, used to pre-populate the DB if it's empty
// These are the 15 events that were previously hardcoded in Schedule.tsx
// ─────────────────────────────────────────────────────────────
const SEED_EVENTS = [
  {
    title: "Season 2 Community Session",
    description: "Join us for an open introduction to Season 2! Learn about the program, meet the community, discover if this season is right for your land project, and help us select the best day/time for the 13-week episodes.",
    type: "open" as const,
    startTime: new Date("2026-03-29T18:00:00Z"),
    endTime: new Date("2026-03-29T20:00:00Z"),
    timezone: "EST",
    season: "Open",
    episodeNumber: null,
    status: "upcoming" as const,
  },
  {
    title: "ReGen Civics Alliance Launch Party",
    description: "Speaking during the main portion of this event is invite only. Apply to be an alliance member if you'd like to be considered for an invitation. However, anyone can attend the call and see the magic.",
    type: "open" as const,
    startTime: new Date("2026-04-22T15:00:00Z"),
    endTime: new Date("2026-04-22T18:00:00Z"),
    timezone: "EDT",
    season: "Open",
    episodeNumber: null,
    status: "upcoming" as const,
  },
  // The thirteen Season 2 weeks come from shared/season2Curriculum.ts, which is
  // the one definition of the curriculum. This list used to carry its own copy
  // of the titles and descriptions, and by 2026-09-07 it had drifted so far
  // from /seasons and the calendar feed that weeks 3 to 13 said three different
  // things depending on which surface you looked at.
  ...SEASON2_CURRICULUM.map((episode, i) => {
    const ymd = SEASON2_EPISODE_DATES[i]!;
    const startTime = sessionStartUtc(ymd);
    return {
      title: episodeTitle(episode),
      description: episode.description,
      type: "episode" as const,
      startTime,
      endTime: sessionEndUtc(ymd),
      timezone: zoneName(startTime, SESSION_TIME_ZONE),
      season: "Season 2",
      episodeNumber: episode.week,
      status: "upcoming" as const,
    };
  }),
];

/** How long an event list waits for the syncs that carry a vote into the session times. */
const VOTE_SYNC_WAIT_MS = 2_000;

// ─────────────────────────────────────────────────────────────
// Helper: ensure events are seeded from the hardcoded list
// ─────────────────────────────────────────────────────────────
async function ensureEventsSeed() {
  try {
    const database = await getDb();
    if (!database) return;
    const [{ count }] = await database.select({ count: sql<number>`count(*)` }).from(events);
    if (Number(count) === 0) {
      await database.insert(events).values(SEED_EVENTS as any);
    }
    await syncCatalogEvents();
    // Weekly Interoperability Circle rows and Season episode times, from their
    // live votes (ADR-64). Each runs at most once a minute, so this costs
    // nothing on most list calls. The list waits for the runs it starts, so the
    // first page load after a vote moves a session shows the new time. It stops
    // waiting after two seconds, because a run that moves a session goes on to
    // write to everyone signed up for it.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const longEnough = new Promise<void>((resolve) => { timer = setTimeout(resolve, VOTE_SYNC_WAIT_MS); });
    await Promise.race([Promise.all([syncInteropCircle(), syncSeasonSchedules()]), longEnough])
      .finally(() => clearTimeout(timer));
  } catch {
    // Non-fatal, seed runs once, fails silently if table not ready yet
  }
}

// ─────────────────────────────────────────────────────────────
// Helper: promote oldest waitlisted signup when a spot opens (#20)
// ─────────────────────────────────────────────────────────────
async function promoteFromWaitlist(eventId: number) {
  const database = await getDb();
  if (!database) return;

  const [event] = await database
    .select()
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event || !event.maxAttendees) return;

  // Count current active (non-cancelled) reminder signups
  const [{ count }] = await database
    .select({ count: sql<number>`count(*)` })
    .from(eventSignups)
    .where(and(
      eq(eventSignups.eventId, eventId),
      eq(eventSignups.signupType, "reminder"),
      isNull(eventSignups.cancelledAt),
    ));

  if (Number(count) >= event.maxAttendees) return; // still full

  // Find oldest waitlisted signup that hasn't been cancelled
  const [next] = await database
    .select()
    .from(eventSignups)
    .where(and(
      eq(eventSignups.eventId, eventId),
      eq(eventSignups.signupType, "waitlist"),
      isNull(eventSignups.cancelledAt),
    ))
    .orderBy(asc(eventSignups.createdAt))
    .limit(1);

  if (!next) return; // no one on the waitlist

  // Promote to confirmed
  await database
    .update(eventSignups)
    .set({ signupType: "reminder" })
    .where(eq(eventSignups.id, next.id));

  // Send "spot opened up" email
  const dateStr = event.startTime.toLocaleDateString("en-US", {
    weekday: "long", year: "numeric", month: "long", day: "numeric",
  });
  const joinUrl = reminderJoinUrl({ eventId: event.id });
  const joinLabel = reminderJoinLabel();

  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
    <div style="background-color: #1a472a; padding:30px 20px;text-align:center;border-radius:8px 8px 0 0;">
      <h1 style="color:#ffffff;margin:0;font-size:22px;">ReGen Civics</h1>
      <p style="color:#ffffff;margin:6px 0 0 0;font-size:13px;">Good news</p>
    </div>
    <div style="padding:30px 24px;background:#fff;border:1px solid #e0e0e0;border-top:none;">
      <h2 style="color:#1a472a;margin:0 0 10px 0;">A spot opened up</h2>
      <p style="color:#444;line-height:1.7;">A spot opened up for <strong>${event.title}</strong> on ${dateStr}. You're now confirmed. We'll send you a reminder before the event.</p>
      <a href="${joinUrl}" style="display:inline-block;background:#1a472a;color:#ffffff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:15px;margin:16px 0 0 0;border:2px solid #ffffff;">${joinLabel}</a>
      <p style="color:#3d4a40;font-size:13px;margin:20px 0 0 0;"><a href="${APP_BASE_URL}/schedule" style="color:#1a1a1a;">View all events</a></p>
    </div>
  </div>`;

  sendEmail({
    to: [next.email],
    subject: `A spot opened up: ${event.title}`,
    html,
    template: "waitlist_promoted",
  }).catch(err => console.error("[promoteFromWaitlist] email error:", err));
}

/**
 * Public columns of an `events` row.
 *
 * Never leaves the server on a public read:
 *  - `checkinToken`. The shared token used to accept any email and mint a
 *    ledger credit. Check-in now requires a signed per-recipient token.
 *    The column stays off every public response.
 *  - `reminderCustomSubject` / `reminderCustomBody`. Unsent internal drafts.
 *
 * The two meeting-room URLs are handled differently, because the Schedule
 * page's Join button and the event detail page genuinely render them. They
 * are returned to signed-in members and NULLED for anonymous callers, so an
 * unlisted room link is not published to the open web while the button keeps
 * working for the people it is for. The keys stay present so the client
 * shape does not change; the check-in token gets no such courtesy.
 *
 * Admin surfaces read whole rows through `events.adminList` and the other
 * adminProcedures in this router, so nothing in /admin depends on this.
 */
const PUBLIC_EVENT_FIELDS = [
  "id",
  "title",
  "description",
  "type",
  "startTime",
  "endTime",
  "timezone",
  "youtubeUrl",
  "recordingId",
  "status",
  "season",
  "episodeNumber",
  "maxAttendees",
  "forumThreadId",
  "guestSpeakerName",
  "guestSpeakerBio",
  "guestSpeakerTopic",
  "createdAt",
  "updatedAt",
] as const satisfies ReadonlyArray<keyof Event>;

export type PublicEvent = Pick<Event, (typeof PUBLIC_EVENT_FIELDS)[number]> & {
  zoomUrl: string | null;
  riversideRoomUrl: string | null;
};

export const toPublicEvent = (event: Event, includeRoomLinks: boolean): PublicEvent => ({
  ...pickPublic(event, PUBLIC_EVENT_FIELDS),
  zoomUrl: includeRoomLinks ? event.zoomUrl : null,
  riversideRoomUrl: includeRoomLinks ? event.riversideRoomUrl : null,
});

// ─────────────────────────────────────────────────────────────
// Router
// ─────────────────────────────────────────────────────────────
export const eventsRouter = router({
  /** Which live series are paused (shared/livePause.ts). Public: the site hides calendar links on it. */
  livePause: publicProcedure.query(() => livePauseStatus()),

  /** Admin: the pause card for one series, same shape as the Circle's. */
  adminLivePause: adminProcedure
    .input(z.object({ series: z.enum(LIVE_SERIES) }))
    .query(async ({ input }) => ({
      paused: await isSeriesPaused(input.series),
      sessions: await upcomingSeriesSessions(input.series),
    })),

  /** Admin: pause or resume one series. Pausing cancels its upcoming sessions; resuming reopens them. */
  adminSetLivePause: adminProcedure
    .input(z.object({ series: z.enum(LIVE_SERIES), paused: z.boolean() }))
    .mutation(async ({ input }) => {
      const result = await setSeriesPaused(input.series, input.paused);
      return { ok: true as const, result };
    }),


  // ── Public: list upcoming events for the Schedule page ────
  // Public projection: no check-in token, no meeting-room URLs.
  list: publicProcedure
    .input(z.object({
      includeCompleted: z.boolean().default(false),
      limit: z.number().min(1).max(100).default(50),
    }).optional())
    .query(async ({ ctx, input }) => {
      const database = await getDb();
      if (!database) return [];

      await ensureEventsSeed();
      await sweepEventStatuses();

      // Newest `limit` rows, returned oldest first. Ordering ascending before
      // the limit kept the oldest rows and, once the weekly Circle rows piled
      // up, would have cut upcoming sessions off /schedule.
      const all = (await database
        .select()
        .from(events)
        .orderBy(desc(events.startTime))
        .limit(input?.limit ?? 50)).reverse();

      // Public projection never lists cancelled/canceled — even when
      // includeCompleted feeds /schedule Historical. Admin Events still uses
      // adminList (full rows). Calendar ICS emits STATUS:CANCELLED separately.
      const isCancelledStatus = (status: string | null | undefined) => {
        const s = (status ?? "").toLowerCase();
        return s === "cancelled" || s === "canceled";
      };
      const visible = input?.includeCompleted
        ? all.filter(e => !isCancelledStatus(e.status))
        : all.filter(e => !isCancelledStatus(e.status) && e.status !== "completed");
      return visible.map(e => toPublicEvent(e, !!ctx.user));
    }),

  // ── Public: signup counts for all upcoming events (#8 social proof) ──
  publicSignupCounts: publicProcedure.query(async () => {
    const database = await getDb();
    if (!database) return [];
    return database
      .select({
        eventId: eventSignups.eventId,
        count: sql<number>`count(*)`,
      })
      .from(eventSignups)
      .where(and(eq(eventSignups.signupType, "reminder"), isNull(eventSignups.cancelledAt)))
      .groupBy(eventSignups.eventId);
  }),

  // ── Public: sign up for a specific event reminder or waitlist ──────
  signup: publicProcedure
    .input(z.object({
      eventId: z.number(),
      email: z.string().email(),
      name: z.string().max(255).optional(),
      phone: z.string().max(30).optional(), // #4 SMS
    }))
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      // Verify event exists
      const [event] = await database
        .select()
        .from(events)
        .where(eq(events.id, input.eventId))
        .limit(1);
      if (!event) throw new TRPCError({ code: "NOT_FOUND", message: "Event not found" });

      // #11, check capacity for waitlist
      let signupType: "reminder" | "waitlist" = "reminder";
      if (event.maxAttendees) {
        const [{ count }] = await database
          .select({ count: sql<number>`count(*)` })
          .from(eventSignups)
          .where(and(
            eq(eventSignups.eventId, input.eventId),
            eq(eventSignups.signupType, "reminder"),
            isNull(eventSignups.cancelledAt),
          ));
        signupType = signupKindForCapacity(Number(count), event.maxAttendees);
      }

      // Upsert (ignore duplicate, unique constraint on eventId+email)
      try {
        await database.insert(eventSignups).values({
          eventId: input.eventId,
          email: input.email,
          name: input.name ?? null,
          phone: input.phone ?? null,
          signupType,
        });
      } catch (e: any) {
        if (e?.code !== "ER_DUP_ENTRY") throw e;
        const [existing] = await database
          .select({
            id: eventSignups.id,
            cancelledAt: eventSignups.cancelledAt,
            signupType: eventSignups.signupType,
            name: eventSignups.name,
            phone: eventSignups.phone,
          })
          .from(eventSignups)
          .where(and(eq(eventSignups.eventId, input.eventId), eq(eventSignups.email, input.email)))
          .limit(1);
        if (!existing || duplicateSignupNext(existing.cancelledAt) === "already") {
          return { success: true, alreadySignedUp: true, signupType: existing?.signupType ?? "reminder" };
        }
        await database
          .update(eventSignups)
          .set({
            cancelledAt: null,
            signupType,
            name: input.name ?? existing.name,
            phone: input.phone ?? existing.phone,
          })
          .where(eq(eventSignups.id, existing.id));
      }

      // #1. Signup confirmation email (fire-and-forget)
      const { dateStr, timeStr } = formatEventWhen(event.startTime, event.timezone);
      const joinUrl = reminderJoinUrl({ eventId: event.id });
      const joinLabel = reminderJoinLabel();
      const joinColor = "#7c3aed";

      const confirmSubject = signupType === "waitlist"
        ? `You're on the waitlist: ${event.title}`
        : `You're on the list: ${event.title}`;

      const confirmHtml = signupType === "waitlist"
        ? `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
            <div style="background-color: #1a472a; padding:30px 20px;text-align:center;border-radius:8px 8px 0 0;">
              <h1 style="color:#ffffff;margin:0;font-size:22px;">ReGen Civics</h1>
            </div>
            <div style="padding:30px 24px;background:#fff;border:1px solid #e0e0e0;border-top:none;">
              <h2 style="color:#1a472a;margin:0 0 10px 0;">You're on the waitlist</h2>
              <p style="color:#444;line-height:1.7;">${event.title} is currently full. We'll email you if a spot opens up before ${dateStr} at ${timeStr}${localTimeCtaHtml(event.startTime, { title: event.title })}.</p>
              <p style="color:#3d4a40;font-size:13px;margin:20px 0 0 0;"><a href="${APP_BASE_URL}/schedule" style="color:#1a1a1a;">View all events →</a></p>
            </div>
          </div>`
        : `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
            <div style="background-color: #1a472a; padding:30px 20px;text-align:center;border-radius:8px 8px 0 0;">
              <h1 style="color:#ffffff;margin:0;font-size:22px;">ReGen Civics</h1>
              <p style="color:#ffffff;margin:6px 0 0 0;font-size:13px;">You're on the list</p>
            </div>
            <div style="padding:30px 24px;background:#fff;border:1px solid #e0e0e0;border-top:none;">
              <h2 style="color:#1a472a;margin:0 0 6px 0;">${event.title}</h2>
              <p style="color:#444;font-size:15px;margin:0 0 20px 0;">${dateStr} at ${timeStr}${localTimeCtaHtml(event.startTime, { title: event.title })}</p>
              <p style="color:#444;line-height:1.7;margin:0 0 24px 0;">We'll send you a reminder the day before. See you there.</p>
              <a href="${joinUrl}" style="display:inline-block;background:${joinColor};color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:15px;margin:0 8px 8px 0;">${joinLabel}</a>
              <a href="${APP_BASE_URL}/schedule" style="display:inline-block;background:#1a472a;color:#ffffff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:15px;border:2px solid #ffffff;">View Schedule</a>
            </div>
            <div style="background:#f0f7f0;padding:16px 24px;text-align:center;border-radius:0 0 8px 8px;border:1px solid #e0e0e0;border-top:none;">
              <p style="color:#3d4a40;font-size:12px;margin:0;">You signed up for a reminder. <a href="${APP_BASE_URL}/schedule" style="color:#1a1a1a;">View all events</a> · <a href="${await unsubscribeUrlFor(input.eventId, input.email)}" style="color:#3d4a40;">Unsubscribe</a></p>
            </div>
          </div>`;

      sendEmail({ to: [input.email], subject: confirmSubject, html: confirmHtml, template: "event_signup_confirm" })
        .catch(err => console.error("[events.signup] confirm email error:", err));

      return { success: true, alreadySignedUp: false, signupType };
    }),

  // ── Cancel a signup (authenticated, owner only) ──
  cancelSignup: protectedProcedure
    .input(z.object({
      eventId: z.number(),
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      // Find the active signup by authenticated user's email
      const [signup] = await database
        .select()
        .from(eventSignups)
        .where(and(
          eq(eventSignups.eventId, input.eventId),
          eq(eventSignups.email, ctx.user.email!),
          isNull(eventSignups.cancelledAt),
        ))
        .limit(1);

      if (!signup) return { success: true, message: "No active signup found" };

      // Mark as cancelled
      await database
        .update(eventSignups)
        .set({ cancelledAt: new Date() })
        .where(eq(eventSignups.id, signup.id));

      // If this was a confirmed signup, try to promote someone from the waitlist
      if (signup.signupType === "reminder") {
        promoteFromWaitlist(input.eventId).catch(err =>
          console.error("[cancelSignup] promoteFromWaitlist error:", err)
        );
      }

      return { success: true };
    }),

  // ── Public: get all events for a season (#21, series landing page) ──
  // Public projection: no check-in token, no meeting-room URLs.
  getBySeason: publicProcedure
    .input(z.object({ season: z.string() }))
    .query(async ({ ctx, input }) => {
      const database = await getDb();
      if (!database) return [];
      await ensureEventsSeed();
      const rows = await database
        .select()
        .from(events)
        .where(eq(events.season, input.season))
        .orderBy(asc(events.startTime));
      return rows.map(e => toPublicEvent(e, !!ctx.user));
    }),

  // ── Public: submit an agenda suggestion (#9) ───────────────
  suggestAgendaItem: publicProcedure
    .input(z.object({
      eventId: z.number(),
      authorEmail: z.string().email().optional(),
      authorName: z.string().max(255).optional(),
      suggestion: z.string().min(5).max(1000),
    }))
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await database.insert(agendaSuggestions).values({
        eventId: input.eventId,
        authorEmail: input.authorEmail ?? "anonymous@regencivics.earth",
        authorName: input.authorName ?? null,
        suggestion: input.suggestion,
      });
      return { success: true };
    }),

  // ── Admin: list all events (including completed/cancelled) ─
  adminList: adminProcedure.query(async () => {
    const database = await getDb();
    if (!database) return [];
    await ensureEventsSeed();
    return database.select().from(events).orderBy(asc(events.startTime));
  }),

  // ── Admin: get signup count per event ─────────────────────
  signupCounts: adminProcedure.query(async () => {
    const database = await getDb();
    if (!database) return [];
    return database
      .select({
        eventId: eventSignups.eventId,
        count: sql<number>`count(*)`,
      })
      .from(eventSignups)
      .groupBy(eventSignups.eventId);
  }),

  // ── Admin: get signups for a specific event ───────────────
  signupsForEvent: adminProcedure
    .input(z.object({ eventId: z.number() }))
    .query(async ({ input }) => {
      const database = await getDb();
      if (!database) return [];
      return database
        .select()
        .from(eventSignups)
        .where(eq(eventSignups.eventId, input.eventId))
        .orderBy(desc(eventSignups.createdAt));
    }),

  // ── Admin: which applied land projects are coming ─────────
  /**
   * Rye's ask, 2026-08-28: "which land projects are set to attend of those
   * that applied."
   *
   * THE JOIN IS WEAKER THAN IT LOOKS, and the groups below exist to say so
   * rather than to paper over it. event_signups keys on an email somebody
   * typed. applications key on userId. There is no contact email on an
   * application, so the only path is signup.email -> users.email ->
   * applications.userId.
   *
   * Measured on production 2026-08-30: of 21 non-draft applications, 13 are
   * registered under ONE address, rieki.cordon@gmail.com. Those are the ones
   * Rye entered on behalf of projects rather than founders self-registering,
   * and every one of them is active/inactive/rejected while all 8 with their
   * own address are submitted. So for 13 of 21 projects an email match cannot
   * say which project is coming: it says only that the person who owns that
   * account signed up.
   *
   * Hence four outcomes for a signup, not two:
   *   0 applications for that address -> unmatched (show them; an inner join
   *     would hide somebody who is actually coming)
   *   1 application  -> a real answer
   *   many           -> ambiguous, listed with its candidates and NEVER
   *     counted as those projects attending
   *
   * An earlier draft of this used Map<email, application>, which silently kept
   * the last of the 13 and dropped 12. That is the bug this shape prevents.
   *
   * Cancelled signups are kept and labelled. Somebody who changed their mind
   * is not somebody who never answered, and only one is worth chasing.
   * Drafts are excluded: unsubmitted is not awaiting a reply.
   */
  projectRoster: adminProcedure
    .input(z.object({ eventId: z.number() }))
    .query(async ({ input }) => {
      const database = await getDb();
      const empty = {
        coming: [], cancelled: [], awaiting: [], unmatched: [], ambiguous: [],
        counts: {
          appliedTotal: 0, responded: 0, coming: 0, cancelled: 0,
          unmatched: 0, ambiguous: 0, sharedAccountApplications: 0,
        },
      };
      if (!database) return empty;

      const signups = await database
        .select()
        .from(eventSignups)
        .where(eq(eventSignups.eventId, input.eventId))
        .orderBy(desc(eventSignups.createdAt));

      const apps = await database
        .select({
          applicationId: applications.id,
          userId: applications.userId,
          projectName: applications.projectName,
          location: applications.location,
          status: applications.status,
          accountEmail: users.email,
          accountName: users.name,
        })
        .from(applications)
        .leftJoin(users, eq(users.id, applications.userId))
        .where(ne(applications.status, "draft"));

      const norm = (e: string | null | undefined) => (e ?? "").trim().toLowerCase();

      // email -> every application on that account, not just the last one seen
      const appsByEmail = new Map<string, typeof apps>();
      for (const a of apps) {
        const k = norm(a.accountEmail);
        if (!k) continue;
        const bucket = appsByEmail.get(k);
        if (bucket) bucket.push(a); else appsByEmail.set(k, [a]);
      }
      const sharedAccountApplications = [...appsByEmail.values()]
        .filter(v => v.length > 1)
        .reduce((n, v) => n + v.length, 0);

      const coming: any[] = [];
      const cancelled: any[] = [];
      const unmatched: any[] = [];
      const ambiguous: any[] = [];
      const answeredAppIds = new Set<number>();

      for (const su of signups) {
        const matches = appsByEmail.get(norm(su.email)) ?? [];
        const signupFields = {
          signupId: su.id,
          signedUpName: su.name,
          signedUpEmail: su.email,
          signupType: su.signupType,
          createdAt: su.createdAt,
          cancelledAt: su.cancelledAt,
        };

        if (matches.length === 0) {
          unmatched.push({ ...signupFields, name: su.name, email: su.email });
          continue;
        }
        if (matches.length > 1) {
          ambiguous.push({
            ...signupFields,
            candidateCount: matches.length,
            candidates: matches.map(m => ({
              applicationId: m.applicationId,
              projectName: m.projectName,
              location: m.location,
              status: m.status,
            })),
          });
          continue;
        }
        const only = matches[0]!;
        answeredAppIds.add(only.applicationId);
        (su.cancelledAt ? cancelled : coming).push({ ...only, ...signupFields });
      }

      const awaiting = apps
        .filter(a => !answeredAppIds.has(a.applicationId))
        .sort((a, b) => a.projectName.localeCompare(b.projectName));

      return {
        coming, cancelled, awaiting, unmatched, ambiguous,
        counts: {
          appliedTotal: apps.length,
          responded: answeredAppIds.size,
          coming: coming.length,
          cancelled: cancelled.length,
          unmatched: unmatched.length,
          ambiguous: ambiguous.length,
          sharedAccountApplications,
        },
      };
    }),

  // ── Admin: list pending agenda suggestions ────────────────
  listAgendaSuggestions: adminProcedure
    .input(z.object({ eventId: z.number().optional() }))
    .query(async ({ input }) => {
      const database = await getDb();
      if (!database) return [];
      const query = database.select().from(agendaSuggestions).orderBy(desc(agendaSuggestions.createdAt));
      return input?.eventId
        ? query.where(eq(agendaSuggestions.eventId, input.eventId))
        : query;
    }),

  // ── Admin: approve/reject agenda suggestion ───────────────
  updateAgendaSuggestion: adminProcedure
    .input(z.object({
      id: z.number(),
      status: z.enum(["approved", "rejected"]),
    }))
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await database.update(agendaSuggestions).set({ status: input.status }).where(eq(agendaSuggestions.id, input.id));
      return { success: true };
    }),

  // ── Admin: create a new event ─────────────────────────────
  create: adminProcedure
    .input(z.object({
      title: z.string().min(1).max(255),
      description: z.string().optional(),
      type: z.enum(["open", "episode", "special"]).default("open"),
      startTime: z.string(), // ISO string
      endTime: z.string().optional(),
      timezone: z.string().max(10).default("UTC"),
      zoomUrl: z.string().url().optional(),
      riversideRoomUrl: z.string().url().optional(),
      youtubeUrl: z.string().url().optional(),
      season: z.string().max(50).optional(),
      episodeNumber: z.number().int().optional(),
      maxAttendees: z.number().int().optional(), // #11
      guestSpeakerName: z.string().max(255).optional(), // #25
      guestSpeakerBio: z.string().optional(), // #25
      guestSpeakerTopic: z.string().max(500).optional(), // #25
    }))
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [result] = await database.insert(events).values({
        title: input.title,
        description: input.description ?? null,
        type: input.type,
        startTime: new Date(input.startTime),
        endTime: input.endTime ? new Date(input.endTime) : null,
        timezone: input.timezone,
        zoomUrl: input.zoomUrl ?? null,
        riversideRoomUrl: input.riversideRoomUrl ?? null,
        youtubeUrl: input.youtubeUrl ?? null,
        season: input.season ?? null,
        episodeNumber: input.episodeNumber ?? null,
        maxAttendees: input.maxAttendees ?? null,
        guestSpeakerName: input.guestSpeakerName ?? null,
        guestSpeakerBio: input.guestSpeakerBio ?? null,
        guestSpeakerTopic: input.guestSpeakerTopic ?? null,
        status: "upcoming",
        checkinToken: crypto.randomUUID(), // #16, auto-generate check-in token
      });

      const newEventId = (result as any).insertId;

      // #6. Create a pre-event forum discussion thread as ReGen Civics Core.
      const coreAuthorId = await getOrCreateCoreUserId();
      const forumPostId = coreAuthorId
        ? await db.createForumPost({
          categoryId: 1, // General; swap for your community events category ID
          authorId: coreAuthorId,
          title: input.title,
          content: `**${input.title}**\n\n${input.description ?? "Join us for this upcoming session."}\n\nDrop your questions or ideas for this session below. We'll incorporate as many as we can.\n\n*${new Date(input.startTime).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })} · [View full schedule](${APP_BASE_URL}/schedule)*`,
          tags: ["event", "upcoming"],
          postType: "discussion",
        }).catch(() => null)
        : null;
      if (!coreAuthorId) {
        console.warn("[events.create] ReGen Civics Core user unavailable; skipping forum thread");
      }

      if (forumPostId) {
        await database.update(events).set({ forumThreadId: forumPostId }).where(eq(events.id, newEventId));
      }

      // #2. Push to Google Calendar (fire-and-forget)
      pushEventToGoogleCalendar({
        title: input.title,
        description: input.description ?? "",
        startTime: new Date(input.startTime),
        endTime: input.endTime ? new Date(input.endTime) : new Date(new Date(input.startTime).getTime() + 2 * 3600000),
        timezone: input.timezone,
      }).catch(err => console.error("[events.create] gcal error:", err));

      // Fire-and-forget channel announcements (Telegram + WhatsApp)
      notifyNewEvent({
        title: input.title,
        startTime: new Date(input.startTime),
        timezone: input.timezone,
        riversideRoomUrl: input.riversideRoomUrl ?? null,
        zoomUrl: input.zoomUrl ?? null,
        season: input.season ?? null,
        episodeNumber: input.episodeNumber ?? null,
      }).catch(err => console.error("[events.create] notify error:", err));

      return { success: true, id: newEventId };
    }),

  // ── Admin: update an event ────────────────────────────────
  update: adminProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().min(1).max(255).optional(),
      description: z.string().nullable().optional(),
      type: z.enum(["open", "episode", "special"]).optional(),
      startTime: z.string().optional(),
      endTime: z.string().nullable().optional(),
      timezone: z.string().max(10).optional(),
      zoomUrl: z.string().url().nullable().optional(),
      riversideRoomUrl: z.string().url().nullable().optional(),
      youtubeUrl: z.string().url().nullable().optional(),
      status: z.enum(["upcoming", "live", "completed", "cancelled"]).optional(),
      season: z.string().max(50).nullable().optional(),
      episodeNumber: z.number().int().nullable().optional(),
      recordingId: z.number().int().nullable().optional(),
      maxAttendees: z.number().int().nullable().optional(), // #11
      guestSpeakerName: z.string().max(255).nullable().optional(), // #25
      guestSpeakerBio: z.string().nullable().optional(), // #25
      guestSpeakerTopic: z.string().max(500).nullable().optional(), // #25
      // Pass false to hand a row back to the catalog sync. Otherwise editing a
      // catalog-owned field pins the row automatically, see below.
      manualOverride: z.boolean().optional(),
    }))
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { id, startTime, endTime, ...rest } = input;
      const updateFields: Record<string, any> = Object.fromEntries(
        Object.entries(rest).filter(([, v]) => v !== undefined)
      );
      if (startTime !== undefined) updateFields.startTime = new Date(startTime);
      if (endTime !== undefined) updateFields.endTime = endTime ? new Date(endTime) : null;

      // syncCatalogEvents runs on every public events.list call and forces
      // Season 2 and Open Access rows back to the shared catalog. Without this
      // pin, an admin moving an episode would see it revert on the next page
      // load, and /schedule explicitly warns that episode times may shift after
      // week 1. Touching a link, a speaker, or a status does not pin anything.
      const CATALOG_OWNED = ["title", "description", "startTime", "endTime", "timezone"];
      if (input.manualOverride === undefined && CATALOG_OWNED.some((f) => f in updateFields)) {
        updateFields.manualOverride = 1;
      } else if (input.manualOverride !== undefined) {
        updateFields.manualOverride = input.manualOverride ? 1 : 0;
      }

      await database.update(events).set(updateFields).where(eq(events.id, id));
      return { success: true };
    }),

  // ── Admin: delete an event ────────────────────────────────
  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // Also remove all signups for this event
      await database.delete(eventSignups).where(eq(eventSignups.eventId, input.id));
      await database.delete(eventAutoReminderSends).where(eq(eventAutoReminderSends.eventId, input.id));
      await database.delete(eventAutoReminders).where(eq(eventAutoReminders.eventId, input.id));
      await database.delete(events).where(eq(events.id, input.id));
      return { success: true };
    }),

  // ── Admin: auto-reminder configs for the Events tab ───────
  listAutoReminders: adminProcedure.query(async () => {
    const database = await getDb();
    if (!database) return [];
    const configs = await database.select().from(eventAutoReminders);
    const sends = configs.length
      ? await database
          .select({
            eventId: eventAutoReminderSends.eventId,
            offsetMinutes: eventAutoReminderSends.offsetMinutes,
            sentAt: eventAutoReminderSends.sentAt,
            recipientCount: eventAutoReminderSends.recipientCount,
          })
          .from(eventAutoReminderSends)
          .where(inArray(eventAutoReminderSends.eventId, configs.map((c) => c.eventId)))
      : [];
    const sendsByEvent = new Map<number, typeof sends>();
    for (const row of sends) {
      const list = sendsByEvent.get(row.eventId) ?? [];
      list.push(row);
      sendsByEvent.set(row.eventId, list);
    }
    return configs.map((c) => ({
      eventId: c.eventId,
      enabled: c.enabled === 1,
      audienceMode: c.audienceMode,
      audienceConfig: parseAudienceConfig(c.audienceConfig),
      offsetsMinutes: parseOffsetMinutes(c.offsetsJson),
      customSubject: c.customSubject,
      customBody: c.customBody,
      sends: sendsByEvent.get(c.eventId) ?? [],
    }));
  }),

  previewAutoReminderAudience: adminProcedure
    .input(z.object({
      eventId: z.number().int(),
      audienceMode: z.enum(AUTO_REMINDER_AUDIENCE_MODES),
      audienceConfig: z.object({
        newsletterSources: z.array(z.enum(NEWSLETTER_AUDIENCE_SOURCES)).max(8).optional(),
        includeInvestors: z.boolean().optional(),
        includeLoi: z.boolean().optional(),
        includeEventSignups: z.boolean().optional(),
        applicationStatuses: z.array(z.enum(CUSTOM_APPLICATION_STATUSES)).max(8).optional(),
      }).optional(),
    }))
    .query(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [event] = await database.select({ id: events.id, type: events.type, season: events.season })
        .from(events)
        .where(eq(events.id, input.eventId))
        .limit(1);
      if (!event) throw new TRPCError({ code: "NOT_FOUND" });
      const config = parseAudienceConfig(input.audienceConfig ?? {});
      if (!canEnableAutoReminders(input.audienceMode, config)) {
        return { count: 0, label: audienceModeLabel(input.audienceMode), blocked: true as const };
      }
      const recipients = await resolveAutoReminderRecipients({
        eventId: input.eventId,
        audienceMode: input.audienceMode,
        audienceConfig: config,
      });
      return {
        count: recipients.length,
        label: audienceModeLabel(input.audienceMode),
        blocked: false as const,
      };
    }),

  setAutoReminder: adminProcedure
    .input(z.object({
      eventId: z.number().int(),
      enabled: z.boolean(),
      audienceMode: z.enum(AUTO_REMINDER_AUDIENCE_MODES),
      audienceConfig: z.object({
        newsletterSources: z.array(z.enum(NEWSLETTER_AUDIENCE_SOURCES)).max(8).optional(),
        includeInvestors: z.boolean().optional(),
        includeLoi: z.boolean().optional(),
        includeEventSignups: z.boolean().optional(),
        applicationStatuses: z.array(z.enum(CUSTOM_APPLICATION_STATUSES)).max(8).optional(),
      }).optional(),
      offsetsMinutes: z.array(z.number().int()).min(1).max(ALLOWED_AUTO_REMINDER_OFFSETS.length),
      customSubject: z.string().max(200).optional(),
      customBody: z.string().max(2000).optional(),
    }))
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [event] = await database.select()
        .from(events)
        .where(eq(events.id, input.eventId))
        .limit(1);
      if (!event) throw new TRPCError({ code: "NOT_FOUND" });

      const offsetsMinutes = parseOffsetMinutes(input.offsetsMinutes);
      if (!offsetsMinutes.length) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Pick at least one reminder time (7d, 3d, 24h, 1h, or 33m)." });
      }
      const audienceConfig = parseAudienceConfig(input.audienceConfig ?? {});
      if (input.enabled && !canEnableAutoReminders(input.audienceMode, audienceConfig)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Custom events need an audience selection before auto-reminders can turn on.",
        });
      }

      await database
        .insert(eventAutoReminders)
        .values({
          eventId: input.eventId,
          enabled: input.enabled ? 1 : 0,
          audienceMode: input.audienceMode,
          audienceConfig,
          offsetsJson: offsetsMinutes,
          customSubject: input.customSubject?.trim() || null,
          customBody: input.customBody?.trim() || null,
        })
        .onDuplicateKeyUpdate({
          set: {
            enabled: input.enabled ? 1 : 0,
            audienceMode: input.audienceMode,
            audienceConfig,
            offsetsJson: offsetsMinutes,
            customSubject: input.customSubject?.trim() || null,
            customBody: input.customBody?.trim() || null,
          },
        });

      return {
        success: true,
        enabled: input.enabled,
        audienceMode: input.audienceMode,
        defaultMode: defaultAudienceMode(event),
        offsetsMinutes,
      };
    }),

  // ── Admin: manually send reminder emails for an event ─────
  sendReminders: adminProcedure
    .input(z.object({
      id: z.number(),
      customSubject: z.string().max(200).optional(), // overrides default subject
      customBody: z.string().max(2000).optional(),   // overrides default body paragraph
      scheduledFor: z.string().optional(), // #24. ISO date string; if set, delay sending
    }))
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [event] = await database
        .select()
        .from(events)
        .where(eq(events.id, input.id))
        .limit(1);
      if (!event) throw new TRPCError({ code: "NOT_FOUND" });

      // #24. If scheduledFor is provided, persist the scheduled send on the
      // event. The /api/cron/event-reminders job sends it when due. This
      // replaces an in-memory setTimeout that every deploy silently dropped.
      if (input.scheduledFor) {
        const scheduledTime = new Date(input.scheduledFor).getTime();
        if (Number.isNaN(scheduledTime)) throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid scheduled time" });
        const delayMs = scheduledTime - Date.now();
        const MAX_DELAY = 7 * 24 * 60 * 60 * 1000; // 7 days max
        if (delayMs < 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Scheduled time is in the past" });
        if (delayMs > MAX_DELAY) throw new TRPCError({ code: "BAD_REQUEST", message: "Cannot schedule more than 7 days out" });

        await database
          .update(events)
          .set({
            reminderScheduledFor: new Date(scheduledTime),
            reminderCustomSubject: input.customSubject?.trim() || null,
            reminderCustomBody: input.customBody?.trim() || null,
          })
          .where(eq(events.id, input.id));
        console.log(`[events.sendReminders] Persisted scheduled reminder for event #${input.id} at ${input.scheduledFor}`);

        return { sent: 0, scheduled: true, scheduledFor: input.scheduledFor };
      }

      const signups = await database
        .select()
        .from(eventSignups)
        .where(and(
          eq(eventSignups.eventId, input.id),
          eq(eventSignups.signupType, "reminder"),
          isNull(eventSignups.cancelledAt), // #18, skip unsubscribed
        ));

      // The always-include list still hears about a session nobody signed up for.
      if (!signups.length && ALWAYS_INCLUDE_REMINDER_RECIPIENTS.length === 0) {
        return { sent: 0, message: "No signups for this event" };
      }

      // #14. Pull most recent recording AI summary from same season for context
      let prevSummaryPlain: string | null = null;
      if (event.season) {
        const prevEvents = await database.select({ recordingId: events.recordingId })
          .from(events)
          .where(and(
            eq(events.season, event.season),
            eq(events.status, "completed"),
            lt(events.startTime, event.startTime)
          ))
          .orderBy(desc(events.startTime))
          .limit(1);

        if (prevEvents[0]?.recordingId) {
          const [rec] = await database.select({ aiSummary: recordings.aiSummary })
            .from(recordings)
            .where(eq(recordings.id, prevEvents[0].recordingId))
            .limit(1);
          if (rec?.aiSummary) {
            prevSummaryPlain = rec.aiSummary;
          }
        }
      }

      // Prefs footer + /join?e= via shared builder (same as cron signup blast).
      // Prior-session AI summary is folded into body text (builder escapes HTML).
      const subject = input.customSubject?.trim() || `Reminder: ${event.title} is tomorrow`;
      const customOrDesc = input.customBody?.trim() || (event.description ?? "");
      const bodyParts: string[] = [];
      if (prevSummaryPlain) bodyParts.push(`Last session covered: ${prevSummaryPlain}`);
      if (customOrDesc) bodyParts.push(customOrDesc);
      const bodyText = bodyParts.length ? bodyParts.join("\n\n") : null;

      const blast = await sendSignupReminderBlast(event, {
        subject,
        bodyText,
        offsetMinutes: 24 * 60,
        signups,
      });

      // Same subject and body, but their own always-include footer.
      const always = await sendToAlwaysIncluded(event, {
        subject,
        bodyText,
        offsetMinutes: 24 * 60,
        exclude: signups.map((s) => s.email),
      });

      const totalSent = blast.accepted + always.accepted;
      // Claims the signup blast only. A custom reminder still scheduled on
      // this event keeps reminderScheduledFor and can still go out.
      if (blast.dropped === 0 && always.dropped === 0) {
        await database.update(events).set({ reminderSent: 1 }).where(eq(events.id, input.id));
      }
      return { sent: totalSent };
    }),

  // ── Admin: season rollup email (#10) ──────────────────────
  sendSeasonRollup: adminProcedure
    .input(z.object({ season: z.string() }))
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      // All completed events in this season
      const seasonEvents = await database.select()
        .from(events)
        .where(and(eq(events.season, input.season), eq(events.status, "completed")))
        .orderBy(asc(events.startTime));

      if (!seasonEvents.length) return { sent: 0, message: "No completed events in this season" };

      // Gather recordings for episode links
      const recordingIds = seasonEvents.map(e => e.recordingId).filter(Boolean) as number[];
      let recMap: Record<number, { title: string; youtubeUrl: string | null; forumPostId: number | null }> = {};
      if (recordingIds.length) {
        const recs = await database.select({ id: recordings.id, title: recordings.title, youtubeUrl: recordings.youtubeUrl, forumPostId: recordings.forumPostId })
          .from(recordings)
          .where(inArray(recordings.id, recordingIds));
        recMap = Object.fromEntries(recs.map(r => [r.id, r]));
      }

      // Build episode list HTML
      const episodeRows = seasonEvents.map(ev => {
        const rec = ev.recordingId ? recMap[ev.recordingId] : null;
        const watchLink = rec?.youtubeUrl
          ? `<a href="${rec.youtubeUrl}" style="color:#1a1a1a;font-weight:bold;">Watch →</a>`
          : rec ? `<a href="${APP_BASE_URL}/community/post/${rec.forumPostId}" style="color:#1a1a1a;">Discussion →</a>` : "";
        const epLabel = ev.episodeNumber ? `Ep ${ev.episodeNumber}: ` : "";
        return `<tr><td style="padding:8px 0;color:#1a472a;font-weight:500;">${epLabel}${ev.title}</td><td style="padding:8px 0;text-align:right;">${watchLink}</td></tr>`;
      }).join("");

      const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
        <div style="background-color: #1a472a; padding:40px 20px;text-align:center;border-radius:8px 8px 0 0;">
          <h1 style="color:#ffffff;margin:0;font-size:26px;">ReGen Civics</h1>
          <p style="color:#ffffff;margin:8px 0 0 0;font-size:16px;">${input.season}: Season Wrap</p>
        </div>
        <div style="padding:32px 24px;background:#fff;border:1px solid #e0e0e0;border-top:none;">
          <p style="color:#444;font-size:16px;line-height:1.7;margin:0 0 28px 0;">Here's what we built together this season. Every session, every conversation, every project that showed up.</p>
          <table style="width:100%;border-collapse:collapse;border-top:2px solid #e0e0e0;">${episodeRows}</table>
          <div style="margin:32px 0 0 0;text-align:center;">
            <a href="${APP_BASE_URL}/schedule" style="display:inline-block;background:#1a472a;color:#ffffff;padding:14px 32px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:15px;border:2px solid #ffffff;">See What's Next</a>
          </div>
        </div>
        <div style="background:#f0f7f0;padding:20px 24px;text-align:center;border-radius:0 0 8px 8px;border:1px solid #e0e0e0;border-top:none;">
          <p style="color:#3d4a40;font-size:12px;margin:0;">You're receiving this because you subscribed to ReGen Civics updates.<br/>
          <a href="${APP_BASE_URL}/settings" style="color:#1a1a1a;">Update email preferences</a></p>
        </div>
      </div>`;

      // Get all unique emails from event signups for this season + newsletter subscribers
      const seasonSignups = await database.select({ email: eventSignups.email })
        .from(eventSignups)
        .where(inArray(eventSignups.eventId, seasonEvents.map(e => e.id)));
      const newsletterSubs = await audienceForTopic("seasonal");

      const allEmails = Array.from(new Set([
        ...seasonSignups.map(s => s.email),
        ...newsletterSubs.map(s => s.email),
      ]));

      if (!allEmails.length) return { sent: 0, message: "No recipients" };

      const outcome = await sendSeasonRollupEmails({
        season: input.season,
        emails: allEmails.filter((email): email is string => typeof email === "string" && email.trim().length > 0),
        subject: `${input.season}: Here's what we built together`,
        html,
      });

      return { sent: outcome.accepted, dropped: outcome.dropped };
    }),

  // ── Attendance Tracking (#8 revised) ─────────────────────────────────────

  /**
   * Mark one or more attendees for a completed event.
   * Awards 33 $ReGen tokens per unique (eventId, email) pair.
   * Admin-only. Call after the event ends with the list of people who showed up.
   */
  markAttendance: adminProcedure
    .input(z.object({
      eventId: z.number(),
      // Pass an array so admin can bulk-mark the full attendee list at once
      attendees: z.array(z.object({
        email: z.string().email(),
        name: z.string().optional(),
      })),
    }))
    .mutation(async ({ input, ctx }) => {
      const results: { email: string; tokens: number; alreadyExisted: boolean }[] = [];
      for (const a of input.attendees) {
        const res = await db.markEventAttendance({
          eventId: input.eventId,
          email: a.email,
          name: a.name,
          markedByAdminId: ctx.user.id,
        });
        if (res) {
          results.push({
            email: a.email,
            tokens: res.alreadyExisted ? 0 : 33,
            alreadyExisted: res.alreadyExisted,
          });
        }
      }
      const newlyMarked = results.filter(r => !r.alreadyExisted).length;
      return { results, newlyMarked, tokensAwarded: newlyMarked * 33 };
    }),

  /** Remove an attendance mark (undo). Also removes the token ledger entry. */
  removeAttendance: adminProcedure
    .input(z.object({ eventId: z.number(), email: z.string().email() }))
    .mutation(async ({ input }) => {
      const removed = await db.removeEventAttendance(input.eventId, input.email);
      return { removed };
    }),

  /** List all confirmed attendees for an event, with their token award amounts. */
  listAttendance: adminProcedure
    .input(z.object({ eventId: z.number() }))
    .query(async ({ input }) => {
      return db.getEventAttendance(input.eventId);
    }),

  /** Get $ReGen token balance for an email address. */
  getTokenBalance: adminProcedure
    .input(z.object({ email: z.string().email() }))
    .query(async ({ input }) => {
      const balance = await db.getTokenBalance(input.email);
      const ledger = await db.getTokenLedger(input.email);
      return { email: input.email, balance, ledger };
    }),

  /** $ReGen leaderboard, top earners across all events and contributions. */
  tokenLeaderboard: adminProcedure
    .input(z.object({ limit: z.number().min(1).max(100).default(20) }))
    .query(async ({ input }) => {
      return db.getTokenLeaderboard(input.limit);
    }),

  // ── #19. Public: get single event by ID ──────────────────
  getById: publicProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [event] = await database
        .select()
        .from(events)
        .where(eq(events.id, input.id))
        .limit(1);
      if (!event) throw new TRPCError({ code: "NOT_FOUND", message: "Event not found" });

      const [{ count }] = await database
        .select({ count: sql<number>`count(*)` })
        .from(eventSignups)
        .where(and(eq(eventSignups.eventId, input.id), eq(eventSignups.signupType, "reminder")));

      let recording = null;
      if (event.recordingId) {
        const recordingCols = {
          youtubeUrl: recordings.youtubeUrl,
          editedYoutubeUrl: recordings.editedYoutubeUrl,
          youtubeVideoId: recordings.youtubeVideoId,
          aiSummary: recordings.aiSummary,
          overview: recordings.overview,
          chaptersJson: recordings.chaptersJson,
        };
        try {
          const [rec] = await database
            .select({ ...recordingCols, descriptionChaptersJson: recordings.descriptionChaptersJson })
            .from(recordings)
            .where(eq(recordings.id, event.recordingId))
            .limit(1);
          if (rec) recording = rec;
        } catch (err) {
          if (!isMissingSchema(err)) throw err;
          const [rec] = await database
            .select(recordingCols)
            .from(recordings)
            .where(eq(recordings.id, event.recordingId))
            .limit(1);
          if (rec) recording = { ...rec, descriptionChaptersJson: null };
        }
      }

      // Public projection: the spread here used to carry checkinToken and the
      // reminder drafts onto the event detail page.
      return { ...toPublicEvent(event, !!ctx.user), signupCount: Number(count), recording };
    }),

  // ── #16. Public: self-service check-in ───────────────────
  checkin: publicProcedure
    .use(rateLimited({ windowMs: 60_000, max: 10 }))
    .input(z.object({
      token: z.string().min(16).max(4000),
    }))
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const claim = await verifyCheckinToken(input.token);
      if (!claim) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This check-in link cannot be used. Open the follow-up email and use the button there.",
        });
      }

      const [event] = await database
        .select()
        .from(events)
        .where(eq(events.id, claim.eventId))
        .limit(1);
      if (!event) throw new TRPCError({ code: "NOT_FOUND", message: "Invalid check-in link" });
      const email = claim.email;

      const now = new Date();
      const eventDate = new Date(event.startTime);
      eventDate.setHours(0, 0, 0, 0);
      const todayStart = new Date(now);
      todayStart.setHours(0, 0, 0, 0);
      if (eventDate > todayStart) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This event hasn't happened yet. Check-in opens on the day of the event." });
      }

      const [existing] = await database
        .select()
        .from(eventAttendance)
        .where(and(eq(eventAttendance.eventId, event.id), eq(eventAttendance.email, email)))
        .limit(1);
      if (existing) {
        return { success: true, alreadyCheckedIn: true, tokensAwarded: 0, eventTitle: event.title };
      }

      // Same variable the admin mark-attendance path reads — the reward was
      // a 33 hardcoded independently in both files.
      const attendanceReward = Math.round(await getGameVariableOr("events.attendance_reward_regen", 33));

      let attendanceId: number;
      try {
        const [attendanceResult] = await database.insert(eventAttendance).values({
          eventId: event.id,
          email,
          markedByAdminId: null,
          tokensAwarded: attendanceReward,
        });
        attendanceId = (attendanceResult as { insertId?: number }).insertId ?? 0;
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          return { success: true, alreadyCheckedIn: true, tokensAwarded: 0, eventTitle: event.title };
        }
        throw err;
      }

      const [ledgerResult] = await database.insert(regenTokenLedger).values({
        email,
        amount: attendanceReward,
        reason: "event_attendance",
        eventId: event.id,
        notes: `Self check-in: ${event.title}`,
      });
      const ledgerEntryId = (ledgerResult as { insertId?: number }).insertId;
      if (attendanceId && ledgerEntryId) {
        await database.update(eventAttendance)
          .set({ tokenLedgerEntryId: ledgerEntryId })
          .where(eq(eventAttendance.id, attendanceId));
      }

      return { success: true, alreadyCheckedIn: false, tokensAwarded: attendanceReward, eventTitle: event.title };
    }),

  /**
   * Public: unsubscribe from event reminders.
   *
   * Prefers a signed token, which proves the caller received mail at that
   * address. A bare email is still accepted, because unsubscribe links already
   * sitting in people's inboxes have to keep working: an opt-out that fails is
   * worse than one that can be abused, and this direction only ever removes
   * someone from mail they can rejoin. New mail carries tokens (see
   * unsubscribeUrlFor), so the bare path can be dropped once the old links have
   * aged out. Rate limited either way, which is what stops it being a tool for
   * unsubscribing a list in bulk.
   */
  unsubscribe: publicProcedure
    .use(rateLimited({ windowMs: 60_000, max: 10 }))
    .input(z.object({
      eventId: z.number(),
      email: z.string().email().optional(),
      token: z.string().min(16).max(2048).optional(),
    }).refine((v) => v.email || v.token, { message: "An email or a token is required." }))
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const email = input.token ? await verifyPrefsToken(input.token) : input.email;
      if (!email) throw new TRPCError({ code: "FORBIDDEN", message: "That unsubscribe link is not valid any more." });

      const [existingSignup] = await database
        .select({
          signupType: eventSignups.signupType,
          cancelledAt: eventSignups.cancelledAt,
        })
        .from(eventSignups)
        .where(and(eq(eventSignups.eventId, input.eventId), eq(eventSignups.email, email)))
        .limit(1);

      await database.update(eventSignups)
        .set({ cancelledAt: new Date() })
        .where(and(
          eq(eventSignups.eventId, input.eventId),
          eq(eventSignups.email, email),
        ));

      if (cancellingOpensASeat(existingSignup)) {
        promoteFromWaitlist(input.eventId).catch(err =>
          console.error("[events.unsubscribe] promoteFromWaitlist error:", err)
        );
      }

      // The Circle is one standing sign-up spread across weekly rows. Leaving
      // from any week's email leaves every future week, so the sync does not
      // carry this person onto the next week it adds.
      const [ev] = await database
        .select({ season: events.season })
        .from(events)
        .where(eq(events.id, input.eventId))
        .limit(1);
      if (ev?.season === INTEROP_CIRCLE_SEASON) await leaveCircle(database, email);

      return { success: true };
    }),

  // ── #17. Admin: send post-event follow-up email ──────────
  sendFollowup: adminProcedure
    .input(z.object({ eventId: z.number() }))
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [event] = await database
        .select()
        .from(events)
        .where(eq(events.id, input.eventId))
        .limit(1);
      if (!event) throw new TRPCError({ code: "NOT_FOUND" });

      const signups = (await database
        .select()
        .from(eventSignups)
        .where(and(
          eq(eventSignups.eventId, input.eventId),
          isNull(eventSignups.cancelledAt),
        )))
        .filter((row) => receivesSessionFollowup(row.signupType));

      if (!signups.length) return { sent: 0, message: "No signups for this event" };

      const forumUrl = event.forumThreadId
        ? `${APP_BASE_URL}/community/post/${event.forumThreadId}`
        : `${APP_BASE_URL}/schedule`;

      let totalSent = 0;
      for (const signup of signups) {
        const unsubscribeUrl = await unsubscribeUrlFor(event.id, signup.email);
        const checkinUrl = checkinUrlForToken(APP_BASE_URL, await signCheckinToken(event.id, signup.email));
        const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
          <div style="background-color: #1a472a; padding:30px 20px;text-align:center;border-radius:8px 8px 0 0;">
            <h1 style="color:#ffffff;margin:0;font-size:22px;">ReGen Civics</h1>
            <p style="color:#ffffff;margin:6px 0 0 0;font-size:13px;">How was it?</p>
          </div>
          <div style="padding:30px 24px;background:#fff;border:1px solid #e0e0e0;border-top:none;">
            <h2 style="color:#1a472a;margin:0 0 16px 0;font-size:20px;">${event.title}</h2>
            <p style="color:#444;line-height:1.7;margin:0 0 24px 0;">Did you make it? Let us know so we can send you your $ReGen tokens.</p>
            <div style="margin:0 0 24px 0;">
              <a href="${checkinUrl}" style="display:inline-block;background:#1a472a;color:#ffffff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:15px;">Yes, I was there</a>
            </div>
            <p style="color:#444;line-height:1.7;margin:0 0 16px 0;">One word for how it felt?</p>
            <a href="${forumUrl}" style="display:inline-block;background:#1a472a;color:#ffffff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:15px;border:2px solid #ffffff;">Share your thoughts</a>
          </div>
          <div style="background:#f0f7f0;padding:20px 24px;text-align:center;border-radius:0 0 8px 8px;border:1px solid #e0e0e0;border-top:none;">
            <p style="color:#3d4a40;font-size:12px;margin:0;">You signed up for this event. <a href="${unsubscribeUrl}" style="color:#3d4a40;">Unsubscribe</a></p>
          </div>
        </div>`;

        await sendEmail({
          to: [signup.email],
          subject: `How was it? - ${event.title}`,
          html,
          template: "event_followup",
        }).catch(err => console.error(`[events.sendFollowup] email error for ${signup.email}:`, err));
        totalSent++;
      }

      return { sent: totalSent };
    }),

  // ── #23. User-facing: get own $ReGen token balance ─────
  myTokenBalance: protectedProcedure
    .query(async ({ ctx }) => {
      const email = ctx.user.email;
      if (!email) return { balance: 0, entries: [] };
      const balance = await db.getTokenBalance(email);
      const ledger = await db.getTokenLedger(email);
      return { balance, entries: ledger };
    }),

  // ── #25. Admin: send guest speaker introduction email ──
  sendSpeakerIntro: adminProcedure
    .input(z.object({ eventId: z.number() }))
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [event] = await database
        .select()
        .from(events)
        .where(eq(events.id, input.eventId))
        .limit(1);
      if (!event) throw new TRPCError({ code: "NOT_FOUND", message: "Event not found" });
      if (!event.guestSpeakerName) throw new TRPCError({ code: "BAD_REQUEST", message: "No guest speaker set for this event" });

      const signups = await database
        .select()
        .from(eventSignups)
        .where(and(
          eq(eventSignups.eventId, input.eventId),
          eq(eventSignups.signupType, "reminder"),
          isNull(eventSignups.cancelledAt),
        ));

      if (!signups.length) return { sent: 0, message: "No signups for this event" };

      const { dateStr, timeStr } = formatEventWhen(event.startTime, event.timezone);
      const dayOfWeek = dateStr.split(",")[0] || dateStr;
      const joinUrl = reminderJoinUrl({ eventId: event.id });
      const joinLabel = reminderJoinLabel();
      const joinColor = "#7c3aed";

      const topicLine = event.guestSpeakerTopic ? ` on ${event.guestSpeakerTopic}` : "";
      const subject = `Joining us this ${dayOfWeek}: ${event.guestSpeakerName}${topicLine}`;

      let totalSent = 0;
      for (const signup of signups) {
        const unsubscribeUrl = await unsubscribeUrlFor(event.id, signup.email);
        const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
          <div style="background-color: #1a472a; padding:30px 20px;text-align:center;border-radius:8px 8px 0 0;">
            <h1 style="color:#ffffff;margin:0;font-size:22px;">ReGen Civics</h1>
            <p style="color:#ffffff;margin:6px 0 0 0;font-size:13px;">Guest Speaker Announcement</p>
          </div>
          <div style="padding:30px 24px;background:#fff;border:1px solid #e0e0e0;border-top:none;">
            <h2 style="color:#1a472a;margin:0 0 6px 0;font-size:20px;">${event.guestSpeakerName}${topicLine}</h2>
            <p style="color:#444;font-size:15px;margin:0 0 16px 0;">${dateStr} at ${timeStr}${localTimeCtaHtml(event.startTime, { title: event.title })}</p>
            ${event.guestSpeakerBio ? `<div style="background:#f0f7f0;border-left:4px solid #7dd87d;padding:14px 18px;border-radius:0 8px 8px 0;margin:0 0 20px 0;">
              <p style="color:#1a472a;font-weight:bold;margin:0 0 6px 0;font-size:13px;">About ${event.guestSpeakerName}</p>
              <p style="color:#2d5a3d;margin:0;font-size:14px;line-height:1.6;">${event.guestSpeakerBio}</p>
            </div>` : ""}
            <p style="color:#444;line-height:1.7;margin:0 0 24px 0;">We have a guest joining us for ${event.title}. Come with your questions and ideas.</p>
            <a href="${joinUrl}" style="display:inline-block;background:${joinColor};color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:15px;margin:0 8px 8px 0;">${joinLabel}</a>
            <a href="${APP_BASE_URL}/schedule" style="display:inline-block;background:#1a472a;color:#ffffff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:15px;border:2px solid #ffffff;">View Schedule</a>
          </div>
          <div style="background:#f0f7f0;padding:20px 24px;text-align:center;border-radius:0 0 8px 8px;border:1px solid #e0e0e0;border-top:none;">
            <p style="color:#3d4a40;font-size:12px;margin:0;">You signed up for reminders for this event.<br/>
            <a href="${APP_BASE_URL}/schedule" style="color:#1a1a1a;">View all events</a> · <a href="${unsubscribeUrl}" style="color:#3d4a40;">Unsubscribe from this event</a></p>
          </div>
        </div>`;

        await sendEmail({ to: [signup.email], subject, html, template: "speaker_intro" })
          .catch(err => console.error(`[events.sendSpeakerIntro] error for ${signup.email}:`, err));
        totalSent++;
      }

      return { sent: totalSent };
    }),
});

