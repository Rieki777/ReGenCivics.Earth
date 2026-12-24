/**
 * Interoperability Circle: carry the live time vote into the events table.
 *
 * The Circle's weekly sessions are ordinary `events` rows, so they share every
 * pipe the other sessions use: /schedule, /events/:id, the calendar feeds
 * (including /calendar/interop-circle.ics), Admin > Events, and the
 * auto-reminder job with its 24h / 1h / 33m sends to the people signed up.
 *
 * What this sync does, idempotently:
 *   1. Works out which slot the Circle runs in: the admin pin if set, otherwise
 *      the vote leader once it has held the lead for INTEROP_LEAD_SETTLE_HOURS.
 *   2. Keeps INTEROP_CIRCLE_WEEKS_AHEAD weeks of rows on the calendar, one per
 *      Pacific week, inserting the missing ones.
 *   3. Moves future rows onto the current slot, except rows inside the
 *      INTEROP_FREEZE_HOURS window, rows an admin edited (manualOverride), and
 *      cancelled rows. Every person signed up for a moved session gets one
 *      "the Circle moved" email. Calendar subscribers get the move through the
 *      feed, since the update bumps updatedAt and so the ICS SEQUENCE.
 *   4. Gives every Circle row an auto-reminder config (custom audience, this
 *      event's sign-ups) unless one exists, so an admin's edits in the Events
 *      tab stick.
 *   5. Carries Circle members forward: a new week's row starts with the active
 *      sign-ups of the latest existing Circle row.
 *
 * "Signed up for the Circle" means an active event_signups row on each week.
 * Leaving through any Circle email's unsubscribe link cancels every future
 * week (see events.unsubscribe), so the carry-forward in step 5 respects it.
 */
import { and, asc, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { events, eventSignups, eventAutoReminders, interopTimeVotes } from "../../drizzle/schema";
import { getDb, getSiteSetting, setSiteSetting } from "../db";
import { getSiteSettings } from "./siteSettings";
import { isMissingSchema } from "./schemaTolerance";
import { sendEmail, APP_BASE_URL } from "../_core/email";
import { withJobLock } from "./jobLock";
import { providerAccepted } from "./emailAttempt";
import { anyoneReminded, letterReaders } from "./returnLetterLog";
import { buildPrefsToken } from "./emailPrefs";
import { SESSION_TIME_ZONE, zoneName } from "@shared/sessionClock";
import { letterGoingOut, parseReturnLetterState, parseSeasonReturn, returnLetterWaiting } from "@shared/seasonReturn";
import {
  INTEROP_APPLIED_SETTING,
  INTEROP_CIRCLE_DESCRIPTION,
  INTEROP_CIRCLE_MINUTES,
  INTEROP_CIRCLE_SEASON,
  INTEROP_CIRCLE_TITLE,
  INTEROP_CIRCLE_WEEKS_AHEAD,
  INTEROP_FREEZE_HOURS,
  INTEROP_LEADER_SETTING,
  INTEROP_PAUSED_SETTING,
  INTEROP_PIN_SETTING,
  INTEROP_REMINDER_OFFSETS,
  INTEROP_RETURN_LETTER_SETTING,
  INTEROP_RETURN_SETTING,
  INTEROP_SLOTS_SETTING,
  INTEROP_SLOT_KEYS,
  isPausedValue,

  circleWeekKey,
  interopSlot,
  slotStartInWeek,
  isInteropSlotKey,
  leadingSlot,
  parseOfferedSlots,
  parseSlots,
  resolveCircleSlot,
  upcomingSlotStarts,
  type InteropSlotKey,
} from "@shared/interopCircle";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/**
 * The vote table the interopSessions router and this sync read (drizzle/0246_interop_time_votes.sql).
 *
 * Deploys do not run migrations, and this page went up with the Circle's first
 * invitation, so the code makes sure its own table is there before it reads
 * or writes. CREATE TABLE IF NOT EXISTS is idempotent and runs once per
 * process; when the migration has already been applied by hand, this is a
 * no-op. Remove the guard once 0246 is confirmed applied in production.
 */
let tableReady: Promise<void> | null = null;

export function ensureVotesTable(database: NonNullable<Awaited<ReturnType<typeof getDb>>>): Promise<void> {
  if (!tableReady) {
    tableReady = database
      .execute(sql`CREATE TABLE IF NOT EXISTS interopTimeVotes (
        id INT AUTO_INCREMENT PRIMARY KEY,
        slot VARCHAR(24) NOT NULL,
        voterKey VARCHAR(64) NOT NULL,
        displayName VARCHAR(80) NULL,
        createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY interop_vote_voter_idx (voterKey),
        KEY interop_vote_slot_idx (slot)
      )`)
      .then(() => undefined)
      .catch((err) => {
        // A failed guard must not take the page down: reset so the next call
        // retries, and let the caller's own error handling answer empty.
        tableReady = null;
        console.error("[interopSessions] ensureTable failed:", err);
      });
  }
  return tableReady;
}


/** Hand counts per slot, from the vote table. */
export async function circleVoteCounts(database: Db): Promise<Record<InteropSlotKey, number>> {
  const counts = { tue: 0, wed: 0, thu: 0 } as Record<InteropSlotKey, number>;
  const read = async () => database.select({ slot: interopTimeVotes.slot }).from(interopTimeVotes).limit(5000);
  try {
    // The table is made only when it turns out to be missing, so a page that
    // finds it there asks one question.
    const rows = await read().catch(async (err: unknown) => {
      if (!isMissingSchema(err)) throw err;
      await ensureVotesTable(database);
      return read();
    });
    for (const r of rows) for (const s of parseSlots(r.slot)) counts[s] += 1;
  } catch (err) {
    console.error("[interopCircle] vote read failed:", err);
  }
  return counts;
}

export type CircleState = {
  slot: InteropSlotKey;
  pinned: InteropSlotKey | null;
  leader: InteropSlotKey | null;
  leaderSince: number | null;
  applied: InteropSlotKey | null;
  counts: Record<InteropSlotKey, number>;
  /** An admin has the Circle on a break: nothing moves, and no week is on. */
  paused: boolean;
};

const slotOrNull = (v: string | null | undefined): InteropSlotKey | null => (isInteropSlotKey(v) ? v : null);

/** Read the vote and settings, record a new leader, and say which slot applies now. */
export async function resolveCircleState(database: Db, now: Date): Promise<CircleState> {
  const [counts, settings] = await Promise.all([
    circleVoteCounts(database),
    getSiteSettings([INTEROP_PIN_SETTING, INTEROP_APPLIED_SETTING, INTEROP_LEADER_SETTING, INTEROP_PAUSED_SETTING]),
  ]);
  const leader = leadingSlot(counts);
  const pinned = slotOrNull(settings.get(INTEROP_PIN_SETTING));
  const applied = slotOrNull(settings.get(INTEROP_APPLIED_SETTING));

  let leaderSince: number | null = null;
  try {
    const raw = JSON.parse(settings.get(INTEROP_LEADER_SETTING) ?? "null");
    if (raw && raw.slot === leader && typeof raw.since === "number") leaderSince = raw.since;
  } catch {
    // Unreadable record: treat the lead as starting now.
  }
  if (leader && leaderSince == null) {
    leaderSince = now.getTime();
    await setSiteSetting(INTEROP_LEADER_SETTING, JSON.stringify({ slot: leader, since: leaderSince }));
  }

  const slot = resolveCircleSlot({ pinned, leader, leaderSince, applied, nowMs: now.getTime() });
  return { slot, pinned, leader, leaderSince, applied, counts, paused: isPausedValue(settings.get(INTEROP_PAUSED_SETTING)) };
}

export function circleWhen(start: Date): string {
  const date = start.toLocaleDateString("en-US", {
    weekday: "long", month: "long", day: "numeric", timeZone: SESSION_TIME_ZONE,
  });
  const time = start.toLocaleTimeString("en-US", {
    hour: "numeric", minute: "2-digit", timeZone: SESSION_TIME_ZONE,
  });
  return `${date} at ${time} ${zoneName(start, SESSION_TIME_ZONE)}`;
}

function circleEmailShell(heading: string, bodyHtml: string, footerHtml: string): string {
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
    <div class="rc-banner" bgcolor="#1a472a" style="background-color:#1a472a;padding:30px 20px;text-align:center;border-radius:8px 8px 0 0;">
      <h1 class="rc-banner-title" style="color:#ffffff;margin:0;font-size:22px;">ReGen Civics</h1>
      <p class="rc-banner-eyebrow" style="color:#ffffff;margin:6px 0 0 0;font-size:13px;">${INTEROP_CIRCLE_TITLE}</p>
    </div>
    <div style="padding:30px 24px;background:#fff;border:1px solid #e0e0e0;border-top:none;">
      <h2 style="color:#1a472a;margin:0 0 10px 0;">${heading}</h2>
      ${bodyHtml}
      <a href="${APP_BASE_URL}/interop-sessions" style="display:inline-block;background:#1a472a;color:#ffffff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:15px;border:2px solid #ffffff;margin-top:8px;">Circle page and time vote</a>
    </div>
    <div style="background:#f0f7f0;padding:16px 24px;text-align:center;border-radius:0 0 8px 8px;border:1px solid #e0e0e0;border-top:none;">
      <p style="color:#888;font-size:12px;margin:0;">${footerHtml}</p>
    </div>
  </div>`;
}

/**
 * Leaving the Circle, as a link in the footer of its own mail.
 *
 * Carries a signed token rather than the address in the query string. The
 * older shape (?unsubscribe=<id>&email=<address>) let anyone who could guess
 * an address cancel that person's sign-ups, and put the address itself into
 * browser history, referrers and server logs. The token proves the caller read
 * mail sent to that address, and proves nothing else.
 */
export async function unsubscribeLink(email: string, from?: Date): Promise<string> {
  const token = await buildPrefsToken(email, from);
  return `${APP_BASE_URL}/interop-sessions?leave=${encodeURIComponent(token)}`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Future, non-cancelled Circle rows, soonest first. */
export async function upcomingCircleRows(database: Db, now: Date) {
  return database
    .select()
    .from(events)
    .where(and(eq(events.season, INTEROP_CIRCLE_SEASON), gt(events.startTime, now)))
    .orderBy(asc(events.startTime));
}

async function ensureReminderConfig(database: Db, eventId: number): Promise<void> {
  await database
    .insert(eventAutoReminders)
    .values({
      eventId,
      enabled: 1,
      audienceMode: "custom",
      audienceConfig: { includeEventSignups: true },
      offsetsJson: INTEROP_REMINDER_OFFSETS,
    })
    .onDuplicateKeyUpdate({ set: { eventId: sql`eventId` } });
}

/** The latest Circle row that has any sign-up history: a new week copies its people from it. */
async function latestSignupRowId(database: Db, excludeIds: number[] = []): Promise<number | null> {
  const [latest] = await database
    .select({ eventId: eventSignups.eventId })
    .from(eventSignups)
    .innerJoin(events, eq(events.id, eventSignups.eventId))
    .where(and(
      eq(events.season, INTEROP_CIRCLE_SEASON),
      excludeIds.length ? sql`${events.id} NOT IN (${sql.join(excludeIds.map((id) => sql`${id}`), sql`, `)})` : sql`1=1`,
    ))
    .orderBy(desc(events.startTime))
    .limit(1);
  return latest?.eventId ?? null;
}

/**
 * Every row that decides who is in the Circle: the weeks still ahead,
 * cancelled ones included, and the last week anyone signed up for. On a long
 * break that last week is behind us and is the only one left, and the first
 * week back copies its people from it. Joining or leaving during a break has
 * to reach it, or it changes nothing.
 */
export async function circleRosterIds(database: Db, now: Date): Promise<number[]> {
  const ids = (await upcomingCircleRows(database, now)).map((r) => r.id);
  const latest = await latestSignupRowId(database);
  return latest == null || ids.includes(latest) ? ids : [...ids, latest];
}

/** Active sign-ups on the latest Circle row that has any sign-up history. */
async function currentMembers(database: Db, excludeIds: number[]) {
  const latest = await latestSignupRowId(database, excludeIds);
  if (latest == null) return [];
  return database
    .select({ email: eventSignups.email, name: eventSignups.name, since: eventSignups.createdAt })
    .from(eventSignups)
    .where(and(
      eq(eventSignups.eventId, latest),
      eq(eventSignups.signupType, "reminder"),
      isNull(eventSignups.cancelledAt),
    ));
}

/**
 * Add (or re-activate) these people on these Circle rows. `since` is when they
 * joined, for the site's own copies to a new week: a copy is no new choice, and
 * must not undo turning reminders off (resolveAutoReminderRecipients).
 */
export async function addCircleSignups(
  database: Db,
  eventIds: number[],
  people: Array<{ email: string; name: string | null; since?: Date }>,
): Promise<void> {
  for (const eventId of eventIds) {
    for (const p of people) {
      await database
        .insert(eventSignups)
        .values({ eventId, email: p.email, name: p.name, signupType: "reminder", createdAt: p.since ?? new Date() })
        .onDuplicateKeyUpdate({ set: { cancelledAt: null, signupType: "reminder", ...(p.since ? {} : { createdAt: new Date() }) } });
    }
  }
}

export type CircleSyncResult = {
  slot: InteropSlotKey;
  inserted: number;
  moved: number;
  notified: number;
  /** Second live rows in one week, cancelled this run. */
  deduplicated: number;
  /** Set when the Circle is paused: this run only cancelled weeks. */
  paused?: boolean;
  cancelled?: number;
};

let running: Promise<CircleSyncResult | null> | null = null;
let queued: Promise<CircleSyncResult | null> | null = null;
let lastRunMs = 0;
const MIN_INTERVAL_MS = 60_000;

/**
 * Run the sync. Page loads (events.list, the Circle page) pass nothing and get
 * at most one run a minute per process, which they start and don't wait for.
 * Admin actions, the reminder timer and a vote that moves the time pass force.
 *
 * One server at a time: a moved session emails everyone signed up, and two
 * servers reading the old time would both write. A forced run waits its turn
 * and then reads the new state: one already going may have read the votes
 * before the change that asked for this one. A page load waits for nobody
 * else's run: with one going here, or on another server, it gets null and reads
 * the rows as they are.
 */
export function syncInteropCircle(opts: { force?: boolean; now?: Date } = {}): Promise<CircleSyncResult | null> {
  const now = opts.now ?? new Date();
  if (!opts.force && (running || now.getTime() - lastRunMs < MIN_INTERVAL_MS)) return Promise.resolve(null);
  if (running) {
    return (queued ??= running.then(() => {
      queued = null;
      return syncInteropCircle(opts);
    }));
  }
  lastRunMs = now.getTime();
  running = withJobLock("interop-circle", () => runSync(now), { waitSeconds: opts.force ? 10 : 0 })
    .then((run) => (run.ran ? run.value : null))
    .catch((err) => {
      console.error("[interopCircle] sync failed:", err);
      return null;
    })
    .finally(() => { running = null; });
  return running;
}

/** True while an admin has the Circle on a break (INTEROP_PAUSED_SETTING). */
export async function isCirclePaused(): Promise<boolean> {
  return isPausedValue(await getSiteSetting(INTEROP_PAUSED_SETTING));
}

/**
 * Paused: cancel every upcoming week, admin-edited ones included, and turn
 * off their reminders. Cancelled rather than deleted, so the calendar feed
 * tells each subscribed calendar to drop the session, and the sign-ups stay
 * put for when the Circle comes back.
 */
async function cancelUpcoming(database: Db, now: Date): Promise<number> {
  const live = (await upcomingCircleRows(database, now)).filter((r) => r.status !== "cancelled");
  if (!live.length) return 0;
  const ids = live.map((r) => r.id);
  await database.update(events).set({ status: "cancelled" }).where(inArray(events.id, ids));
  await database.update(eventAutoReminders).set({ enabled: 0 }).where(inArray(eventAutoReminders.eventId, ids));
  return ids.length;
}

/**
 * Coming back from a break: reopen the upcoming cancelled weeks an admin did
 * not edit, reminders and all. A week that ends up with two live rows is
 * cancelled again by the sync's duplicate check.
 */
export async function reopenCancelledWeeks(database: Db, now: Date = new Date()): Promise<number> {
  const rows = (await upcomingCircleRows(database, now)).filter((r) => r.status === "cancelled" && !r.manualOverride);
  if (!rows.length) return 0;
  const ids = rows.map((r) => r.id);
  await database.update(events).set({ status: "upcoming" }).where(inArray(events.id, ids));
  await database.update(eventAutoReminders).set({ enabled: 1 }).where(inArray(eventAutoReminders.eventId, ids));
  return ids.length;
}

/** Where the letter about the Circle's return stands: unsent, or on its way to the last of the members. */
async function returnLetterStage(now: Date): Promise<{ waiting: boolean; goingOut: boolean }> {
  const settings = await getSiteSettings([INTEROP_RETURN_SETTING, INTEROP_RETURN_LETTER_SETTING]);
  const letter = parseReturnLetterState(settings.get(INTEROP_RETURN_LETTER_SETTING));
  return { waiting: returnLetterWaiting(parseSeasonReturn(settings.get(INTEROP_RETURN_SETTING)), letter), goingOut: letterGoingOut(letter, now) };
}

async function runSync(now: Date): Promise<CircleSyncResult | null> {
  const database = await getDb();
  if (!database) return null;

  if (await isCirclePaused()) {
    const cancelled = await cancelUpcoming(database, now);
    const applied = slotOrNull(await getSiteSetting(INTEROP_APPLIED_SETTING));
    return { slot: applied ?? INTEROP_SLOT_KEYS[0], inserted: 0, moved: 0, notified: 0, deduplicated: 0, paused: true, cancelled };
  }

  const [state, letter] = await Promise.all([resolveCircleState(database, now), returnLetterStage(now)]);
  // Its dates stay as they are until the last member has read them.
  if (letter.goingOut) return { slot: state.applied ?? state.slot, inserted: 0, moved: 0, notified: 0, deduplicated: 0 };
  // At the hour an admin offers it, as the page and the letter say.
  const slot = interopSlot(state.slot, parseOfferedSlots(await getSiteSetting(INTEROP_SLOTS_SETTING)));
  if (state.applied !== state.slot) await setSiteSetting(INTEROP_APPLIED_SETTING, state.slot);

  const existing = await upcomingCircleRows(database, now);
  const byWeek = new Map<string, (typeof existing)[number]>();
  const extras: (typeof existing)[number][] = [];
  for (const row of existing) {
    const key = circleWeekKey(new Date(row.startTime));
    const kept = byWeek.get(key);
    if (!kept) byWeek.set(key, row);
    // A live row beats a cancelled one, so a week an admin cancelled and the
    // sync refilled keeps the live session.
    else if (kept.status === "cancelled" && row.status !== "cancelled") {
      byWeek.set(key, row);
      extras.push(kept);
    } else extras.push(row);
  }

  // A second live row in one week is a duplicate: two syncs racing at insert
  // (two processes, each with its own `running` guard) left one in production,
  // a Thursday copy that never moved when the vote went to Wednesday, because
  // nothing past the first row of a week was ever looked at. Cancel it, so the
  // feed tells every subscribed calendar to drop it, and stop its reminders.
  // Rows an admin edited stay, as everywhere else in this sync.
  const duplicateIds = extras
    .filter((r) => r.status !== "cancelled" && !r.manualOverride)
    .map((r) => r.id);
  if (duplicateIds.length) {
    await database.update(events).set({ status: "cancelled" }).where(inArray(events.id, duplicateIds));
    await database
      .update(eventAutoReminders)
      .set({ enabled: 0 })
      .where(inArray(eventAutoReminders.eventId, duplicateIds));
  }

  const freezeUntil = now.getTime() + INTEROP_FREEZE_HOURS * 3_600_000;
  const insertedIds: number[] = [];
  const movedIds: number[] = [];

  // Every week that should hold a Circle: the next INTEROP_CIRCLE_WEEKS_AHEAD,
  // plus any week that already has a future row, so a row past the horizon
  // (left there by a longer horizon or an earlier slot) moves in the same run
  // as the rest instead of triggering a second notice later.
  const horizonWeeks = new Set(
    upcomingSlotStarts(slot, now, INTEROP_CIRCLE_WEEKS_AHEAD).map((d) => circleWeekKey(d)),
  );
  const weeks = [...new Set([...horizonWeeks, ...byWeek.keys()])].sort();

  for (const week of weeks) {
    const start = slotStartInWeek(slot, week);
    const end = new Date(start.getTime() + INTEROP_CIRCLE_MINUTES * 60_000);
    const timezone = zoneName(start, SESSION_TIME_ZONE);
    const row = byWeek.get(week);

    if (!row) {
      // Never add a session at short notice, e.g. when the slot moves to a
      // later day of the current week. Next week's row covers it.
      if (!horizonWeeks.has(week) || start.getTime() <= freezeUntil) continue;
      const result = await database.insert(events).values({
        title: INTEROP_CIRCLE_TITLE,
        description: INTEROP_CIRCLE_DESCRIPTION,
        type: "special",
        startTime: start,
        endTime: end,
        timezone,
        season: INTEROP_CIRCLE_SEASON,
        status: "upcoming",
      });
      const id = Number((result as any)[0]?.insertId ?? (result as any).insertId);
      if (Number.isInteger(id) && id > 0) {
        insertedIds.push(id);
        await ensureReminderConfig(database, id);
      }
      continue;
    }

    await ensureReminderConfig(database, row.id);
    if (row.manualOverride || row.status === "cancelled") continue;
    const rowStart = new Date(row.startTime).getTime();
    if (rowStart === start.getTime()) continue;
    // Frozen: too close to move. Also never move a row into the past or into
    // the freeze window.
    if (rowStart <= freezeUntil || start.getTime() <= freezeUntil) continue;

    await database
      .update(events)
      .set({ startTime: start, endTime: end, timezone })
      .where(eq(events.id, row.id));
    movedIds.push(row.id);
  }

  if (insertedIds.length) {
    const members = await currentMembers(database, insertedIds);
    if (members.length) await addCircleSignups(database, insertedIds, members);
  }

  // Back from a break and nobody told yet: the letter about it names the time as
  // it stands when an admin sends it, so a move before that writes to nobody,
  // unless a reminder, or a letter about an earlier return, has already given
  // someone the old time.
  const tell = movedIds.length > 0 && (!letter.waiting || (await letterReaders(database, "interop_circle")).length > 0 || (await anyoneReminded(database, movedIds)));
  const notified = tell ? await notifyMove(database, movedIds, slot.label, now) : 0;
  return {
    slot: state.slot,
    inserted: insertedIds.length,
    moved: movedIds.length,
    notified,
    deduplicated: duplicateIds.length,
  };
}

/** One email per person signed up for any moved session, naming the new time. */
async function notifyMove(database: Db, movedIds: number[], slotLabel: string, now: Date): Promise<number> {
  // The full list of what is coming, moved or not, so a session that stayed
  // put inside the freeze window is not a surprise.
  const upcoming = (await upcomingCircleRows(database, now)).filter((r) => r.status !== "cancelled");
  const first = upcoming[0];
  if (!first) return 0;

  const signups = await database
    .select({ email: eventSignups.email, name: eventSignups.name })
    .from(eventSignups)
    .where(and(
      inArray(eventSignups.eventId, movedIds),
      eq(eventSignups.signupType, "reminder"),
      isNull(eventSignups.cancelledAt),
    ));
  const people = new Map<string, string | null>();
  for (const s of signups) if (!people.has(s.email.toLowerCase())) people.set(s.email.toLowerCase(), s.name);

  const whenList = upcoming.map((m) => `<li>${circleWhen(new Date(m.startTime))}</li>`).join("");
  let sent = 0;
  for (const [email, name] of people) {
    const hello = name ? `<p style="color:#444;line-height:1.7;">Hi ${escapeHtml(name)},</p>` : "";
    const html = circleEmailShell(
      `The Circle now meets ${slotLabel}`,
      `${hello}<p style="color:#444;line-height:1.7;">The group's time vote moved, so the Interoperability Circle moves with it. Your upcoming sessions are now:</p>
       <ul style="color:#444;line-height:1.7;">${whenList}</ul>
       <p style="color:#444;line-height:1.7;">If you subscribed to the calendar feed, your calendar updates on its own. Reminders still arrive the day before and an hour before.</p>`,
      `You are signed up for the ${INTEROP_CIRCLE_TITLE}. <a href="${await unsubscribeLink(email)}" style="color:#999;">Leave the Circle</a>`,
    );
    try {
      const result = await sendEmail({ to: [email], subject: `The Interoperability Circle moved to ${slotLabel}`, html, template: "interop_circle_moved" });
      if (providerAccepted(result)) sent += 1;
    } catch (err) {
      console.error("[interopCircle] move notice failed:", err);
    }
  }
  return sent;
}

/** The welcome email for someone who just joined. */
export async function sendCircleWelcome(opts: { email: string; name: string | null; nextId: number; nextStart: Date; slotLabel: string }) {
  const hello = opts.name ? `<p style="color:#444;line-height:1.7;">Hi ${escapeHtml(opts.name)},</p>` : "";
  const html = circleEmailShell(
    "You are signed up for the Circle",
    `${hello}<p style="color:#444;line-height:1.7;">Right now the Circle meets ${opts.slotLabel}. Your first session is ${circleWhen(opts.nextStart)}.</p>
     <p style="color:#444;line-height:1.7;">You will get a reminder the day before and an hour before each week, and a recap after each session. If the group's vote moves the time, we email you the new one.</p>
     <p style="color:#444;line-height:1.7;">Bring a link to your repo, a sentence or two on what your tool does and who it serves, and the bot or agent you would put to work.</p>
     <p style="color:#444;line-height:1.7;"><a href="${APP_BASE_URL}/calendar/interop-circle.ics" style="color:#1a472a;">Subscribe to the Circle calendar</a> and it keeps itself up to date.</p>
     <p style="color:#444;line-height:1.7;">Want a profile too? <a href="${APP_BASE_URL}/interop-sessions#join" style="color:#1a472a;">Create one on ReGen Civics</a>. Profiles will soon run on the shared infrastructure the Circle is building.</p>`,
    `You signed up for the ${INTEROP_CIRCLE_TITLE}. <a href="${await unsubscribeLink(opts.email)}" style="color:#999;">Leave the Circle</a>`,
  );
  await sendEmail({ to: [opts.email], subject: "You are signed up for the Interoperability Circle", html, template: "interop_circle_welcome" });
}

/**
 * Everyone signed up for the Circle, one row per address. Read from the weeks
 * still ahead, cancelled ones included, and the last week anyone signed up
 * for: on a long break that is the only one left, and reading just the weeks
 * ahead said the Circle had nobody in it.
 */
export async function circleMembers(database: Db, now: Date = new Date()) {
  const ids = await circleRosterIds(database, now);
  if (!ids.length) return [];
  const rows = await database
    .select({ email: eventSignups.email, name: eventSignups.name })
    .from(eventSignups)
    .where(and(inArray(eventSignups.eventId, ids), eq(eventSignups.signupType, "reminder"), isNull(eventSignups.cancelledAt)));
  const people = new Map<string, { email: string; name: string | null }>();
  for (const r of rows) {
    const key = r.email.toLowerCase();
    if (!people.has(key) || (!people.get(key)!.name && r.name)) people.set(key, { email: r.email, name: r.name });
  }
  return [...people.values()];
}

/** The "we are taking a break" email, one per person signed up. */
export async function sendCirclePauseNotice(opts: { email: string; name: string | null }) {
  const hello = opts.name ? `<p style="color:#444;line-height:1.7;">Hi ${escapeHtml(opts.name)},</p>` : "";
  const html = circleEmailShell(
    "The Circle is taking a break",
    `${hello}<p style="color:#444;line-height:1.7;">We are pausing the Interoperability Circle calls for now, and we will pick them up again in a few more weeks.</p>
     <p style="color:#444;line-height:1.7;">The upcoming sessions are cancelled, so no reminders will arrive. If you added the Circle calendar, the sessions drop off it on their own.</p>
     <p style="color:#444;line-height:1.7;">You stay signed up. When we have the capacity to hold these sessions in an effective and generative way, we will email you first with the new time.</p>
     <p style="color:#444;line-height:1.7;">Thank you for showing up for this work.</p>`,
    `You are signed up for the ${INTEROP_CIRCLE_TITLE}. <a href="${await unsubscribeLink(opts.email)}" style="color:#999;">Leave the Circle</a>`,
  );
  return sendEmail({ to: [opts.email], subject: "The Interoperability Circle is taking a break", html, template: "interop_circle_paused" });
}

/** Leave: cancel this person on every row a coming week could carry them from. */
export async function leaveCircle(database: Db, email: string, now: Date = new Date()): Promise<void> {
  const ids = await circleRosterIds(database, now);
  if (!ids.length) return;
  await database
    .update(eventSignups)
    .set({ cancelledAt: now })
    .where(and(
      inArray(eventSignups.eventId, ids),
      eq(eventSignups.email, email),
    ));
}

