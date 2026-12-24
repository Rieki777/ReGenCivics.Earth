/**
 * One letter to a list of people, once each, that a later run can finish: the
 * letter about new dates (returnLetter.ts) and the notice of a new weekly time
 * (seasonSchedule.ts). Whoever calls it holds a lock, so one server at a time.
 *
 * What went out is read from email_logs, by the letter's number. A try that
 * got no answer is made again under the same key, and the mail service sends
 * one letter for each key a day. One it took and then reported as never sent
 * (its daily limit, our domain) gets a new key, or it would only be told that
 * the old one has been used (found in review, 2026-12-23).
 */
import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { emailLogs } from "../../drizzle/schema";
import { sendEmail } from "../_core/email";
import { addressRefused, providerAccepted } from "./emailAttempt";
import { sendPacedEmails } from "./pacedEmail";
import type { Db } from "./siteSettings";

/** A letter as email_logs keeps it: template, inquiryType and inquiryId. */
export interface CarriedLetter {
  template: string;
  series: string;
  id: number;
}

export const addressKey = (email: string) => email.trim().toLowerCase();

/** Every row these letters left in the log. */
export function lettersLogged(database: Db, series: string, templates: readonly string[]) {
  return database
    .select({
      email: emailLogs.recipientEmail, name: emailLogs.recipientName, template: emailLogs.template, id: emailLogs.inquiryId,
      status: emailLogs.status, reason: emailLogs.bounceReason, takenAs: emailLogs.resendEmailId, at: emailLogs.sentAt,
    })
    .from(emailLogs)
    .where(and(inArray(emailLogs.template, [...templates]), eq(emailLogs.inquiryType, series)));
}
export type LoggedLetter = Awaited<ReturnType<typeof lettersLogged>>[number];

const TAKEN: readonly string[] = ["sent", "delivered", "bounced", "complained"];

/** The mail service has it. What became of it after that is no reason to write twice. */
export const wasTaken = (row: LoggedLetter): boolean => TAKEN.includes(row.status);

/** The address is wrong, or on the mail service's list of ones it won't write to (resendEvent.ts). */
export function neverArrives(row: LoggedLetter): boolean {
  if (row.status !== "failed") return false;
  if (row.reason?.startsWith("Suppressed")) return true;
  try {
    // sendEmail keeps the provider's answer as it came.
    return addressRefused(JSON.parse(row.reason ?? ""));
  } catch {
    return false;
  }
}

/** Taken, and then reported as never sent. */
export const givenBack = (row: LoggedLetter): boolean => row.status === "failed" && row.takenAs != null && !neverArrives(row);

/** A letter that came back is tried again after this long: a daily limit does not lift within minutes. */
const TRY_AGAIN_MS = 60 * 60_000;

/** The address is hashed: a key travels as a header, and has a length limit. */
const keyFor = (letter: CarriedLetter, email: string, cameBack: number) =>
  `${letter.template}/${letter.series}/${letter.id}/${createHash("sha256").update(addressKey(email)).digest("hex")}${cameBack ? `/${cameBack}` : ""}`;

/**
 * Write to `people`, none of whom has it yet. `logged` is lettersLogged, read
 * under the same lock; `since` is when the letter was sent off. `left` counts
 * whoever a later run should try again.
 */
export async function carryOn<P extends { email: string; name?: string | null }>(
  letter: CarriedLetter,
  logged: readonly LoggedLetter[],
  opts: {
    people: readonly P[];
    since: Date;
    write: (person: P) => Promise<{ subject: string; html: string; skipBrandedWrap?: boolean }>;
    /** Asked before each letter. */
    goOn?: () => Promise<boolean>;
    delayMs?: number;
  },
): Promise<{ sent: number; left: number }> {
  const back = new Map<string, { times: number; at: number }>();
  for (const row of logged) {
    if (row.template !== letter.template || row.id !== letter.id || !givenBack(row)) continue;
    const known = back.get(addressKey(row.email));
    back.set(addressKey(row.email), { times: (known?.times ?? 0) + 1, at: Math.max(known?.at ?? 0, new Date(row.at).getTime()) });
  }
  const now = Date.now();
  const due = opts.people.filter((p) => {
    const last = back.get(addressKey(p.email));
    return !last || last.at < opts.since.getTime() || now - last.at >= TRY_AGAIN_MS;
  });
  const byEmail = new Map(due.map((p) => [p.email, p]));
  let refused = 0;
  let unanswered = 0;
  const result = await sendPacedEmails({
    recipients: [...byEmail.keys()],
    maxAttempts: 2,
    delayMs: opts.delayMs,
    sendOne: async (email) => {
      if (opts.goOn && !(await opts.goOn())) return { id: null, status: "held" };
      const person = byEmail.get(email)!;
      const sent = await sendEmail({
        to: email,
        recipientName: person.name ?? undefined,
        ...(await opts.write(person)),
        template: letter.template,
        inquiryType: letter.series,
        inquiryId: letter.id,
        budget: "series",
        idempotencyKey: keyFor(letter, email, back.get(addressKey(email))?.times ?? 0),
      });
      if (sent.addressRefused) refused += 1;
      // The mail service is down, or did not answer. That says nothing about
      // this person, and twice in a row the rest wait for the timer.
      const silent = !providerAccepted(sent) && sent.status === "provider_error" && !sent.addressRefused;
      unanswered = silent ? unanswered + 1 : 0;
      return unanswered >= 2 ? { id: null, status: "held" } : sent;
    },
  });
  const sent = result.outcomes.filter((o) => o.status === "sent").length;
  return { sent, left: opts.people.length - sent - refused };
}
