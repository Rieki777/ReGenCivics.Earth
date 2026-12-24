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
import { defaultCrowdpoolOpening } from "./crowdpoolCalendar";
import { pacificYmd } from "./interopCircle";
import { seasonProgress, sessionDate, sessionSpan, weekList, type SeasonWeekRow } from "./seasonProgress";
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

/**
 * Everything in the letter that can change under it: the time, the dates, the
 * vote. The Admin card shows a letter made from these and sends them along with
 * the press, and the letter that goes out is made from the same ones, so nobody
 * gets dates the admin did not read.
 */
export type LetterFacts = {
  /** "Wednesdays at 10am Pacific", as the series' own pages say it. */
  slotLabel: string;
  /** Whether the vote can still move the time. */
  voteOpen: boolean;
  /** Soonest first; `start` is ISO. */
  sessions: readonly { title: string; week: number | null; start: string }[];
};

export function parseLetterFacts(v: unknown): LetterFacts | null {
  const facts = v as Partial<LetterFacts> | null;
  if (typeof facts?.slotLabel !== "string" || !Array.isArray(facts.sessions) || !facts.sessions.length) return null;
  const sessions = facts.sessions.flatMap((s) =>
    typeof s?.title === "string" && Number.isFinite(Date.parse(s.start))
      ? [{ title: s.title, week: Number.isInteger(s.week) ? (s.week as number) : null, start: new Date(s.start).toISOString() }]
      : []);
  return sessions.length === facts.sessions.length ? { slotLabel: facts.slotLabel, voteOpen: facts.voteOpen === true, sessions } : null;
}

/** The Season's letter about its new dates, as one admin's press left it. */
export interface ReturnLetterState {
  /** The return it announces. */
  returnId: number;
  /** Its number in email_logs. The return's own for the first letter, a new one for each that carries other dates. */
  letterId: number;
  /** ISO time an admin pressed Send. */
  pressedAt: string;
  by: number | null;
  /** ISO time the sending ended, or null while people are still to be written to. */
  closedAt: string | null;
  /** It ended because everyone had been written to. What the mail service gives back after that is tried again. */
  finished: boolean;
  /** The admin ticked the people who may have asked. */
  maybe: boolean;
  /** The dates they were looking at. The letter is made from these. */
  facts: LetterFacts;
}

export function parseReturnLetterState(raw: string | null | undefined): ReturnLetterState | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<ReturnLetterState>;
    if (!Number.isInteger(v?.returnId) || typeof v.pressedAt !== "string" || !Number.isFinite(Date.parse(v.pressedAt))) return null;
    const facts = parseLetterFacts(v.facts);
    if (!facts) return null;
    return {
      returnId: v.returnId as number,
      letterId: Number.isInteger(v.letterId) ? (v.letterId as number) : (v.returnId as number),
      pressedAt: v.pressedAt,
      by: Number.isInteger(v.by) ? (v.by as number) : null,
      closedAt: typeof v.closedAt === "string" ? v.closedAt : null,
      finished: v.finished === true,
      maybe: v.maybe === true,
      facts,
    };
  } catch {
    return null;
  }
}

/**
 * The dates in one letter, or in one notice of a new time. Its id is its
 * number in email_logs, so whoever got it last holds these dates: that is how
 * the site knows, once an admin has moved a week, who still has the old one.
 */
export interface ToldDates {
  id: number;
  kind: "letter" | "notice";
  /** The return it was about, or null before the Season first came back. */
  returnId: number | null;
  /** ISO time it was sent off. */
  at: string;
  sessions: readonly { week: number | null; start: string }[];
}

/** Older ones than this say nothing any more: a Season has thirteen weeks. */
const KEEP_TOLD = 30;

export function parseToldDates(raw: string | null | undefined): ToldDates[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as Partial<ToldDates>[];
    return Array.isArray(list)
      ? list.filter((t): t is ToldDates => Number.isInteger(t?.id) && Number.isFinite(Date.parse(t.at ?? "")) && Array.isArray(t.sessions))
      : [];
  } catch {
    return [];
  }
}

export function addTold(told: readonly ToldDates[], next: ToldDates): ToldDates[] {
  return [...told.filter((t) => t.id !== next.id), next].slice(-KEEP_TOLD);
}

/** A number no letter or notice has had: the time in seconds, or the next one free. */
export function newLetterId(told: readonly ToldDates[], now: Date, after = 0): number {
  return Math.max(Math.floor(now.getTime() / 1000), after + 1, ...told.map((t) => t.id + 1));
}

/** The weeks someone holds a date for that is still to come and no longer true: moved since, or cancelled. */
export function changedWeeks(
  told: Pick<ToldDates, "sessions">,
  rows: readonly { week: number | null; startTime: Date | string; status: string }[],
  now: Date,
): number[] {
  const stands = (s: ToldDates["sessions"][number]) =>
    rows.some((r) => r.status === "upcoming" && r.week === s.week && new Date(r.startTime).getTime() === Date.parse(s.start));
  return told.sessions.flatMap((s) => (s.week != null && Date.parse(s.start) > now.getTime() && !stands(s) ? [s.week] : []));
}

/** Whether a letter with these dates says the same as one already sent, for every session still to come. */
export function sameDates(told: Pick<ToldDates, "sessions">, sessions: ToldDates["sessions"], now: Date): boolean {
  const ahead = (list: ToldDates["sessions"]) =>
    list.filter((s) => Date.parse(s.start) > now.getTime()).map((s) => `${s.week} ${Date.parse(s.start)}`).sort().join();
  return ahead(told.sessions) === ahead(sessions);
}

/**
 * Sessions are back and nobody has been told. Until an admin sends the letter,
 * a vote that moves them writes to nobody: "now meets Saturdays" makes no sense
 * to someone who never heard there were dates, and the letter reads the dates
 * as they stand when it goes. Once a reminder for one of them has gone out,
 * people hold a date, and the syncs tell them (anyoneReminded). So do people
 * who had a letter about an earlier return (letterReaders).
 */
export function returnLetterWaiting(back: Pick<SeasonReturn, "id"> | null, letter: ReturnLetterState | null): boolean {
  return back != null && letter?.returnId !== back.id;
}

/** The site goes on with a letter that was cut short for this long, and no longer. */
export const LETTER_TRIES_MS = 24 * 3_600_000;

/**
 * A letter is on its way to some and still to reach others. No vote moves the
 * sessions meanwhile, so the last person reads the dates the first one did.
 */
export function letterGoingOut(letter: ReturnLetterState | null, now: Date): boolean {
  return letter != null && letter.closedAt == null && now.getTime() - Date.parse(letter.pressedAt) <= LETTER_TRIES_MS;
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

/** "Weeks 7 to 13 run January 27 through March 17, 2027.": the weeks that came back, or null for a Season that never left. */
export function returnedWeeksLine(dates: SeasonReturn["weeks"] | null | undefined, sessions: readonly { week: number; start: Date }[]): string | null {
  const back = sessions.filter((s) => dates?.[s.week]).sort((a, b) => a.start.getTime() - b.start.getTime());
  if (!back.length) return null;
  const weeks = weekList(back.map((s) => s.week));
  return back.length === 1
    ? `${weeks} runs on ${sessionDate(back[0].start)}.`
    : `${weeks} run ${sessionSpan(back[0].start, back[back.length - 1].start)}.`;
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

const HOLIDAYS: Readonly<Record<string, string>> = { "12-24": "Christmas Eve", "12-25": "Christmas Day", "01-01": "New Year's Day" };

/** The holidays the first schedule kept free (SeasonScheduleConfig.reschedule), in any year, and New Year's Day. */
function holidayOn(day: string): string | null {
  const [, month, date] = day.split("-").map(Number);
  // The fourth Thursday of November is the 22nd to the 28th, and the day after it a Friday.
  if (month === 11 && weekdayOfYmd(day) === 4 && date >= 22 && date <= 28) return "Thanksgiving";
  if (month === 11 && weekdayOfYmd(day) === 5 && date >= 23 && date <= 29) return "the day after Thanksgiving";
  return HOLIDAYS[day.slice(5)] ?? null;
}

/**
 * What an admin should know about dates that can still be saved: short notice,
 * a holiday, or weeks past the day the crowdpooling round opens, which they are
 * there to get projects ready for.
 */
export function returnPlanWarnings(plan: ReturnPlan, now: Date): string[] {
  if (!plan.weeks.length) return [];
  const out: string[] = [];
  const start = (day: string) => slotStartOn(day, plan.slot);
  const notice = start(plan.weeks[0].day).getTime() - now.getTime();
  // At the very minute a reminder is due it is already too late for it (overdueOffsets).
  if (notice <= 24 * 3_600_000) out.push("The first session is less than a day away. Projects get only the reminders in the last hour.");
  else if (notice <= 7 * 24 * 3_600_000) out.push("The first session is less than a week away, so nobody gets the 7-day reminder for it.");
  for (const { week, day } of plan.weeks) {
    const holiday = holidayOn(day);
    if (holiday) out.push(`Week ${week} falls on ${holiday}.`);
  }
  const round = defaultCrowdpoolOpening(now);
  const late = round.state === "open" ? [] : plan.weeks.filter((w) => start(w.day) > round.date).map((w) => w.week);
  if (late.length) {
    const opens = round.date.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
    out.push(`${weekList(late)} ${late.length === 1 ? "falls" : "fall"} after the crowdpooling round opens on ${opens}.`);
  }
  return out;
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
