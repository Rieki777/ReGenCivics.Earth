/**
 * Who has had the letter that says live sessions are back, read from
 * email_logs, where every letter the site sends leaves a row. Each return has
 * an id of its own, so its letter goes out once, and an earlier return's
 * letter is known for what it is.
 *
 * A letter the provider never answered for, or whose server died while sending
 * it, is not one of these: it is tried again under the same key, and the
 * provider sends a letter with that key once (letterKey in returnLetter.ts).
 */
import { and, eq, gt, inArray } from "drizzle-orm";
import { emailLogs, eventAutoReminderSends } from "../../drizzle/schema";
import type { ReturnSeries } from "@shared/returnLetter";
import { addressRefused } from "./emailAttempt";
import type { Db } from "./siteSettings";

export const RETURN_LETTER_TEMPLATE = "live_sessions_back";

/** Accepted by the mail provider. What became of it after that is no reason to write twice. */
const TAKEN: readonly string[] = ["sent", "delivered", "bounced", "complained"];

/** "failed": the provider will not write to this address. Anything else that went wrong says nothing about the person. */
export type LetterFate = "sent" | "failed";

const letters = (database: Db, series: ReturnSeries) =>
  database
    .select({
      email: emailLogs.recipientEmail, name: emailLogs.recipientName, returnId: emailLogs.inquiryId,
      status: emailLogs.status, reason: emailLogs.bounceReason, at: emailLogs.sentAt,
    })
    .from(emailLogs)
    .where(and(eq(emailLogs.template, RETURN_LETTER_TEMPLATE), eq(emailLogs.inquiryType, series)));

const key = (email: string) => email.trim().toLowerCase();

/** sendEmail keeps the provider's answer as it came. */
function refused(reason: string | null): boolean {
  try {
    return addressRefused(JSON.parse(reason ?? ""));
  } catch {
    return false;
  }
}

export interface LetterHistory {
  /** This return's letter, per address. An address that is not here is still to be written to. */
  fates: Map<string, LetterFate>;
  /** The day of the last letter about an earlier return, per address. This one replaces its dates. */
  earlier: Map<string, Date>;
}

export async function letterHistory(database: Db, series: ReturnSeries, returnId: number): Promise<LetterHistory> {
  const fates = new Map<string, LetterFate>();
  const earlier = new Map<string, Date>();
  for (const row of await letters(database, series)) {
    const email = key(row.email);
    const at = new Date(row.at);
    const taken = TAKEN.includes(row.status);
    if (row.returnId !== returnId) {
      if (taken && !(earlier.get(email)! >= at)) earlier.set(email, at);
    } else if (taken) fates.set(email, "sent");
    else if (row.status === "failed" && !fates.has(email) && refused(row.reason)) fates.set(email, "failed");
  }
  return { fates, earlier };
}

/** Everyone who has had this return's letter, for a change of time they were told they would hear about. */
export async function letterReaders(database: Db, series: ReturnSeries, returnId: number): Promise<{ email: string; name: string | null }[]> {
  const readers = new Map<string, { email: string; name: string | null }>();
  for (const row of await letters(database, series)) {
    if (row.returnId === returnId && TAKEN.includes(row.status)) readers.set(key(row.email), { email: row.email.trim(), name: row.name ?? null });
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
