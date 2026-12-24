/**
 * Newsletter subscriber queries.
 *
 * First domain extracted from the db.ts god module (foundation audit Phase 2,
 * finding C1). Pattern for the rest of the split: move a domain's functions
 * here unchanged, re-export them from db.ts so every existing
 * `import { ... } from "./db"` keeps working, and let typecheck prove the
 * move. Follow server/db/tokens.ts for anything that needs transactions.
 */
import { and, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, or } from "drizzle-orm";
import { emailLogs, InsertNewsletterSubscriber, newsletterSubscribers } from "../../drizzle/schema";
import { EMAIL_TOPICS, type EmailTopicKey } from "../../shared/emailPrefs";
import { getDb } from "../db";

type NewsletterSource = NonNullable<InsertNewsletterSubscriber["source"]>;

export async function createNewsletterSubscriber(data: InsertNewsletterSubscriber) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Check if email already exists
  const existing = await db.select().from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.email, data.email))
    .limit(1);

  if (existing.length > 0) {
    // Double opt-in: only newsletter.confirm (JWT) sets isActive=1.
    return existing[0].id;
  }

  const result = await db.insert(newsletterSubscribers).values(data);
  return result[0].insertId;
}

export async function getNewsletterSubscriberByEmail(email: string) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db.select().from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.email, email))
    .limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getAllNewsletterSubscribers() {
  const db = await getDb();
  if (!db) return [];

  return db.select().from(newsletterSubscribers)
    .orderBy(desc(newsletterSubscribers.createdAt));
}

export async function getActiveNewsletterSubscribers() {
  const db = await getDb();
  if (!db) return [];

  return db.select().from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.isActive, 1))
    .orderBy(desc(newsletterSubscribers.createdAt));
}

/**
 * Active community subscribers for a topic (default seasonal for Outbound).
 * Honors pause and topic mute. Optional source filter.
 */
export async function getNewsletterAudience(opts?: { sources?: string[]; topic?: EmailTopicKey }) {
  const db = await getDb();
  if (!db) return [];
  const topic = opts?.topic ?? "seasonal";
  const column = newsletterSubscribers[EMAIL_TOPICS[topic].column];
  const now = new Date();
  const sources = (opts?.sources ?? []).filter((s): s is NewsletterSource => Boolean(s) && s !== "all");
  const filters = [
    eq(newsletterSubscribers.isActive, 1),
    eq(column, 1),
    or(
      isNull(newsletterSubscribers.marketingPausedUntil),
      lt(newsletterSubscribers.marketingPausedUntil, now),
    ),
  ];
  if (sources.length > 0) {
    filters.push(inArray(newsletterSubscribers.source, sources));
  }
  return db.select().from(newsletterSubscribers)
    .where(and(...filters))
    .orderBy(desc(newsletterSubscribers.createdAt));
}

export async function getRecordingSubscribers(): Promise<{ email: string; name: string | null }[]> {
  return getSubscribersForTopic("recordings");
}

/**
 * Active community subscribers who want a given topic and are not paused.
 * Events / Outbound / Harvest / recordings should call this (or audienceForTopic).
 */
export async function getSubscribersForTopic(
  topic: EmailTopicKey,
  opts?: { sources?: string[] },
): Promise<{ email: string; name: string | null }[]> {
  const rows = await getNewsletterAudience({ topic, sources: opts?.sources });
  return rows.map((row) => ({ email: row.email, name: row.name }));
}

/**
 * The letter that asks someone to confirm their newsletter sign-up, as
 * email_logs keeps it. One goes out every time the form is sent, also to
 * someone who is on the newsletter already, so for a sign-up on the quiet
 * /schedule page its log is the record that they asked for the next dates:
 * the subscriber row keeps only the first place a person joined from.
 */
export const CONFIRM_LETTER = "newsletter_confirm";
export const ASKED_FOR_DATES = "session_dates";

/** When /schedule began to ask. Until the letter above was logged by name, people from there were saved as "other", like /opportunity, and with no name. */
const SCHEDULE_ASKS_SINCE = new Date("2026-12-23T21:00:00Z");

/**
 * The people who asked for the dates. The page's promise is part of joining
 * the newsletter, so they are written to only while they are on it: confirmed,
 * not paused, Season letters on.
 *
 * `maybe` are newsletter members who may have asked before the site noted who
 * did. `unconfirmed` counts those who asked and never pressed the link in
 * their confirmation email, whom we may not write to.
 */
export async function datesSignupAudience(): Promise<{
  people: { email: string; name: string | null }[];
  maybe: { email: string; name: string | null }[];
  unconfirmed: number;
}> {
  const db = await getDb();
  if (!db) return { people: [], maybe: [], unconfirmed: 0 };
  const [confirmations, audience, pending] = await Promise.all([
    db.select({ email: emailLogs.recipientEmail, about: emailLogs.inquiryType, at: emailLogs.sentAt }).from(emailLogs).where(eq(emailLogs.template, CONFIRM_LETTER)),
    getNewsletterAudience({ topic: "season2" }),
    db.select({ email: newsletterSubscribers.email }).from(newsletterSubscribers).where(neverConfirmed),
  ]);
  const key = (email: string) => email.trim().toLowerCase();
  const emails = new Set(confirmations.filter((c) => c.about === ASKED_FOR_DATES).map((c) => key(c.email)));
  const among = <T extends { email: string }>(rows: T[]) => rows.filter((r) => emails.has(key(r.email)));
  const asked = among(audience);
  // A sign-up whose own letter is logged is known not to have come from that page.
  const firstLetter = new Map<string, number>();
  for (const c of confirmations) firstLetter.set(key(c.email), Math.min(firstLetter.get(key(c.email)) ?? Infinity, c.at.getTime()));
  const noted = (r: { email: string; createdAt: Date }) => firstLetter.get(key(r.email))! < r.createdAt.getTime() + 3_600_000;
  const maybe = audience.filter((r) => r.source === "other" && !r.name && r.createdAt >= SCHEDULE_ASKS_SINCE && !asked.includes(r) && !noted(r));
  const person = ({ email, name }: { email: string; name: string | null }) => ({ email, name });
  return { people: asked.map(person), maybe: maybe.map(person), unconfirmed: among(pending).length };
}

/**
 * A row nobody has touched since it was made with isActive 0: the sign-up is
 * waiting for its confirmation link. Unsubscribing also writes 0, and moves
 * updatedAt, which is how the two are told apart.
 */
const neverConfirmed = and(eq(newsletterSubscribers.isActive, 0), eq(newsletterSubscribers.updatedAt, newsletterSubscribers.createdAt));

/**
 * Newsletter emails that must not receive this topic (muted, paused, or
 * unsubscribed). A sign-up nobody confirmed is none of these. It counted as
 * one until 2026-12-23, so typing an accepted project's address into the
 * newsletter form, which anyone can do, stopped that project's reminders.
 */
export async function emailsBlockingTopic(topic: EmailTopicKey): Promise<Set<string>> {
  const db = await getDb();
  if (!db) return new Set();
  const column = newsletterSubscribers[EMAIL_TOPICS[topic].column];
  const now = new Date();
  const rows = await db.select({ email: newsletterSubscribers.email })
    .from(newsletterSubscribers)
    .where(or(
      and(eq(newsletterSubscribers.isActive, 0), gt(newsletterSubscribers.updatedAt, newsletterSubscribers.createdAt)),
      eq(column, 0),
      and(
        isNotNull(newsletterSubscribers.marketingPausedUntil),
        gte(newsletterSubscribers.marketingPausedUntil, now),
      ),
    ));
  return new Set(rows.map((row) => row.email.toLowerCase()));
}

export async function updateNewsletterPrefs(
  email: string,
  patch: Partial<{
    isActive: number;
    prefSeasonal: number;
    prefOpenAccess: number;
    prefSeason2: number;
    prefEvents: number;
    notifyRecordings: number;
    marketingPausedUntil: Date | null;
  }>,
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(newsletterSubscribers)
    .set(patch)
    .where(eq(newsletterSubscribers.email, email));
}

/**
 * Someone we write to without a newsletter row (an accepted project, a session
 * sign-up) used the link in our letter to change what they get. Their row keeps
 * that choice, and joins them to nothing they did not ask for: every topic off
 * but the Season's, which is what they were getting. createdAt sits a minute
 * back so that a change in the same second still reads as one (neverConfirmed).
 *
 * A sign-up nobody confirmed counts as no row, and becomes one here. Without
 * that, unsubscribing wrote 0 over 0, MySQL left updatedAt alone, and the
 * letters kept coming (found in review, 2026-12-23).
 */
export async function ensurePrefsRow(email: string) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const onlyTheSeason = { isActive: 1, prefSeasonal: 0, prefOpenAccess: 0, prefEvents: 0, notifyRecordings: 0, prefSeason2: 1 };
  await db.insert(newsletterSubscribers).ignore().values({ email, source: "other", ...onlyTheSeason, createdAt: new Date(Date.now() - 60_000) });
  await db.update(newsletterSubscribers).set({ ...onlyTheSeason, updatedAt: new Date() }).where(and(eq(newsletterSubscribers.email, email), neverConfirmed));
}

export async function unsubscribeNewsletter(email: string) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(newsletterSubscribers)
    .set({ isActive: 0 })
    .where(eq(newsletterSubscribers.email, email));
}

/**
 * They pressed the link in the confirmation letter. What they asked for comes
 * on with it: someone who had stopped a topic, or whose row ensurePrefsRow
 * made, confirmed the newsletter and would then have been sent nothing.
 */
export async function activateNewsletterSubscriber(email: string, alsoDates = false) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(newsletterSubscribers)
    .set({ isActive: 1, prefSeasonal: 1, ...(alsoDates ? { prefSeason2: 1 } : {}) })
    .where(eq(newsletterSubscribers.email, email));
}
