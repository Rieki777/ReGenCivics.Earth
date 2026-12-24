/**
 * Bring a paused Season's live sessions back with new dates.
 *
 * One press by an admin saves a new date for every week that has not met,
 * turns those weeks' reminders on and lifts the pause, all in one transaction,
 * and writes to nobody. The letter is a press of its own (returnLetter.ts).
 * Which dates, and what is wrong with them, is shared/seasonReturn.ts.
 *
 * What comes along with a date, because each of these once held a week back:
 *
 *   - The reminder records of the old date go. A week that had its "in 7 days"
 *     in November would otherwise never get one for February: the job sends
 *     each offset of a session once (event_auto_reminder_sends).
 *   - A custom reminder an admin had timed for the old date goes too, or it
 *     would leave on the next run, months late.
 *   - Reminders already due at the new date are marked handled, as for any
 *     week that moves, so nobody reads "in 7 days" four days before.
 *   - The Season's time is recorded as applied. The sync would otherwise see a
 *     change of time on its next run and write "now meets" to everyone.
 */
import { TRPCError } from "@trpc/server";
import { and, asc, eq, gt, inArray, ne } from "drizzle-orm";
import { eventAutoReminderDeliveries, eventAutoReminderSends, eventAutoReminders, events } from "../../drizzle/schema";
import { getDb } from "../db";
import { logger } from "../_core/logger";
import { defaultAudienceMode, defaultOffsetsForEvent } from "@shared/eventAutoReminders";
import { liveSeriesOf } from "@shared/livePause";
import {
  parseSeasonReturn,
  remainingWeeks,
  returnPlanProblem,
  type ReturnPlan,
  type SeasonReturn,
} from "@shared/seasonReturn";
import { seasonSettingKey, serializeSlotTime, slotStartOn, type SeasonScheduleConfig } from "@shared/seasonSchedule";
import { SESSION_TIME_ZONE, zoneName } from "@shared/sessionClock";
import { withJobLock } from "./jobLock";
import { isSeriesPaused, lockPauseState, savePauseState } from "./livePause";
import { claimOverdueReminders, resolveSeasonState, seasonEpisodeRows } from "./seasonSchedule";
import { lockSetting, saveSetting, type Db } from "./siteSettings";

const log = logger("season-return");

type Row = Awaited<ReturnType<typeof seasonEpisodeRows>>[number];

const asWeek = (r: Row) => ({
  week: r.week,
  start: new Date(r.startTime),
  end: r.endTime ? new Date(r.endTime) : null,
  status: r.status,
});

const isAhead = (r: Row, now: Date) => r.status !== "cancelled" && r.status !== "completed" && new Date(r.startTime) > now;

const pausedNow = async (config: SeasonScheduleConfig): Promise<boolean> => {
  const series = liveSeriesOf({ season: config.season, type: "episode" });
  return series ? isSeriesPaused(series) : false;
};

/** The row a week is kept in. The oldest, as the catalogue has it, should there ever be two. */
const rowOf = (rows: readonly Row[], week: number) => rows.filter((r) => r.week === week).sort((a, b) => a.id - b.id)[0];

/** What the Admin card needs to offer the dates. */
export async function seasonReturnState(database: Db, published: SeasonScheduleConfig, now: Date = new Date()) {
  const [state, rows, paused, others] = await Promise.all([
    resolveSeasonState(database, published, now),
    seasonEpisodeRows(database, published.season),
    pausedNow(published),
    // Another live call at the same hour is the usual reason to skip a date.
    database
      .select({ title: events.title, season: events.season, start: events.startTime, end: events.endTime })
      .from(events)
      .where(and(gt(events.startTime, now), ne(events.status, "cancelled")))
      .orderBy(asc(events.startTime))
      .limit(200),
  ]);
  const weeks = remainingWeeks(rows.map(asWeek), published.weeks.length, now);
  return {
    name: published.name,
    minutes: published.minutes,
    /** Nothing is ahead and weeks remain: the one time new dates can be given. */
    canReturn: weeks.length > 0 && (paused || !rows.some((r) => isAhead(r, now))),
    paused,
    weeks: weeks.map((week) => ({ week, title: rowOf(rows, week)?.title ?? `Week ${week}` })),
    voted: state.voted,
    /** What picks that time, so the card can say so. */
    votedBy: state.pinned && state.voted.key === state.pinned ? ("pin" as const) : state.leader === state.voted.key ? ("vote" as const) : ("season" as const),
    others: others.filter((e) => e.season !== published.season).map(({ title, start, end }) => ({ title, start, end })),
  };
}

/**
 * Save the plan, or say why not and change nothing. It runs under the sync's
 * own lock, so no vote moves a week while its new date is being written, and
 * two admins cannot both bring the Season back.
 */
export async function bringSeasonBack(
  published: SeasonScheduleConfig,
  plan: ReturnPlan,
  now: Date = new Date(),
): Promise<{ weeks: { week: number; start: Date }[] }> {
  const run = await withJobLock("season-schedules", () => save(published, plan, now), { waitSeconds: 10 });
  if (run.ran) return run.value;
  throw new TRPCError({
    code: "CONFLICT",
    message: "The site is busy with the schedule right now, so nothing was saved. Try again in a minute.",
  });
}

async function save(published: SeasonScheduleConfig, plan: ReturnPlan, now: Date) {
  const refuse = (message: string) => new TRPCError({ code: "PRECONDITION_FAILED", message });
  const database = await getDb();
  if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The database did not answer. Nothing was saved." });
  const series = liveSeriesOf({ season: published.season, type: "episode" });
  const key = (part: Parameters<typeof seasonSettingKey>[1]) => seasonSettingKey(published.season, part);
  const { voted } = await resolveSeasonState(database, published, now);

  const weeks = await database.transaction(async (tx) => {
    // First, so that a page load applying the pause waits, then finds it lifted.
    const paused = series ? await lockPauseState(tx, series) : null;
    const rows = await seasonEpisodeRows(tx, published.season);
    if (!paused && rows.some((r) => isAhead(r, now))) throw refuse(`${published.name} already has sessions on the calendar.`);
    const problem = returnPlanProblem(plan, remainingWeeks(rows.map(asWeek), published.weeks.length, now), voted, now);
    if (problem) throw refuse(problem);

    const dated = plan.weeks.map(({ week, day }) => {
      const row = rowOf(rows, week);
      if (!row) throw refuse(`Week ${week} has no session in the list above. Add it there first, then set the dates.`);
      return { week, day, id: row.id, start: slotStartOn(day, plan.slot) };
    });
    const ids = dated.map((d) => d.id);

    await tx.delete(eventAutoReminderSends).where(inArray(eventAutoReminderSends.eventId, ids));
    await tx.delete(eventAutoReminderDeliveries).where(inArray(eventAutoReminderDeliveries.eventId, ids));
    const kind = { type: "episode", season: published.season };
    for (const d of dated) {
      await tx
        .update(events)
        .set({
          startTime: d.start,
          endTime: new Date(d.start.getTime() + published.minutes * 60_000),
          timezone: zoneName(d.start, SESSION_TIME_ZONE),
          status: "upcoming",
          reminderSent: 0,
          reminderScheduledFor: null,
          reminderCustomSubject: null,
          reminderCustomBody: null,
        })
        .where(eq(events.id, d.id));
      // Offsets and audience an admin chose for a week stay as they are.
      await tx
        .insert(eventAutoReminders)
        .values({ eventId: d.id, enabled: 1, audienceMode: defaultAudienceMode(kind), offsetsJson: defaultOffsetsForEvent(kind) })
        .onDuplicateKeyUpdate({ set: { enabled: 1 } });
      await claimOverdueReminders(tx, d.id, d.start, now);
    }

    const before = parseSeasonReturn(await lockSetting(tx, key("return")));
    const back: SeasonReturn = {
      id: Math.floor(now.getTime() / 1000),
      weeks: { ...before?.weeks, ...Object.fromEntries(dated.map((d) => [d.week, { day: d.day, start: d.start.toISOString() }])) },
    };
    await saveSetting(tx, key("return"), JSON.stringify(back));
    await saveSetting(tx, key("held"), plan.byHand ? serializeSlotTime(plan.slot) : "");
    await saveSetting(tx, key("applied"), serializeSlotTime(plan.slot));
    // A Season that never held its first decision would hold it now, by email.
    if (!(await lockSetting(tx, key("decided")))) await saveSetting(tx, key("decided"), now.toISOString());
    if (series) await savePauseState(tx, series, null);
    return dated.map(({ week, start }) => ({ week, start }));
  });
  log.info("brought the sessions back", { season: published.season, weeks: weeks.length, byHand: plan.byHand });
  return { weeks };
}
