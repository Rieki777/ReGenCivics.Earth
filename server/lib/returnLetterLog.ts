/**
 * Who has had the letter that says live sessions are back, and which dates
 * they hold, read from email_logs, where every letter the site sends leaves a
 * row. A letter's number says which return it was about and, through the list
 * of what each one said (ToldDates), whether an admin has moved a week since.
 */
import { and, gt, inArray } from "drizzle-orm";
import { eventAutoReminderSends } from "../../drizzle/schema";
import type { ReturnSeries } from "@shared/returnLetter";
import { changedWeeks, type ToldDates } from "@shared/seasonReturn";
import { addressKey, lettersLogged, neverArrives, wasTaken, type LoggedLetter } from "./carriedLetter";
import type { Db } from "./siteSettings";

export const RETURN_LETTER_TEMPLATE = "live_sessions_back";
/** "Season Two meets..." and "now meets...": they give every date still to come, as the letter does. */
export const SEASON_NOTICE_TEMPLATE = { decided: "season_schedule_decided", moved: "season_schedule_moved" } as const;
const WITH_DATES = [RETURN_LETTER_TEMPLATE, ...Object.values(SEASON_NOTICE_TEMPLATE)];

/** "failed": this address will not get it. Anything else that went wrong says nothing about the person. */
export type LetterFate = "sent" | "failed";

export interface LetterHistory {
  /** This return's letter, per address. An address that is not here is still to be written to. */
  fates: Map<string, LetterFate>;
  /** The day of the last letter with dates that this one replaces, per address. */
  earlier: Map<string, Date>;
  /** Who had this return's letter and holds a date that is no longer true. They are not in `fates`. */
  outdated: Set<string>;
  /** The weeks those people have wrong. */
  outdatedWeeks: Set<number>;
  logged: LoggedLetter[];
}

const newest = (a: LoggedLetter, b: LoggedLetter) => new Date(a.at).getTime() - new Date(b.at).getTime() || (a.id ?? 0) - (b.id ?? 0);

/**
 * `returnId`: numbers grow with time, so any letter from it on is this
 * return's. `told` and `rows`: what the letters said, and the sessions as they
 * stand. The Circle passes neither: its weeks follow its vote alone.
 */
export async function letterHistory(
  database: Db,
  series: ReturnSeries,
  returnId: number,
  { told, rows, now }: { told: readonly ToldDates[]; rows: Parameters<typeof changedWeeks>[1]; now: Date },
): Promise<LetterHistory> {
  const logged = await lettersLogged(database, series, WITH_DATES);
  const people = new Map<string, LoggedLetter[]>();
  for (const row of logged) people.set(addressKey(row.email), [...(people.get(addressKey(row.email)) ?? []), row]);

  const out: LetterHistory = { fates: new Map(), earlier: new Map(), outdated: new Set(), outdatedWeeks: new Set(), logged };
  const thisReturns = (row: LoggedLetter) => row.template === RETURN_LETTER_TEMPLATE && (row.id ?? 0) >= returnId;
  for (const [email, all] of people) {
    const taken = all.filter(wasTaken).sort(newest);
    const last = taken[taken.length - 1];
    const said = told.find((t) => t.id === last?.id);
    const wrong = said ? changedWeeks(said, rows, now) : [];
    const had = taken.some(thisReturns);
    if (had && !wrong.length) {
      out.fates.set(email, "sent");
      const before = taken.filter((r) => (r.id ?? 0) < returnId).pop();
      if (before) out.earlier.set(email, new Date(before.at));
      continue;
    }
    if (all.some((r) => thisReturns(r) && neverArrives(r))) out.fates.set(email, "failed");
    if (last) out.earlier.set(email, new Date(last.at));
    if (had) {
      out.outdated.add(email);
      for (const week of wrong) out.outdatedWeeks.add(week);
    }
  }
  return out;
}

/** Everyone who has had a letter about any return of this series. They were told they would hear about a change of time. */
export async function letterReaders(database: Db, series: ReturnSeries): Promise<{ email: string; name: string | null }[]> {
  const readers = new Map<string, { email: string; name: string | null }>();
  for (const row of await lettersLogged(database, series, [RETURN_LETTER_TEMPLATE])) {
    if (wasTaken(row)) readers.set(addressKey(row.email), { email: row.email.trim(), name: row.name ?? null });
  }
  return [...readers.values()];
}

/**
 * Whether a reminder for any of these sessions has reached someone, who then
 * holds a date. A row with nobody on it marks a reminder that a new date had
 * already passed (claimOverdueReminders).
 */
export async function anyoneReminded(database: Db, eventIds: readonly number[]): Promise<boolean> {
  if (!eventIds.length) return false;
  const [row] = await database
    .select({ eventId: eventAutoReminderSends.eventId })
    .from(eventAutoReminderSends)
    .where(and(inArray(eventAutoReminderSends.eventId, [...eventIds]), gt(eventAutoReminderSends.recipientCount, 0)))
    .limit(1);
  return row != null;
}
