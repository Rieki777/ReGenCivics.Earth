/**
 * Where a numbered Season's weekly sessions really stand.
 *
 * Why this file exists. On 2026-12-23 /seasons told visitors "Season 2's Design
 * Season is complete ... the crowdpooling round is open" whenever the schedule
 * request was slow or failed, and marked all 13 weeks done. Six weeks had run,
 * the rest were paused (shared/livePause.ts), and the round opens March 20. The
 * page had worked the answer out from the dates the Season was first published
 * with, which stay in the code whatever happens to the sessions.
 *
 * So the answer comes from two live facts, the session rows and the pause
 * switch, and until both are in it is "unknown": a page then says less. A
 * Season is finished only when every week ran. Pure, so tests can pass any
 * date and any page can read it.
 */
import { defaultCrowdpoolOpening } from "./crowdpoolCalendar";
import { dateFormat } from "./dateFormat";
import { SESSION_TIME_ZONE } from "./sessionClock";

export type SeasonWeekRow = {
  week: number | null;
  start: Date;
  end: Date | null;
  status?: string | null;
};

export type SeasonWeekAt = { week: number; start: Date };

export type SeasonPhase =
  /** The schedule or the pause switch has not answered, or failed. */
  | "unknown"
  | "before"
  | "running"
  | "paused"
  /** Running again, weeks still to go, and none of them has a date. */
  | "between"
  | "finished";

export type SeasonProgress = {
  phase: SeasonPhase;
  /** The weeks that met, in order. Null until the rows load. */
  ran: SeasonWeekAt[] | null;
  /**
   * The week it is now, while running: the latest to start, for the seven days
   * that follow. After a break there is none until the next one meets; the week
   * that ran in November was still "this week" in January (2026-12-23).
   */
  week: number | null;
  /** The next session, while running or before. */
  next: SeasonWeekAt | null;
};

/** A session with no end time counts as over two hours after it starts. */
const DEFAULT_MS = 2 * 3_600_000;
const WEEK_MS = 7 * 24 * 3_600_000;

export function seasonProgress(input: {
  /** The Season's live session rows, or null while there is no answer. */
  rows: readonly SeasonWeekRow[] | null | undefined;
  /** The pause switch, or null while there is no answer. */
  paused: boolean | null;
  now: Date;
  /** How many weeks the Season has. */
  total: number;
}): SeasonProgress {
  const { paused, total } = input;
  const t = input.now.getTime();
  const rows = (input.rows ?? [])
    .filter((r): r is SeasonWeekRow & { week: number } => {
      const s = (r.status ?? "").toLowerCase();
      return r.week != null && s !== "cancelled" && s !== "canceled" && Number.isFinite(r.start.getTime());
    })
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  // Closed by hand or past its end time: either way the week met.
  const over = (r: SeasonWeekRow) =>
    r.status === "completed" || (r.end?.getTime() ?? r.start.getTime() + DEFAULT_MS) <= t;
  const at = (r: SeasonWeekRow & { week: number }): SeasonWeekAt => ({ week: r.week, start: r.start });

  // An empty list is what the server sends when it cannot read its database.
  const ran = rows.length === 0 ? null : rows.filter(over).map(at);
  const quiet = (phase: SeasonPhase): SeasonProgress => ({ phase, ran, week: null, next: null });

  if (paused === null) return quiet("unknown");
  if (paused) return quiet("paused");
  if (ran === null) return quiet("unknown");

  const started = rows.filter((r) => over(r) || r.start.getTime() <= t);
  const next = rows.find((r) => !over(r) && r.start.getTime() > t);
  if (started.length === 0) return { phase: "before", ran, week: null, next: next ? at(next) : null };
  const onNow = started.some((r) => !over(r));
  if (onNow || next) {
    const latest = started[started.length - 1];
    const now = !over(latest) || t - latest.start.getTime() < WEEK_MS;
    return { phase: "running", ran, week: now ? latest.week : null, next: next ? at(next) : null };
  }
  return quiet(new Set(ran.map((w) => w.week)).size >= total ? "finished" : "between");
}

/**
 * Whether the land projects can vote on the weekly time: while sessions are
 * ahead, and between dates, when the vote picks the time the next ones will
 * use. Never while an admin has set the time by hand: nothing would move, so
 * asking for a vote or promising a move would be untrue.
 */
export function takesTimeVotes(phase: SeasonPhase, setByHand: boolean): boolean {
  return !setByHand && (phase === "before" || phase === "running" || phase === "between");
}

// ─── The sentences ──────────────────────────────────────────────────────────

/** Between dates, to a project that is in the Season. */
export const DATES_NOT_SET = "The next dates are not set yet. We will email you when they are.";

/** On a page anyone can read, during a pause and between dates. */
export const DATES_BY_EMAIL = "If your project is in the Season, we will email you when the next dates are set.";

const COUNT = ["None", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];

/** "Six" for 6; numerals from 13 up. */
export function countWord(n: number): string {
  return COUNT[n] ?? String(n);
}

/** "September 26", on the Pacific calendar the sessions run on. */
export function sessionDay(d: Date): string {
  return dateFormat("en-US", { month: "long", day: "numeric", timeZone: SESSION_TIME_ZONE }).format(d);
}

/**
 * "September 26 through December 19, 2026", or with both years when they
 * differ: a Season that came back after a pause ends in another year.
 */
export function sessionSpan(first: Date, last: Date): string {
  const year = (d: Date) => dateFormat("en-US", { year: "numeric", timeZone: SESSION_TIME_ZONE }).format(d);
  const [from, to] = [year(first), year(last)];
  return `${sessionDay(first)}${from === to ? "" : `, ${from}`} through ${sessionDay(last)}, ${to}`;
}

/** "March 17, 2027" */
export function sessionDate(d: Date): string {
  return dateFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: SESSION_TIME_ZONE }).format(d);
}

/** "Weeks 1 to 6", "Week 13", "Weeks 1, 2 and 4 to 6". */
export function weekList(weeks: readonly number[]): string {
  const sorted = Array.from(new Set(weeks)).sort((a, b) => a - b);
  if (sorted.length === 0) return "";
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (sorted[j + 1] === sorted[j] + 1) j++;
    if (j - i >= 2) parts.push(`${sorted[i]} to ${sorted[j]}`);
    else for (let k = i; k <= j; k++) parts.push(String(sorted[k]));
    i = j + 1;
  }
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
  return `${sorted.length === 1 ? "Week" : "Weeks"} ${list}`;
}

/** "Six of the 13 weeks ran, from September 26 to November 4." Empty when none has. */
export function ranLine(ran: readonly SeasonWeekAt[], total: number): string {
  if (ran.length === 0) return "";
  const first = sessionDay(ran[0].start);
  const last = sessionDay(ran[ran.length - 1].start);
  return `${ranCount(ran, total)}, ${ran.length === 1 ? `on ${first}` : `from ${first} to ${last}`}.`;
}

/** "Six of the 13 weeks ran" */
export function ranCount(ran: readonly SeasonWeekAt[], total: number): string {
  return ran.length >= total ? `All ${total} weeks ran` : `${countWord(ran.length)} of the ${total} weeks ran`;
}

/** "Weeks 7 to 13 have no dates yet." Empty when every week ran. */
export function restLine(ran: readonly SeasonWeekAt[], total: number): string {
  const met = new Set(ran.map((w) => w.week));
  const rest = Array.from({ length: total }, (_, i) => i + 1).filter((w) => !met.has(w));
  if (rest.length === 0) return "";
  return `${weekList(rest)} ${rest.length === 1 ? "has no date yet" : "have no dates yet"}.`;
}

/**
 * "The crowdpooling round opens March 20", then "opened" once it has. The day
 * is the Year wheel's (crowdpoolCalendar.ts), so it is never typed twice.
 */
export function roundLine(now: Date): string {
  const round = defaultCrowdpoolOpening(now);
  const day = dateFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" }).format(round.date);
  return `The crowdpooling round ${round.state === "open" ? "opened" : "opens"} ${day}`;
}
