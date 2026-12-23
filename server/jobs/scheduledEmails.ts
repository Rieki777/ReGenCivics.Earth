/**
 * Member emails an admin wrote ahead of time. Runs every minute on every
 * server (server/_core/index.ts).
 *
 * The row is marked sent only after the provider takes the letter, so two
 * servers ticking together would both find it pending. One server at a time
 * sends, and it reads the list again once it holds the lock.
 */
import * as db from "../db";
import { sendEmail } from "../_core/email";
import { logger } from "../_core/logger";
import { scheduledEmailNextStatus } from "../lib/emailAttempt";
import { emailDocumentFromMarkdown } from "../lib/emailHtml";
import { withJobLock } from "../lib/jobLock";

const log = logger("server");

async function dueNow() {
  const now = new Date();
  return (await db.getDueScheduledEmails()).filter((item) => new Date(item.scheduledFor) <= now);
}

export async function runScheduledEmails(): Promise<void> {
  try {
    // Most minutes have nothing due, and need no lock.
    if ((await dueNow()).length === 0) return;
    await withJobLock("scheduled-emails", async (lock) => {
      for (const item of await dueNow()) {
        if (!(await lock.stillHeld())) return;
        await sendOne(item);
      }
    });
  } catch (err) {
    log.error("ScheduledEmail processor error", err);
  }
}

async function sendOne(item: Awaited<ReturnType<typeof dueNow>>[number]): Promise<void> {
  try {
    const result = await sendEmail({
      to: item.recipientEmail,
      subject: item.subject,
      html: emailDocumentFromMarkdown(item.body),
      template: "scheduled_email",
      // No replyTo: replies route through /connect, not into an inbox.
    });
    const next = scheduledEmailNextStatus(result);
    if (next === "pending") {
      log.warn("ScheduledEmail rate limited, leaving pending", { id: item.id });
      return;
    }
    if (next === "sent") {
      await db.updateScheduledEmailStatus(item.id, "sent", new Date());
      log.info("ScheduledEmail sent", { id: item.id });
    } else {
      await db.updateScheduledEmailStatus(item.id, "failed");
      log.warn("ScheduledEmail not accepted", { id: item.id, status: result.status });
    }
  } catch (err) {
    await db.updateScheduledEmailStatus(item.id, "failed");
    log.error(`ScheduledEmail failed id=${item.id}`, err);
  }
}
