/**
 * A Season's live sessions coming back after a pause.
 *
 * An admin picks the first date and the weekly time on Admin > Events, skips
 * the dates that don't work, and presses one button. What that press saves is
 * a SeasonReturn: a new date for every week that has not met. From then on the
 * vote moves those weeks the way it moved the first ones, counted from their
 * new dates in place of the ones they were first published for
 * (seasonSessionStart in shared/seasonSchedule.ts). Until 2026-12-23 it kept
 * counting from the published dates, so a week with a new date never moved
 * while the pages announced the vote's time.
 *
 * Pure: the Admin card works its list out with the same functions the server
 * checks it with (server/lib/seasonReturn.ts).
 */
import { pacificYmd } from "./interopCircle";
import { seasonProgress, type SeasonWeekRow } from "./seasonProgress";
import {
  addDaysYmd,
  seasonSlot,
  slotDayFrom,
  slotStartOn,
  weekdayOfYmd,
  type SeasonScheduleConfig,
  type SeasonSlotTime,
} from "./seasonSchedule";

export interface ReturnWeek {
  /** The Pacific day the admin chose, "YYYY-MM-DD". The vote counts from it. */
  day: string;
  /** The start the site last gave this week, ISO. A row that no longer has it was moved by hand. */
  start: string;
}

export interface SeasonReturn {
  /** Unix seconds of the press. The letter's id in email_logs, so each return has one letter of its own. */
  id: number;
  weeks: Readonly<Record<number, ReturnWeek>>;
}

/** The Season's letter about its new dates, as one admin's press left it. */
export interface ReturnLetterState {
  /** The return it announces. */
  returnId: number;
  /** ISO time an admin pressed Send. */
  pressedAt: string;
  by: number | null;
  /** ISO time the sending ended, or null while people are still to be written to. */
  closedAt: string | null;
  /** The admin ticked the people who may have asked. */
  maybe: boolean;
}

export function parseReturnLetterState(raw: string | null | undefined): ReturnLetterState | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<ReturnLetterState>;
    if (!Number.isInteger(v?.returnId) || typeof v.pressedAt !== "string" || !Number.isFinite(Date.parse(v.pressedAt))) return null;
    return {
      returnId: v.returnId as number,
      pressedAt: v.pressedAt,
      by: Number.isInteger(v.by) ? (v.by as number) : null,
      closedAt: typeof v.closedAt === "string" ? v.closedAt : null,
      maybe: v.maybe === true,
    };
  } catch {
    return null;
  }
}

/**
 * Sessions are back and nobody has been told. Until an admin sends the letter,
 * a vote that moves them writes to nobody: "now meets Saturdays" makes no sense
 * to someone who never heard there were dates, and the letter reads the dates
 * as they stand when it goes.
 */
export function returnLetterWaiting(back: Pick<SeasonReturn, "id"> | null, letter: ReturnLetterState | null): boolean {
  return back != null && letter?.returnId !== back.id;
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day: "2027-02-30" is not one. */
export function isYmd(value: unknown): value is string {
  return typeof value === "string" && YMD.test(value) && addDaysYmd(value, 0) === value;
}

export function parseSeasonReturn(raw: string | null | undefined): SeasonReturn | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { id?: unknown; weeks?: unknown };
    if (!Number.isInteger(v?.id) || (v.id as number) <= 0) return null;
    const weeks: Record<number, ReturnWeek> = {};
    for (const [week, entry] of Object.entries((v.weeks ?? {}) as Record<string, Partial<ReturnWeek> | null>)) {
      const start = typeof entry?.start === "string" ? new Date(entry.start) : null;
      if (Number.isInteger(Number(week)) && isYmd(entry?.day) && start && Number.isFinite(start.getTime())) {
        weeks[Number(week)] = { day: entry.day, start: start.toISOString() };
      }
    }
    return { id: v.id as number, weeks };
  } catch {
    return null;
  }
}

/** The Season with its new dates in place of the published ones. */
export function withNewDates(config: SeasonScheduleConfig, dates: SeasonReturn["weeks"] | null | undefined): SeasonScheduleConfig {
  const redated = Object.keys(dates ?? {}).map(Number).filter((w) => w >= 1 && w <= config.weeks.length);
  if (!redated.length) return config;
  return {
    ...config,
    weeks: config.weeks.map((day, i) => dates![i + 1]?.day ?? day),
    redated,
    // It explains the holidays among the published dates.
    rescheduleNote: undefined,
  };
}

/**
 * Whether a session stays where an admin put it. For a week with a new date
 * the edit mark alone does not say: it may be from before the pause, or be
 * about the title. Such a week follows the vote for as long as it starts when
 * the site last said it would.
 */
export function movedByHand(row: { week: number | null; start: Date; manualOverride: boolean }, back: SeasonReturn | null): boolean {
  if (!row.manualOverride) return false;
  const planned = row.week == null ? undefined : back?.weeks[row.week];
  return planned === undefined || Date.parse(planned.start) !== row.start.getTime();
}

// ─── Choosing the dates ──────────────────────────────────────────────────────

/** The weeks that have not met, in order. */
export function remainingWeeks(rows: readonly SeasonWeekRow[], total: number, now: Date): number[] {
  const met = new Set((seasonProgress({ rows, paused: false, now, total }).ran ?? []).map((w) => w.week));
  return Array.from({ length: total }, (_, i) => i + 1).filter((week) => !met.has(week));
}

/** The first date the card suggests: a full week away, so every reminder can still go out. */
export function suggestedFirstDay(slot: SeasonSlotTime, now: Date): string {
  return slotDayFrom(addDaysYmd(pacificYmd(now), 8), slot.key);
}

export interface ReturnDate {
  day: string;
  start: Date;
  /** The week that meets then, or null for a day being skipped. */
  week: number | null;
}

/** More skipped dates than this in a row of weeks is a typing mistake, and would never end. */
const MOST_SKIPS = 26;

/** One date a week from `firstDay`, each going to the next week in line unless it is skipped. */
export function returnDates(firstDay: string, slot: SeasonSlotTime, weeks: readonly number[], skipped: ReadonlySet<string>): ReturnDate[] {
  const out: ReturnDate[] = [];
  let day = slotDayFrom(firstDay, slot.key);
  let next = 0;
  while (next < weeks.length && out.length < weeks.length + MOST_SKIPS) {
    const start = slotStartOn(day, slot);
    out.push({ day, start, week: skipped.has(day) ? null : weeks[next++] });
    day = addDaysYmd(day, 7);
  }
  return out;
}

export interface ReturnPlan {
  slot: SeasonSlotTime;
  /** The admin set the time: no vote until they hand it back. */
  byHand: boolean;
  weeks: readonly { week: number; day: string }[];
}

const YEAR_MS = 366 * 86_400_000;

/**
 * What is wrong with a plan, in a sentence for the admin, or null when it can
 * be saved. The server asks this of what the card sends, so what is saved is
 * exactly what the admin was looking at, or nothing.
 */
export function returnPlanProblem(plan: ReturnPlan, remaining: readonly number[], votedSlot: SeasonSlotTime, now: Date): string | null {
  if (!remaining.length) return "Every week has already met.";
  if (plan.weeks.map((w) => w.week).join() !== remaining.join()) {
    return "The weeks still to come have changed. Look at the dates again, then save.";
  }
  if (!plan.byHand && (plan.slot.key !== votedSlot.key || plan.slot.hourPT !== votedSlot.hourPT)) {
    return `The vote's time is now ${seasonSlot(votedSlot.key, votedSlot.hourPT).label}. Look at the dates again, then save.`;
  }
  const weekday = seasonSlot(plan.slot.key, plan.slot.hourPT).weekday;
  let before = "";
  for (const { day } of plan.weeks) {
    if (!isYmd(day) || weekdayOfYmd(day) !== weekday || day <= before) return "One of the dates is not right. Pick the first date again.";
    before = day;
  }
  const starts = plan.weeks.map((w) => slotStartOn(w.day, plan.slot).getTime());
  if (starts[0] <= now.getTime()) return "The first date has passed. Pick a later one.";
  if (starts[starts.length - 1] - now.getTime() > YEAR_MS) return "The last date is more than a year away. Check the first date.";
  return null;
}
