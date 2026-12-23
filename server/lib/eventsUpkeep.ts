/**
 * What keeps the events table right, and what an answer says while it catches up.
 *
 * Until 2026-12-23 every event list did the upkeep first and answered after:
 * the seed, the catalogue sync, the pauses, both time votes and the status
 * sweep, about 30 questions one after another. From California that took five
 * seconds, and everything in the same batch waited with it.
 *
 * Now a list answers from the rows as they are, and starts the upkeep beside
 * the answer, once a minute on each server at most. What the upkeep has not
 * written yet, the answer works out for itself (rowsAsOf):
 *
 *   - a session the clock has moved past is live or completed, not upcoming;
 *   - an upcoming session of a paused series is cancelled.
 *
 * A session that moves is written by whoever moved it before they hear back:
 * the vote (interopSessions, seasonSchedule) and the admin (settleAfterEdit).
 */
import { sql } from "drizzle-orm";
import { events, type Event } from "../../drizzle/schema";
import { getDb } from "../db";
import { logger } from "../_core/logger";
import { INTEROP_CIRCLE_SEASON, INTEROP_PAUSED_SETTING, isPausedValue } from "@shared/interopCircle";
import { LIVE_PAUSE_SETTING, LIVE_SERIES, liveSeriesOf, parseLivePause, type LiveSeries } from "@shared/livePause";
import { SEASON2_CURRICULUM, episodeTitle } from "@shared/season2Curriculum";
import { SEASON2_EPISODE_DATES, SESSION_TIME_ZONE, sessionEndUtc, sessionStartUtc, zoneName } from "@shared/sessionClock";
import { eventStatusAt, sweepEventStatuses } from "./eventStatusSweep";
import { syncInteropCircle } from "./interopCircle";
import { syncSeasonSchedules } from "./seasonSchedule";
import { getSiteSettings } from "./siteSettings";
import { syncCatalogEvents } from "./syncCatalogEvents";
import { withLimit, type Turn } from "./timeLimit";
import { untilRowsMoved } from "./voteSync";

const log = logger("events-upkeep");

// ─── What an answer says ─────────────────────────────────────────────────────

export type SeriesOnBreak = { live: Set<LiveSeries>; circle: boolean };

/** Which series are paused, in one question. If it cannot be read, none: the pause has already cancelled its rows. */
export async function seriesOnBreak(): Promise<SeriesOnBreak> {
  try {
    const settings = await getSiteSettings([...LIVE_SERIES.map((s) => LIVE_PAUSE_SETTING[s]), INTEROP_PAUSED_SETTING]);
    return {
      live: new Set(LIVE_SERIES.filter((s) => parseLivePause(settings.get(LIVE_PAUSE_SETTING[s])) !== null)),
      circle: isPausedValue(settings.get(INTEROP_PAUSED_SETTING) ?? null),
    };
  } catch (err) {
    log.warn("could not read the pauses", { err: String(err) });
    return { live: new Set(), circle: false };
  }
}

/** The rows with the status they have at `now`, whether or not the upkeep has written it yet. */
export function rowsAsOf(rows: Event[], onBreak: SeriesOnBreak, now: Date): Event[] {
  return rows.map((row) => {
    const series = liveSeriesOf(row);
    const paused = series ? onBreak.live.has(series) : onBreak.circle && row.season === INTEROP_CIRCLE_SEASON;
    // The same rows applyLivePause and the Circle's pause cancel: any still to start.
    const status = paused && row.startTime.getTime() > now.getTime() ? "cancelled" : eventStatusAt(row, now);
    return status === row.status ? row : { ...row, status };
  });
}

// ─── The upkeep ──────────────────────────────────────────────────────────────

const EVERY_MS = 60_000;
let running = false;
let lastStart = Number.NEGATIVE_INFINITY;

/** Start the upkeep unless one is going or began less than a minute ago. Never waits, never throws. */
export function startEventsUpkeep(): void {
  if (running || Date.now() - lastStart < EVERY_MS) return;
  running = true;
  lastStart = Date.now();
  void upkeep().finally(() => { running = false; });
}

async function upkeep(): Promise<void> {
  await step("catalogue", syncCatalogEvents);
  await step("statuses", () => sweepEventStatuses());
  // Last: a run that moves a session goes on to write to everyone signed up.
  await step("votes", () => Promise.all([syncInteropCircle(), syncSeasonSchedules()]));
}

/**
 * How long a step may hold up the next one, and the next upkeep. The work goes
 * on by itself after that: the letters a move sends can take minutes, and the
 * two vote syncs never run twice at once.
 */
const STEP_MS = 60_000;

/** One step failing, or getting no answer, leaves the others to run. */
async function step(name: string, work: () => Promise<unknown>): Promise<void> {
  try {
    await withLimit(STEP_MS, work);
  } catch (err) {
    log.warn("step did not finish", { step: name, err: String(err) });
  }
}

/**
 * After an admin adds, changes or removes a session: let the catalogue and the
 * pauses have their say before the admin hears back, so the list they see next
 * is the one that stays. A row handed back to the schedule (`handedBack`) also
 * goes back to the time its vote picked.
 */
export function settleAfterEdit(handedBack = false): Promise<void> {
  const settle = async () => {
    await step("catalogue", syncCatalogEvents);
    if (handedBack) await step("votes", () => Promise.all([syncInteropCircle({ force: true }), syncSeasonSchedules({ force: true })]));
  };
  return untilRowsMoved(settle());
}

// ─── A brand-new database ────────────────────────────────────────────────────

const SEED_EVENTS: (typeof events.$inferInsert)[] = [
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

const SEED_MS = 30_000;
let seeding: Promise<boolean> | null = null;

/**
 * Fill an empty table. True when it did. The one thing a list waits for.
 * Rejects when the database has not answered in time. The list then fails too,
 * and starts no upkeep: the catalogue dates would make the table look seeded.
 */
export function seedIfEmpty(): Promise<boolean> {
  return (seeding ??= withLimit(SEED_MS, seed).finally(() => { seeding = null; }));
}

async function seed(turn: Turn): Promise<boolean> {
  try {
    const database = await getDb();
    if (!database) return false;
    const [row] = await database.select({ count: sql<number>`count(*)` }).from(events);
    if (Number(row?.count) !== 0 || turn.over) return false;
    await database.insert(events).values(SEED_EVENTS);
    await syncCatalogEvents();
    return true;
  } catch (err) {
    // The table may not be there yet. The list then says there is nothing on.
    log.warn("seed failed", { err: String(err) });
    return false;
  }
}
