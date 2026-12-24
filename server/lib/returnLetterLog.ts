/**
 * Who has had the letter that says live sessions are back, read from
 * email_logs, where every letter the site sends leaves a row. Each return has
 * an id of its own, so its letter goes out once, and an earlier return's
 * letter is known for what it is.
 */
import { and, eq } from "drizzle-orm";
import { emailLogs } from "../../drizzle/schema";
import type { ReturnSeries } from "@shared/returnLetter";
import type { Db } from "./siteSettings";

export const RETURN_LETTER_TEMPLATE = "live_sessions_back";

/** A provider that refused an address this often will refuse it again. */
const GIVE_UP_AFTER = 3;
/** A letter still queued after this long belongs to a run that died. */
const STUCK_AFTER_MS = 2 * 60_000;
/** Accepted by the mail provider. What became of it after that is no reason to write twice. */
const TAKEN: readonly string[] = ["sent", "delivered", "bounced", "complained"];

export type LetterFate =
  | "sent"
  /** On its way, or lost with the server that was sending it. */
  | "queued"
  | "stuck"
  | "failed";

const letters = (database: Db, series: ReturnSeries) =>
  database
    .select({ email: emailLogs.recipientEmail, name: emailLogs.recipientName, returnId: emailLogs.inquiryId, status: emailLogs.status, at: emailLogs.sentAt })
    .from(emailLogs)
    .where(and(eq(emailLogs.template, RETURN_LETTER_TEMPLATE), eq(emailLogs.inquiryType, series)));

const key = (email: string) => email.trim().toLowerCase();

export interface LetterHistory {
  /** This return's letter, per address. An address that is not here has not had it. */
  fates: Map<string, LetterFate>;
  /** The day of the last letter about an earlier return, per address. This one replaces its dates. */
  earlier: Map<string, Date>;
}

export async function letterHistory(database: Db, series: ReturnSeries, returnId: number, now: Date): Promise<LetterHistory> {
  const fates = new Map<string, LetterFate>();
  const earlier = new Map<string, Date>();
  const refusals = new Map<string, number>();
  for (const row of await letters(database, series)) {
    const email = key(row.email);
    const at = new Date(row.at);
    if (row.returnId !== returnId) {
      if (TAKEN.includes(row.status) && !(earlier.get(email)! >= at)) earlier.set(email, at);
    } else if (TAKEN.includes(row.status)) fates.set(email, "sent");
    else if (fates.get(email) === "sent") continue;
    else if (row.status === "queued") fates.set(email, now.getTime() - at.getTime() > STUCK_AFTER_MS ? "stuck" : "queued");
    else if (row.status === "failed" && !fates.has(email)) {
      refusals.set(email, (refusals.get(email) ?? 0) + 1);
      if (refusals.get(email)! >= GIVE_UP_AFTER) fates.set(email, "failed");
    }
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
