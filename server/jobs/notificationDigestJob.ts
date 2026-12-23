/**
 * Daily notification digest: batches unread, un-emailed notifications into
 * one "while you were away" email per user, honoring per-type prefs
 * (cadence 'daily') and the global emailDigestFrequency 'never' switch.
 *
 * Deterministic aggregation, zero LLM (STEERING §11). Registered as a
 * 24h interval in server/_core/index.ts next to the weekly digest job.
 * Included rows get emailedAt stamped after the send, so a later run never
 * re-emails an event. The stamp comes too late to stop two runs at once, so
 * one server at a time does the work (server/lib/jobLock.ts).
 */
import { and, gte, inArray, isNull, eq, asc } from "drizzle-orm";
import { getDb, isUserBanned } from "../db";
import { notifications, users } from "../../drizzle/schema";
import {
  loadEmailPrefs,
  digestWants,
  renderDigestEmail,
  CAMPAIGN_NOTIFICATION_TYPES,
  type DigestItem,
} from "../lib/notification-email";
import { withJobLock, type JobLock, type JobNotRun } from "../lib/jobLock";

// Campaign notices join the digest for people who chose a daily cadence,
// and campaign_update always lands here (cadenceFor downgrades it).
const DIGESTABLE_TYPES = [
  "mention", "forum_reply", "guide_reply", "gratitude",
  ...CAMPAIGN_NOTIFICATION_TYPES,
] as const;
const LOOKBACK_DAYS = 3;

export async function runNotificationDigestJob(): Promise<{ notRun?: JobNotRun }> {
  if (process.env.VITEST || process.env.NODE_ENV === "test") return {};
  const run = await withJobLock("notification-digest", sendNotificationDigests);
  return run.ran ? {} : { notRun: run.reason };
}

async function sendNotificationDigests(lock: JobLock): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const since = new Date(Date.now() - LOOKBACK_DAYS * 24 * 60 * 60 * 1000);
  const rows = await db
    .select({
      id: notifications.id,
      userId: notifications.userId,
      type: notifications.type,
      title: notifications.title,
      link: notifications.link,
      createdAt: notifications.createdAt,
      email: users.email,
      name: users.name,
    })
    .from(notifications)
    .innerJoin(users, eq(users.id, notifications.userId))
    .where(
      and(
        inArray(notifications.type, [...DIGESTABLE_TYPES]),
        isNull(notifications.emailedAt),
        eq(notifications.isRead, 0),
        gte(notifications.createdAt, since)
      )
    )
    .orderBy(asc(notifications.createdAt));

  const byUser = new Map<number, typeof rows>();
  for (const row of rows) {
    if (!row.email) continue;
    const list = byUser.get(row.userId) ?? [];
    list.push(row);
    byUser.set(row.userId, list);
  }
  if (byUser.size === 0) {
    console.log("[NotificationDigestJob] nothing to send");
    return;
  }

  const { sendEmail, toAbsoluteUrl } = await import("../_core/email");
  const { createEmailLog } = await import("../emailTracking");

  let sent = 0;
  for (const [userId, userRows] of byUser) {
    if (!(await lock.stillHeld())) break;
    try {
      // Profile prefs, or the users row for an account with no profile.
      const { prefs, paused } = await loadEmailPrefs(userId);
      if (paused) continue;
      // Daily-cadence rows, plus immediate ones whose email never went out.
      const wanted = userRows.filter((r) => digestWants(r.type, r.createdAt, prefs));
      if (wanted.length === 0) continue;
      if (await isUserBanned(userId)) continue;

      const items: DigestItem[] = wanted.map((r) => ({
        id: r.id,
        type: r.type,
        title: r.title,
        link: r.link,
        createdAt: r.createdAt,
      }));
      const toUrl = (path: string) =>
        toAbsoluteUrl(path, { campaign: "notification-digest", medium: "digest" });
      const html = renderDigestEmail({ items, toUrl });
      const subject =
        items.length === 1
          ? items[0].title
          : `${items.length} things happened while you were away`;

      let emailLogId: number | undefined;
      try {
        emailLogId = await createEmailLog({
          recipientEmail: userRows[0].email!,
          recipientName: userRows[0].name ?? undefined,
          subject,
          template: "notification-digest",
        });
      } catch { /* log row is best-effort */ }

      const { id: sentId } = await sendEmail({
        to: userRows[0].email!,
        subject,
        html,
        template: "notification-digest",
        recipientName: userRows[0].name ?? undefined,
        emailLogId,
      });
      // Held by the hourly cap or EMAIL_HOLD: leave the rows for the next run.
      if (!sentId) continue;

      await db
        .update(notifications)
        .set({ emailedAt: new Date() })
        .where(inArray(notifications.id, items.map((i) => i.id)));
      sent++;

      // Gentle pacing under the Resend rate limiter.
      await new Promise((r) => setTimeout(r, 300));
    } catch (err) {
      console.error(`[NotificationDigestJob] failed for user ${userId}`, err);
    }
  }
  console.log(`[NotificationDigestJob] sent ${sent} digests (${byUser.size} candidates)`);
}
