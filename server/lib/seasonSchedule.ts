/**
 * Season Schedule: carry each Season's time vote into its episode rows.
 *
 * A Season's weekly sessions are ordinary `events` rows (type "episode",
 * season "Season 2"), so a move reaches /schedule, /events/:id, the calendar
 * feeds and the reminder job with no Season-specific copies. Which time
 * applies is decided in shared/seasonSchedule.ts; this file reads the vote and
 * the settings, applies those rules, and writes the moves.
 *
 * What the sync does, idempotently, for every Season with a session ahead (ADR-65):
 *   1. Works out the Season's time: the admin pin; else, once the vote is
 *      steering, the leader after it has held the lead for a day; else the
 *      time last applied; else the opening time.
 *   2. Records that time as applied, and records when the current leader took
 *      the lead, so the settle rule has a clock to read.
 *   3. Moves upcoming episode rows onto it (planSeasonMoves: never inside the
 *      72-hour freeze, never a row an admin edited, cancelled, live or done).
 *   4. Before each move, marks the reminder offsets already due at the new time
 *      as handled, so the reminder job does not send "In 7 days" to a session
 *      five days out. Later reminders go out on time, carrying the new time.
 *   5. Emails everyone the sessions' reminders go to, once, with the new time
 *      and the sessions ahead, the way the Circle tells its members. The notice
 *      is saved before the first one goes, and later runs finish it.
 *
 * Calendar subscribers get the move through the feed, since the update bumps
 * updatedAt and so the ICS SEQUENCE.
 *
 * syncCatalogEvents keeps the Season 2 titles and descriptions in line with the
 * curriculum and leaves the times to this file.
 */
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import {
  eventAutoReminderSends,
  eventAutoReminders,
  events,
  seasonFeedback,
  seasonScheduleVotes,
} from "../../drizzle/schema";
import { getDb, setSiteSetting } from "../db";
import { getSiteSettings, lockSetting, saveSetting, type Tx } from "./siteSettings";
import { APP_BASE_URL } from "../_core/email";
import { addressKey, carryOn, givenBack, lettersLogged, neverArrives, wasTaken } from "./carriedLetter";
import { withJobLock, type JobLock } from "./jobLock";
import { communityTopicForAudience, resolveAutoReminderRecipients } from "../jobs/eventReminders";
import { emailsBlockingTopic, managePreferencesUrl } from "./emailPrefs";
import { SEASON_NOTICE_TEMPLATE, anyoneReminded, letterReaders } from "./returnLetterLog";
import { SESSION_TIME_ZONE, sessionWhen, zoneName } from "@shared/sessionClock";
import { liveSeriesOf } from "@shared/livePause";
import { seasonProgress, takesTimeVotes, type SeasonPhase } from "@shared/seasonProgress";
import {
  LETTER_TRIES_MS,
  addTold,
  changedWeeks,
  movedByHand,
  newLetterId,
  parseReturnLetterState,
  parseSeasonReturn,
  parseToldDates,
  letterGoingOut,
  returnLetterWaiting,
  withNewDates,
  type ReturnLetterState,
  type SeasonReturn,
  type ToldDates,
} from "@shared/seasonReturn";
import { isSeriesPaused } from "./livePause";
import { isAlwaysIncluded } from "./reminderAlwaysInclude";
import {
  ALWAYS_INCLUDED_FOOTER_TEXT,
  ALWAYS_INCLUDED_STOP_PATH,
  mergeRecipients,
  parseOffsetMinutes,
} from "@shared/eventAutoReminders";
import { newsletterLegalFooterHtml } from "@shared/letterHtml";
import {
  ACTIVE_SEASON,
  SEASON_FACILITATION_MAX,
  SEASON_SCHEDULES,
  SEASON_TOPIC_MAX,
  cleanNoteText,
  isSeasonSlotKey,
  nextSessionWeek,
  overdueOffsets,
  parseInstant,
  parseLeaderRecord,
  parseOfferedTimes,
  parseSlotTime,
  parseToggle,
  planSeasonMoves,
  resolveSeasonSlot,
  seasonConfig,
  seasonLeader,
  seasonNames,
  SEASON_FREEZE_HOURS,
  seasonSettingKey,
  seasonSlot,
  serializeSlotTime,
  tallySeasonVotes,
  type SeasonScheduleConfig,
  type SeasonSlot,
  type SeasonSlotKey,
  type SeasonSlotTime,
  type SeasonTally,
} from "@shared/seasonSchedule";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** How many vote rows a tally reads. A cohort is tens of people; this is headroom. */
const VOTE_READ_LIMIT = 2000;

/** Trim and bound. The router passes the stricter public cleaner for anything it shows. */
function plain(raw: string | null | undefined): string | null {
  return typeof raw === "string" && raw.trim() ? raw.trim().slice(0, 80) : null;
}

export async function readSeasonVotes(database: Db, season: string) {
  return database
    .select({
      slots: seasonScheduleVotes.slots,
      displayName: seasonScheduleVotes.displayName,
      projectName: seasonScheduleVotes.projectName,
      projectUrl: seasonScheduleVotes.projectUrl,
      userId: seasonScheduleVotes.userId,
    })
    .from(seasonScheduleVotes)
    .where(eq(seasonScheduleVotes.season, season))
    .orderBy(asc(seasonScheduleVotes.createdAt))
    .limit(VOTE_READ_LIMIT);
}

export type SeasonVotes = Awaited<ReturnType<typeof readSeasonVotes>>;

export type SeasonState = {
  season: string;
  name: string;
  /** The Season's rules, with the new dates of any week that came back after a pause. */
  config: SeasonScheduleConfig;
  /** The last time the Season came back, if it has. */
  back: SeasonReturn | null;
  /** The letter about it, once an admin has sent one. */
  returnLetter: ReturnLetterState | null;
  /** The dates in each letter and notice so far. */
  told: ToldDates[];
  /** The last notice of a new time. */
  notice: SeasonNotice | null;
  /** The time an admin set by hand; null while the vote or a pin decides. */
  held: SeasonSlotTime | null;
  /** By hand or by a pin: the vote moves nothing, so no page asks for one. */
  setByHand: boolean;
  /** The time the vote gives (or the pin), whatever an admin set by hand. */
  voted: SeasonSlot;
  offered: SeasonSlot[];
  tally: SeasonTally;
  /** The raw vote rows (no voter keys), for the register. Never returned to the public as-is. */
  votes: SeasonVotes;
  leader: SeasonSlotKey | null;
  /** When the current leader took the lead, ms since epoch. */
  leaderSince: number | null;
  pinned: SeasonSlotKey | null;
  applied: SeasonSlotTime | null;
  /** When the vote decides the next session and starts steering the schedule. */
  followsFrom: Date;
  /** Whether it is steering yet. */
  following: boolean;
  /** When the first decision was made and announced; null until then. */
  decidedAt: Date | null;
  scheduled: SeasonSlot;
  /** Whether the page asks projects who missed Selection Day for their video. */
  selectionVideos: boolean;
};

/**
 * Read the vote and the settings, record a new leader, and say which time the
 * Season follows now. Like the Circle's resolveCircleState, this writes the
 * leader record as it reads, so the settle rule always has a start to count from.
 */
export async function resolveSeasonState(
  database: Db,
  config: SeasonScheduleConfig,
  now: Date,
  clean: (raw: string | null | undefined) => string | null = plain,
): Promise<SeasonState> {
  const names = [
    "offered", "follows_from", "pinned", "applied", "leader", "decided", "selection_videos", "held", "return", "return_letter", "told", "notice",
  ] as const;
  const [settings, rows] = await Promise.all([
    getSiteSettings(names.map((name) => seasonSettingKey(config.season, name))),
    readSeasonVotes(database, config.season).catch((err: unknown): SeasonVotes => {
      // The page keeps its shape on a database hiccup: no hands, no error.
      console.error("[seasonSchedule] vote read failed:", err);
      return [];
    }),
  ]);
  const [offeredRaw, followsRaw, pinnedRaw, appliedRaw, leaderRaw, decidedRaw, videosRaw, heldRaw, backRaw, letterRaw, toldRaw, noticeRaw] = names.map(
    (name) => settings.get(seasonSettingKey(config.season, name)) ?? null,
  );
  const offered = parseOfferedTimes(offeredRaw, config.offered);
  const followsFrom = parseInstant(followsRaw, config.followsFrom);
  const following = now.getTime() >= followsFrom.getTime();
  const decided = decidedRaw ? new Date(decidedRaw) : null;
  const decidedAt = decided && Number.isFinite(decided.getTime()) ? decided : null;
  const pinned = isSeasonSlotKey(pinnedRaw) ? pinnedRaw : null;
  const applied = parseSlotTime(appliedRaw);
  const held = parseSlotTime(heldRaw);
  const back = parseSeasonReturn(backRaw);

  const tally = tallySeasonVotes(rows, offered, clean);
  const leader = seasonLeader(tally.counts, offered, (applied ?? config.opening).key);

  const record = parseLeaderRecord(leaderRaw);
  let leaderSince = record && record.slot === leader ? record.since : null;
  if (leader && leaderSince == null) {
    leaderSince = now.getTime();
    await setSiteSetting(seasonSettingKey(config.season, "leader"), JSON.stringify({ slot: leader, since: leaderSince }));
  }

  const rules = {
    pinned,
    leader,
    leaderSince,
    following,
    followsFromMs: followsFrom.getTime(),
    applied,
    opening: config.opening,
    offered,
    nowMs: now.getTime(),
  };
  const slot = resolveSeasonSlot({ ...rules, held });
  const voted = resolveSeasonSlot(rules);
  return {
    season: config.season,
    name: config.name,
    config: withNewDates(config, back?.weeks),
    back,
    returnLetter: parseReturnLetterState(letterRaw),
    told: parseToldDates(toldRaw),
    notice: parseSeasonNotice(noticeRaw),
    held,
    setByHand: held != null || (pinned != null && offered.some((o) => o.key === pinned)),
    voted: seasonSlot(voted.key, voted.hourPT),
    offered,
    tally,
    votes: rows,
    leader,
    leaderSince,
    pinned,
    applied,
    followsFrom,
    following,
    decidedAt,
    scheduled: seasonSlot(slot.key, slot.hourPT),
    selectionVideos: parseToggle(videosRaw, config.selectionVideos),
  };
}

// ─── Feedback ────────────────────────────────────────────────────────────────

/** A note as it may be stored: shared notes are public text, so hidden characters go too. */
function note(raw: string | null | undefined, max: number): string | null {
  return cleanNoteText(raw, max);
}

/**
 * File a note for the organizers against the next session that has not
 * started. Returns the week it was filed under, or null when no session is
 * ahead (the note is still kept, with no week).
 */
export async function recordSeasonFeedback(
  database: Db,
  config: SeasonScheduleConfig,
  input: {
    topic?: string | null;
    facilitation?: string | null;
    displayName: string | null;
    projectName: string | null;
    /** The writer's choice: show it on the page for the cohort, or keep it with the organizers. */
    isPublic?: boolean;
  },
  now: Date,
): Promise<{ week: number | null }> {
  const topic = note(input.topic, SEASON_TOPIC_MAX);
  const facilitation = note(input.facilitation, SEASON_FACILITATION_MAX);
  if (!topic && !facilitation) return { week: null };
  const rows = await seasonEpisodeRows(database, config.season);
  const week = nextSessionWeek(
    rows.map((r) => ({ week: r.week, start: new Date(r.startTime), status: r.status })),
    now,
  );
  await database.insert(seasonFeedback).values({
    season: config.season,
    week,
    displayName: input.displayName,
    projectName: input.projectName,
    topic,
    facilitation,
    isPublic: input.isPublic ? 1 : 0,
  });
  return { week };
}

/** Every note for a Season, newest first. Admin only. */
export async function seasonFeedbackRows(database: Db, season: string, limit = 500) {
  return database
    .select({
      id: seasonFeedback.id,
      week: seasonFeedback.week,
      displayName: seasonFeedback.displayName,
      projectName: seasonFeedback.projectName,
      topic: seasonFeedback.topic,
      facilitation: seasonFeedback.facilitation,
      isPublic: seasonFeedback.isPublic,
      createdAt: seasonFeedback.createdAt,
    })
    .from(seasonFeedback)
    .where(eq(seasonFeedback.season, season))
    .orderBy(desc(seasonFeedback.createdAt))
    .limit(limit);
}

/**
 * The notes their writers chose to share, newest first: the cohort's shared
 * agenda. Text and the signature they chose; no id, nothing else.
 */
export async function seasonPublicNotes(database: Db, season: string, limit = 60) {
  return database
    .select({
      week: seasonFeedback.week,
      displayName: seasonFeedback.displayName,
      projectName: seasonFeedback.projectName,
      topic: seasonFeedback.topic,
      facilitation: seasonFeedback.facilitation,
      createdAt: seasonFeedback.createdAt,
    })
    .from(seasonFeedback)
    .where(and(eq(seasonFeedback.season, season), eq(seasonFeedback.isPublic, 1)))
    .orderBy(desc(seasonFeedback.createdAt))
    .limit(limit);
}

/** Admin: take a public note down, or put it back up. */
export async function setSeasonNotePublic(database: Db, season: string, id: number, isPublic: boolean): Promise<void> {
  await database
    .update(seasonFeedback)
    .set({ isPublic: isPublic ? 1 : 0 })
    .where(and(eq(seasonFeedback.season, season), eq(seasonFeedback.id, id)));
}

/** How many notes are in for one week, shared or not. A count only. */
export async function seasonFeedbackCount(database: Db, season: string, week: number): Promise<number> {
  const [row] = await database
    .select({ n: sql<number>`count(*)` })
    .from(seasonFeedback)
    .where(and(eq(seasonFeedback.season, season), eq(seasonFeedback.week, week)));
  return Number(row?.n ?? 0);
}

/** Every episode row of a Season, week order. */
export async function seasonEpisodeRows(database: Db | Tx, season: string) {
  return database
    .select({
      id: events.id,
      week: events.episodeNumber,
      title: events.title,
      startTime: events.startTime,
      endTime: events.endTime,
      status: events.status,
      manualOverride: events.manualOverride,
    })
    .from(events)
    .where(and(eq(events.season, season), eq(events.type, "episode")))
    .orderBy(asc(events.episodeNumber));
}

/**
 * Where a Season stands, from its session rows and the pause switch
 * (shared/seasonProgress.ts). The planned dates have no say: they go by
 * whether or not the weeks meet.
 */
export async function seasonStanding(database: Db, config: SeasonScheduleConfig, now: Date) {
  const series = liveSeriesOf({ season: config.season, type: "episode" });
  const [held, pinned, offered] = (["held", "pinned", "offered"] as const).map((part) => seasonSettingKey(config.season, part));
  const [rows, paused, settings] = await Promise.all([
    seasonEpisodeRows(database, config.season),
    series ? isSeriesPaused(series) : false,
    getSiteSettings([held, pinned, offered]),
  ]);
  const setByHand = parseSlotTime(settings.get(held)) != null
    || parseOfferedTimes(settings.get(offered), config.offered).some((o) => o.key === settings.get(pinned));
  const progress = seasonProgress({
    rows: rows.map((r) => ({
      week: r.week,
      start: new Date(r.startTime),
      end: r.endTime ? new Date(r.endTime) : null,
      status: r.status,
    })),
    paused,
    now,
    total: config.weeks.length,
  });
  const { next } = progress;
  const title = rows.find((r) => new Date(r.startTime).getTime() === next?.start.getTime())?.title ?? "";
  return { ...progress, next: next && { ...next, title }, setByHand };
}

/**
 * The active Season's phase, for a letter that has other things to say too.
 * "unknown" when it cannot be read: the letter still goes, and says less.
 */
export async function activeSeasonPhase(now: Date = new Date()): Promise<SeasonPhase> {
  try {
    const database = await getDb();
    return database ? (await seasonStanding(database, SEASON_SCHEDULES[ACTIVE_SEASON], now)).phase : "unknown";
  } catch (err) {
    console.warn("[seasonSchedule] could not read where the Season stands:", err);
    return "unknown";
  }
}

/**
 * Whether a page or a letter may ask for a vote on the active Season's weekly
 * time. False when it cannot be read: leaving the line out costs nothing.
 */
export async function activeSeasonVoteOpen(now: Date = new Date()): Promise<boolean> {
  try {
    const database = await getDb();
    if (!database) return false;
    const { phase, setByHand } = await seasonStanding(database, SEASON_SCHEDULES[ACTIVE_SEASON], now);
    return takesTimeVotes(phase, setByHand);
  } catch (err) {
    console.warn("[seasonSchedule] could not read whether the vote is open:", err);
    return false;
  }
}

/** Mark the offsets already due at a session's new start as handled. Returns how many. */
export async function claimOverdueReminders(database: Db | Tx, eventId: number, newStart: Date, now: Date): Promise<number> {
  const [config] = await database
    .select({ offsetsJson: eventAutoReminders.offsetsJson })
    .from(eventAutoReminders)
    .where(eq(eventAutoReminders.eventId, eventId))
    .limit(1);
  if (!config) return 0;
  const due = overdueOffsets(parseOffsetMinutes(config.offsetsJson), newStart, now);
  for (const offsetMinutes of due) {
    // recipientCount 0 is the marker for "claimed by a move, never sent".
    await database
      .insert(eventAutoReminderSends)
      .values({ eventId, offsetMinutes, recipientCount: 0 })
      .onDuplicateKeyUpdate({ set: { eventId: sql`eventId` } });
  }
  return due.length;
}

export type SeasonSyncResult = {
  season: string;
  slot: SeasonSlotTime;
  moved: number;
  claimedReminders: number;
  /** Decision or move emails sent. */
  notified: number;
  /** Whether this run made the first decision. */
  decided: boolean;
};

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export { sessionWhen };

/**
 * The footer the reminders use, so a move notice explains itself the same way:
 * someone the team added to every reminder is told why and how to stop, since
 * a preferences link would do nothing for them; everyone else gets Manage
 * email preferences (ADR-55).
 */
export async function moveFooterHtml(email: string, topic: ReturnType<typeof communityTopicForAudience>, from?: Date): Promise<string> {
  if (isAlwaysIncluded(email)) {
    const stop = `${APP_BASE_URL}${ALWAYS_INCLUDED_STOP_PATH}`;
    return `<p style="color:#8a8a8a;font-size:11px;margin:16px 0 0 0;line-height:1.6;">${escapeHtml(ALWAYS_INCLUDED_FOOTER_TEXT)} <a href="${stop}" style="color:#8a8a8a;">${escapeHtml(stop.replace(/^https?:\/\//, ""))}</a>.</p>`;
  }
  return newsletterLegalFooterHtml(await managePreferencesUrl(email, { mute: topic, from }));
}

export type SeasonNoticeKind = "decided" | "moved";

/** A notice of the weekly time, as it was when the time changed: everyone reads the same one, whichever run writes to them. */
export interface SeasonNotice {
  /** Its number in email_logs, and in the list of what was told (ToldDates). */
  id: number;
  kind: SeasonNoticeKind;
  label: string;
  setByHand: boolean;
  /** The sessions it is about. Whoever signed up for one of them hears. */
  eventIds: number[];
  /** Every session still to come. */
  sessions: { title: string; week: number | null; start: string }[];
  savedAt: string;
  closedAt: string | null;
  /** It closed because everyone had it. What the mail service gives back after that is sent again. */
  finished: boolean;
}

function parseSeasonNotice(raw: string | null): SeasonNotice | null {
  try {
    const v = JSON.parse(raw ?? "null") as SeasonNotice | null;
    return v && Number.isInteger(v.id) && Array.isArray(v.eventIds) && Array.isArray(v.sessions) && Number.isFinite(Date.parse(v.savedAt)) ? v : null;
  } catch {
    return null;
  }
}

function moveEmailHtml(opts: {
  kind: SeasonNoticeKind;
  name: string | null;
  seasonName: string;
  label: string;
  next: string | null;
  list: string;
  footer: string;
  /** An admin moved it. The letter used to thank the vote either way. */
  setByHand: boolean;
}): string {
  const p = 'style="color:#444;line-height:1.7;"';
  const hello = opts.name ? `<p ${p}>Hi ${escapeHtml(opts.name)},</p>` : "";
  const heading = opts.kind === "decided"
    ? `${escapeHtml(opts.seasonName)} meets ${escapeHtml(opts.label)}`
    : `${escapeHtml(opts.seasonName)} now meets ${escapeHtml(opts.label)}`;
  const lead = opts.kind === "decided"
    ? `The land projects picked the weekly time.${opts.next ? ` The next session is ${escapeHtml(opts.next)}.` : ""} Here is every session still to come:`
    : `${opts.setByHand ? "The organizers" : "The land projects' vote"} moved the weekly time. Here is every session still to come:`;
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
    <div class="rc-banner" bgcolor="#1a472a" style="background-color:#1a472a;padding:30px 20px;text-align:center;border-radius:8px 8px 0 0;">
      <h1 class="rc-banner-title" style="color:#ffffff;margin:0;font-size:22px;">ReGen Civics</h1>
      <p class="rc-banner-eyebrow" style="color:#ffffff;margin:6px 0 0 0;font-size:13px;">${escapeHtml(opts.seasonName)} Season Schedule</p>
    </div>
    <div style="padding:30px 24px;background:#fff;border:1px solid #e0e0e0;border-top:none;">
      <h2 style="color:#1a472a;margin:0 0 10px 0;">${heading}</h2>
      ${hello}
      <p ${p}>${lead}</p>
      <ul ${p}>${opts.list}</ul>
      <p ${p}>If you subscribed to the ${escapeHtml(opts.seasonName)} calendar, it already shows these times. Reminders still come before each session.</p>
      ${opts.setByHand ? "" : `<p ${p}>If your week changes, change your picks on the Season Schedule and the time moves with the group.</p>`}
      <a href="${APP_BASE_URL}/season-schedule" style="display:inline-block;background:#1a472a;color:#ffffff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:15px;border:2px solid #ffffff;margin-top:8px;">The Season Schedule</a>
      ${opts.footer}
    </div>
  </div>`;
}

/** What the notices of one Season are logged under: the name its letter uses. */
const mailSeries = (season: string) => liveSeriesOf({ season, type: "episode" }) ?? season.slice(0, 50);

/** Save a notice, before anything moves: a run that is cut short leaves it to the next one. */
async function saveNotice(state: SeasonState, notice: Omit<SeasonNotice, "id" | "savedAt" | "closedAt" | "finished">, now: Date): Promise<SeasonNotice> {
  const saved: SeasonNotice = { ...notice, id: newLetterId(state.told, now, state.back?.id), savedAt: now.toISOString(), closedAt: null, finished: false };
  const told = addTold(state.told, {
    id: saved.id, kind: "notice", returnId: state.back?.id ?? null, at: saved.savedAt, sessions: notice.sessions.map(({ week, start }) => ({ week, start })),
  });
  await setSiteSetting(seasonSettingKey(state.season, "notice"), JSON.stringify(saved));
  await setSiteSetting(seasonSettingKey(state.season, "told"), JSON.stringify(told));
  return saved;
}

/**
 * Tell the people these sessions remind what the vote decided: one email each,
 * naming the time, the next session and every session still ahead, the way
 * the Circle tells its members. "decided" is the first decision, sent even
 * when nothing moved, so a Saturday result reaches people too; "moved" is any
 * later change. The audience is the sessions' own reminder audience
 * (season2_approved for Season 2), whoever signed up for any session that
 * moved, and everyone who has had a letter about the Season's return, which
 * told them the time could move and that they would hear. Their season2 mute
 * holds.
 *
 * Whoever this run does not reach waits for the next, for a day. It used to be
 * one try: with the mail service down for that minute, or after a letter had
 * used up the hour, the rest never heard (found in review, 2026-12-23). A
 * notice whose dates have changed ends: the Admin card then offers a letter to
 * everyone who holds an old one.
 */
async function carryNotice(database: Db, config: SeasonScheduleConfig, notice: SeasonNotice | null, now: Date, lock?: Pick<JobLock, "stillHeld">): Promise<number> {
  const tooOld = !!notice && now.getTime() - Date.parse(notice.savedAt) > LETTER_TRIES_MS;
  if (!notice || (notice.closedAt && (!notice.finished || tooOld))) return 0;
  const close = async (finished = false) => {
    await setSiteSetting(seasonSettingKey(config.season, "notice"), JSON.stringify({ ...notice, closedAt: now.toISOString(), finished }));
    return 0;
  };
  const { eventIds, kind, label, setByHand } = notice;
  const series = mailSeries(config.season);
  const letter = { template: SEASON_NOTICE_TEMPLATE[kind], series, id: notice.id };
  const logged = await lettersLogged(database, series, [letter.template]);
  const mine = logged.filter((r) => r.id === notice.id);
  const cameBack = new Set(mine.filter(givenBack).map((r) => addressKey(r.email)));
  if (notice.finished && !cameBack.size) return 0;
  const rows = await seasonEpisodeRows(database, config.season);
  if (!eventIds.length || tooOld || changedWeeks(notice, rows, now).length) return close();
  const [reminder] = await database
    .select({
      eventId: eventAutoReminders.eventId,
      enabled: eventAutoReminders.enabled,
      audienceMode: eventAutoReminders.audienceMode,
      audienceConfig: eventAutoReminders.audienceConfig,
    })
    .from(eventAutoReminders)
    .where(inArray(eventAutoReminders.eventId, eventIds))
    .limit(1);
  if (!reminder || !reminder.enabled) return close();
  const reminded = await resolveAutoReminderRecipients({
    eventId: reminder.eventId,
    audienceMode: reminder.audienceMode,
    audienceConfig: reminder.audienceConfig as Parameters<typeof resolveAutoReminderRecipients>[0]["audienceConfig"],
    signupsOf: eventIds,
  });
  const topic = communityTopicForAudience(reminder.audienceMode);
  const [readers, blocked] = await Promise.all([series === "season2" ? letterReaders(database, series) : [], emailsBlockingTopic(topic)]);
  const done = new Set(mine.filter((r) => wasTaken(r) || neverArrives(r)).map((r) => addressKey(r.email)));
  const people = mergeRecipients([reminded, readers.filter((r) => !blocked.has(r.email.toLowerCase()))])
    .filter((r) => !done.has(addressKey(r.email)) && (!notice.finished || cameBack.has(addressKey(r.email))));

  const list = notice.sessions.map((s) => `<li>${escapeHtml(s.title)}: ${sessionWhen(new Date(s.start))}</li>`).join("");
  const [first] = notice.sessions;
  const next = first ? `${first.title}, ${sessionWhen(new Date(first.start))}` : null;
  const subject = kind === "decided" ? `${config.name} meets ${label}` : `${config.name} now meets ${label}`;
  const { sent, left } = await carryOn(letter, logged, {
    people,
    since: new Date(notice.savedAt),
    // No second between them, as the letter has: an admin's change waits for
    // this run. When the mail service says it is too fast, carryOn waits.
    delayMs: 0,
    goOn: async () => (!lock || (await lock.stillHeld())) && !(series === "season2" && (await isSeriesPaused("season2"))),
    write: async (person) => ({
      subject,
      html: moveEmailHtml({ kind, name: person.name ?? null, seasonName: config.name, label, next, list, footer: await moveFooterHtml(person.email, topic, new Date(notice.id * 1000)), setByHand }),
    }),
  });
  if (left) console.warn(`[seasonSchedule] ${left} of ${people.length} notices are still to go; the next run goes on`);
  else await close(true);
  return sent;
}

/**
 * One Season: record the time that applies, then move the rows that should
 * follow it. Run it under the season-schedules lock (syncSeasonSchedules).
 */
export async function syncSeason(database: Db, published: SeasonScheduleConfig, now: Date, lock?: Pick<JobLock, "stillHeld">): Promise<SeasonSyncResult> {
  const state = await resolveSeasonState(database, published, now);
  const { config, back } = state;
  const slot: SeasonSlotTime = { key: state.scheduled.key, hourPT: state.scheduled.hourPT };
  const rows = await seasonEpisodeRows(database, config.season);
  // During a pause and between dates there is nothing to move. The time is not
  // recorded as applied, so a new one is still a change once sessions have
  // dates, and everyone is told.
  if (!rows.some((r) => r.status === "upcoming" && new Date(r.startTime).getTime() > now.getTime())) {
    return { season: config.season, slot, moved: 0, claimedReminders: 0, notified: 0, decided: false };
  }
  // The letter about the new dates is on its way to the last of them. A move
  // now would make it untrue, and waits a few minutes, or a day at most.
  if (letterGoingOut(state.returnLetter, now)) {
    return { season: config.season, slot, moved: 0, claimedReminders: 0, notified: 0, decided: false };
  }
  // Email only when the Season's time really changed from one it already had.
  // A first run (nothing applied yet) or a row being put back on the time it
  // should have had is housekeeping, and the cohort hears nothing about it.
  const changed = state.applied != null && (state.applied.key !== slot.key || state.applied.hourPT !== slot.hourPT);
  // The first decision: the vote was due, and everyone was told the next
  // session depends on it, so any session that has not started may move
  // however close it is.
  const firstDecision = state.following && state.decidedAt == null;

  const moves = planSeasonMoves(
    config,
    rows.map((r) => ({
      id: r.id,
      week: r.week,
      start: new Date(r.startTime),
      status: r.status,
      manualOverride: movedByHand({ week: r.week, start: new Date(r.startTime), manualOverride: !!r.manualOverride }, back),
    })),
    slot,
    now,
    firstDecision ? 0 : SEASON_FREEZE_HOURS,
  );

  // Announced whatever the first result, so a Saturday win (nothing moves)
  // still tells everyone the next session is on. After a pause, a move writes
  // to nobody until someone holds a date: from the return letter, one about an
  // earlier return, or a reminder.
  const someoneHoldsADate = async () =>
    !returnLetterWaiting(back, state.returnLetter) || (await letterReaders(database, "season2")).length > 0 || anyoneReminded(database, moves.map((m) => m.id));
  const tell = firstDecision ? "decided" : moves.length && changed && (await someoneHoldsADate()) ? "moved" : null;
  let notice = state.notice;
  if (tell) {
    const to = new Map(moves.map((m) => [m.id, m.to]));
    const upcoming = rows.filter((r) => r.status === "upcoming");
    notice = await saveNotice(state, {
      kind: tell,
      label: state.scheduled.label,
      setByHand: state.setByHand,
      eventIds: tell === "decided" ? upcoming.map((r) => r.id) : moves.map((m) => m.id),
      sessions: upcoming
        .map((r) => ({ title: r.title, week: r.week, start: (to.get(r.id) ?? new Date(r.startTime)).toISOString() }))
        .filter((s) => Date.parse(s.start) > now.getTime()),
    }, now);
  }
  // Both recorded before anything moves or sends, so a second sync running
  // beside this one treats them as already done.
  if (!state.applied || changed) {
    await setSiteSetting(seasonSettingKey(config.season, "applied"), serializeSlotTime(slot));
  }
  if (firstDecision) await setSiteSetting(seasonSettingKey(config.season, "decided"), now.toISOString());

  let claimedReminders = 0;
  for (const move of moves) {
    // Claim first, then move: the reminder sweep never sees the new start
    // without its overdue offsets already marked.
    claimedReminders += await claimOverdueReminders(database, move.id, move.to, now);
  }
  const write = async (on: Db | Tx) => {
    for (const move of moves) {
      await on
        .update(events)
        .set({
          startTime: move.to,
          endTime: new Date(move.to.getTime() + config.minutes * 60_000),
          timezone: zoneName(move.to, SESSION_TIME_ZONE),
        })
        .where(eq(events.id, move.id));
    }
  };
  if (moves.some((m) => config.redated?.includes(m.week))) {
    // A week with a new date is "moved by hand" once it leaves the start noted
    // for it, so the two are written together or not at all.
    await database.transaction(async (tx) => {
      const key = seasonSettingKey(config.season, "return");
      const noted = parseSeasonReturn(await lockSetting(tx, key));
      await write(tx);
      if (!noted) return;
      const weeks = { ...noted.weeks };
      for (const m of moves) if (weeks[m.week]) weeks[m.week] = { ...weeks[m.week], start: m.to.toISOString() };
      await saveSetting(tx, key, JSON.stringify({ ...noted, weeks }));
    });
  } else {
    await write(database);
  }
  if (moves.length) {
    console.log(`[seasonSchedule] ${config.season}: moved ${moves.length} sessions to ${state.scheduled.label}`);
  }
  // This run's notice, or one that an earlier run did not finish.
  const notified = await carryNotice(database, config, notice, now, lock);
  if (firstDecision) console.log(`[seasonSchedule] ${config.season}: decided on ${state.scheduled.label}, ${notified} told`);
  return { season: config.season, slot, moved: moves.length, claimedReminders, notified, decided: firstDecision };
}

let running: Promise<SeasonSyncResult[]> | null = null;
let queued: Promise<SeasonSyncResult[] | null> | null = null;
let lastRunMs = 0;
const MIN_INTERVAL_MS = 60_000;

/**
 * Run the sync for every Season. Page loads (events.list, the Season Schedule)
 * pass nothing and get at most one run a minute per process, which they start
 * and don't wait for. The reminder sweep and a vote that moves the time pass force.
 *
 * One server at a time: a new time emails the whole Season, and two servers
 * reading the old one would both write. A forced run waits its turn and then
 * reads the new state: one already going may have read the votes before the
 * change that asked for this one. A page load waits for nobody else's run: with
 * one going here, or on another server, it reads the rows as they are. Null
 * means no run was started for this caller.
 */
export function syncSeasonSchedules(opts: { force?: boolean; now?: Date; season?: string } = {}): Promise<SeasonSyncResult[] | null> {
  const now = opts.now ?? new Date();
  if (!opts.force && (running || now.getTime() - lastRunMs < MIN_INTERVAL_MS)) return Promise.resolve(null);
  if (running) {
    return (queued ??= running.then(() => {
      queued = null;
      return syncSeasonSchedules(opts);
    }));
  }
  lastRunMs = now.getTime();
  running = withJobLock("season-schedules", (lock) => runAll(now, opts.season, lock), { waitSeconds: opts.force ? 10 : 0 })
    .then((run) => (run.ran ? run.value : []))
    .catch((err) => {
      console.error("[seasonSchedule] sync failed:", err);
      return [] as SeasonSyncResult[];
    })
    .finally(() => {
      running = null;
    });
  return running;
}

/**
 * After an admin's change to one Season. Null while another server has the
 * schedule, or the letter about new dates is going out (returnLetter.ts): the
 * change is saved, and the reminder timer carries it within five minutes.
 */
export async function syncSeasonNow(config: SeasonScheduleConfig): Promise<SeasonSyncResult | null> {
  const run = await withJobLock("season-schedules", async (lock) => {
    const database = await getDb();
    return database ? syncSeason(database, config, new Date(), lock) : null;
  }, { waitSeconds: 10 });
  return run.ran ? run.value : null;
}

async function runAll(now: Date, only: string | undefined, lock: JobLock): Promise<SeasonSyncResult[]> {
  const database = await getDb();
  if (!database) return [];
  const results: SeasonSyncResult[] = [];
  for (const name of seasonNames()) {
    if (only && name !== only) continue;
    const config = seasonConfig(name);
    if (!config) continue;
    results.push(await syncSeason(database, config, now, lock));
  }
  return results;
}
