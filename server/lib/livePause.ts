/**
 * Pause and resume for the Season 2 and Open Access series. See
 * shared/livePause.ts for what a pause does and why; this is the database side.
 *
 * Modelled on the Interoperability Circle's pause (server/lib/interopCircle.ts,
 * cancelUpcoming / reopenCancelledWeeks), with one difference: the pause keeps
 * the ids it cancelled, so resume reopens exactly those. Season 2 rows carry
 * manualOverride from schedule moves, so the Circle's "reopen what an admin did
 * not edit" rule would leave most of Season 2 cancelled on resume.
 *
 * Resume only helps while the old dates are ahead. Once they have passed, the
 * Season comes back with new ones: server/lib/seasonReturn.ts.
 *
 * Every change here holds the setting's row while it works. The event lists
 * apply the pause beside each answer, so without that, one that had just read
 * "paused" could cancel the sessions an admin was bringing back.
 */
import { TRPCError } from "@trpc/server";
import { and, eq, gt, inArray } from "drizzle-orm";
import { eventAutoReminders, events } from "../../drizzle/schema";
import { getDb, getSiteSetting, setSiteSetting } from "../db";
import { lockSetting, saveSetting, type Db, type Tx } from "./siteSettings";
import {
  LIVE_PAUSE_SETTING,
  LIVE_SERIES,
  liveSeriesOf,
  parseLivePause,
  type LivePauseState,
  type LivePauseStatus,
  type LiveSeries,
} from "@shared/livePause";
import { ACTIVE_SEASON, seasonSettingKey } from "@shared/seasonSchedule";
import { parseSeasonReturn } from "@shared/seasonReturn";
import { removeSeriesFromGoogleCalendar } from "../_core/googlecal";
import { logger } from "../_core/logger";

const log = logger("live-pause");

type StoredState = LivePauseState & { remindersOn?: number[] };

const readState = async (series: LiveSeries) => storedState(await getSiteSetting(LIVE_PAUSE_SETTING[series]));

/** The state, held against everybody else until this transaction ends. */
export const lockPauseState = async (tx: Tx, series: LiveSeries) => storedState(await lockSetting(tx, LIVE_PAUSE_SETTING[series]));

function storedState(raw: string | null): StoredState | null {
  const parsed = parseLivePause(raw);
  if (!parsed) return null;
  let remindersOn: number[] = [];
  try {
    const r = (JSON.parse(raw as string) as { remindersOn?: unknown }).remindersOn;
    if (Array.isArray(r)) remindersOn = r.filter((n): n is number => Number.isInteger(n) && n > 0);
  } catch {
    // parseLivePause already accepted it; a missing list just means none.
  }
  return { ...parsed, remindersOn };
}

export const savePauseState = (tx: Tx, series: LiveSeries, state: StoredState | null): Promise<void> =>
  saveSetting(tx, LIVE_PAUSE_SETTING[series], state ? JSON.stringify(state) : "");

export async function isSeriesPaused(series: LiveSeries): Promise<boolean> {
  return (await readState(series)) !== null;
}

export async function livePauseStatus(): Promise<LivePauseStatus> {
  const [season2, openAccess] = await Promise.all([isSeriesPaused("season2"), isSeriesPaused("open_access")]);
  return { season2, open_access: openAccess };
}

/** Upcoming (not yet started) rows of one series. */
async function upcomingSeriesRows(database: Db | Tx, series: LiveSeries, now: Date) {
  const rows = await database
    .select({
      id: events.id,
      title: events.title,
      type: events.type,
      season: events.season,
      status: events.status,
      startTime: events.startTime,
    })
    .from(events)
    .where(gt(events.startTime, now));
  return rows.filter((r) => liveSeriesOf(r) === series);
}

/**
 * Cancel every upcoming session of each paused series and switch its
 * reminders off. Idempotent; runs from the catalog sync and the reminder
 * sweep, so a session the catalog adds later is cancelled too.
 */
export async function applyLivePause(now: Date = new Date()): Promise<number> {
  const database = await getDb();
  if (!database) return 0;
  let cancelled = 0;
  for (const series of LIVE_SERIES) {
    if (!(await readState(series))) continue;
    const stillOn = async (from: Db | Tx) => (await upcomingSeriesRows(from, series, now)).filter((r) => r.status !== "cancelled").map((r) => r.id);
    // Looked at first without holding anything: there is almost never a session to cancel.
    if (!(await stillOn(database)).length) continue;
    const count = await database.transaction(async (tx) => {
      const state = await lockPauseState(tx, series);
      const ids = state ? await stillOn(tx) : [];
      if (!state || !ids.length) return 0;

      const reminders = await tx
        .select({ eventId: eventAutoReminders.eventId })
        .from(eventAutoReminders)
        .where(and(inArray(eventAutoReminders.eventId, ids), eq(eventAutoReminders.enabled, 1)));
      const remindersOn = reminders.map((r) => r.eventId);

      await tx.update(events).set({ status: "cancelled" }).where(inArray(events.id, ids));
      if (remindersOn.length) {
        await tx.update(eventAutoReminders).set({ enabled: 0 }).where(inArray(eventAutoReminders.eventId, remindersOn));
      }
      await savePauseState(tx, series, {
        pausedAt: state.pausedAt,
        cancelledIds: Array.from(new Set([...state.cancelledIds, ...ids])),
        remindersOn: Array.from(new Set([...(state.remindersOn ?? []), ...remindersOn])),
      });
      return ids.length;
    });
    if (!count) continue;
    cancelled += count;
    log.info("cancelled paused sessions", { series, count });
  }
  return cancelled;
}

export type SetPausedResult = { paused: boolean; cancelled: number; reopened: number };

export async function setSeriesPaused(series: LiveSeries, paused: boolean, now: Date = new Date()): Promise<SetPausedResult> {
  const database = await getDb();
  if (!database) throw new Error("database unavailable");

  if (paused) {
    if (!(await readState(series))) {
      await setSiteSetting(LIVE_PAUSE_SETTING[series], JSON.stringify({ pausedAt: now.toISOString(), cancelledIds: [], remindersOn: [] }));
    }
    const cancelled = await applyLivePause(now);
    // Fire and forget: Google is slow and optional (skips without its env vars).
    void removeSeriesFromGoogleCalendar(series, now).catch((err) =>
      log.warn("google calendar cleanup failed", { series, err: String(err) }),
    );
    return { paused: true, cancelled, reopened: 0 };
  }

  const reopened = await database.transaction(async (tx) => {
    const current = await lockPauseState(tx, series);
    if (!current) return 0;
    const rows = current.cancelledIds.length
      ? await tx
          .select({ id: events.id, status: events.status })
          .from(events)
          .where(and(inArray(events.id, current.cancelledIds), gt(events.startTime, now)))
      : [];
    const ids = rows.filter((r) => r.status === "cancelled").map((r) => r.id);
    if (series === "season2") {
      // Lifting the pause with every date gone would leave the Season with no
      // sessions, no reminders and nobody told.
      if (!ids.length) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "The old dates have passed. Pick new ones under Bring the sessions back." });
      }
      // The pause promised a letter, so the first time this is a return like
      // any other. After that the dates are the ones people had: the return
      // stays the same one, whoever has its letter is not written to again,
      // and a letter the pause cut short can go on with the rest.
      const key = seasonSettingKey(ACTIVE_SEASON, "return");
      if (!parseSeasonReturn(await lockSetting(tx, key))) {
        await saveSetting(tx, key, JSON.stringify({ id: Math.floor(now.getTime() / 1000), weeks: {} }));
      }
    }
    if (ids.length) {
      await tx.update(events).set({ status: "upcoming" }).where(inArray(events.id, ids));
      const remindersOn = (current.remindersOn ?? []).filter((id) => ids.includes(id));
      if (remindersOn.length) {
        await tx.update(eventAutoReminders).set({ enabled: 1 }).where(inArray(eventAutoReminders.eventId, remindersOn));
      }
    }
    await savePauseState(tx, series, null);
    return ids.length;
  });
  log.info("resumed series", { series, reopened });
  return { paused: false, cancelled: 0, reopened };
}

/** Upcoming sessions of one series, for the admin card. */
export async function upcomingSeriesSessions(series: LiveSeries, now: Date = new Date()) {
  const database = await getDb();
  const rows = database ? await upcomingSeriesRows(database, series, now) : [];
  return rows
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
    .map((r) => ({ id: r.id, title: r.title, startTime: r.startTime, status: r.status }));
}
