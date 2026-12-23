/**
 * Invite links and share counts.
 *
 * An invite counts when a visitor opens someone's ?ref= link and then opens an
 * account. That is all it does today: no code pays $ReGen for an invite, so no
 * copy may say it does. drizzle/0308_referrals_restore.sql makes the tables.
 *
 * How often recordReferral and attributeSignup can be called is in
 * server/_core/procedure-limits.ts.
 */
import { protectedProcedure, publicProcedure, rateLimited, router } from "../_core/trpc";
import { z } from "zod";
import { getDb } from "../db";
import { shareEvents, referrals, users } from "../../drizzle/schema";
import { eq, and, desc, sql, isNull, gte, lte } from "drizzle-orm";
import { decodeInviteCode } from "@shared/inviteCode";
import { isMissingSchema } from "../lib/schemaTolerance";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/** A visit can turn into a sign-up for this long. The browser remembers the link as long. */
const VISIT_LASTS_MS = 30 * 24 * HOUR;

/**
 * The app reports a sign-up on the first page after it. A day leaves room for a
 * failed first try and still shuts out members who were here before the link.
 */
const NEW_ACCOUNT_MS = 24 * HOUR;

/**
 * Nobody should meet an error because we could not count something: until 0308
 * is applied, a missing table answers `fallback`. Any other failure still throws.
 */
async function whenTablesExist<T>(fallback: T, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (isMissingSchema(err)) return fallback;
    throw err;
  }
}

/** Drizzle wraps the driver's error, so the code can sit on its cause. */
function isDuplicate(err: unknown): boolean {
  const own = err as { code?: string; cause?: { code?: string } } | null;
  return own?.code === "ER_DUP_ENTRY" || own?.cause?.code === "ER_DUP_ENTRY";
}

export const sharingRouter = router({
  // Track a share event (authenticated)
  trackShare: protectedProcedure
    .use(rateLimited({ windowMs: MINUTE, max: 30 }))
    .input(z.object({
      contentType: z.string().max(50),
      contentId: z.string().max(100).optional(),
      platform: z.string().max(50),
      sharedUrl: z.string().max(500).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await getDb();
      if (!database) return { ok: true };
      return whenTablesExist({ ok: true }, async () => {
        await database.insert(shareEvents).values({
          userId: ctx.user.id,
          contentType: input.contentType,
          contentId: input.contentId ?? null,
          platform: input.platform,
          sharedUrl: input.sharedUrl ?? null,
        });
        return { ok: true };
      });
    }),

  /**
   * Someone opened an invite link (public, called on page load). The answer is
   * the same whether or not the code belongs to anyone.
   */
  recordReferral: publicProcedure
    .input(z.object({
      ref: z.string().max(20),
      source: z.string().max(50).optional(),
      context: z.string().max(100).optional(),
      landingUrl: z.string().max(500).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await getDb();
      if (!database) return { ok: true };
      const referrerUserId = decodeInviteCode(input.ref);
      if (referrerUserId === null || referrerUserId === ctx.user?.id) return { ok: true };
      return whenTablesExist({ ok: true }, async () => {
        const [referrer] = await database.select({ id: users.id }).from(users).where(eq(users.id, referrerUserId)).limit(1);
        if (!referrer) return { ok: true };
        await database.insert(referrals).values({
          referrerUserId,
          source: input.source ?? null,
          context: input.context ?? null,
          landingUrl: input.landingUrl ?? null,
        });
        return { ok: true };
      });
    }),

  /**
   * Counts a new member for the person whose link they came through. The app
   * calls this for whoever is signed in and holds an invite code, so the rules
   * live here: not your own link, only a new account, only with a visit from
   * before the account existed, and one inviter per person.
   */
  attributeSignup: protectedProcedure
    .input(z.object({
      ref: z.string().min(1).max(20),
    }))
    .mutation(async ({ ctx, input }) => {
      const notCounted = { ok: true, attributed: false };
      const database = await getDb();
      if (!database) return notCounted;

      const referrerUserId = decodeInviteCode(input.ref);
      if (referrerUserId === null || referrerUserId === ctx.user.id) return notCounted;

      const joinedAt = new Date(ctx.user.createdAt);
      if (Date.now() - joinedAt.getTime() > NEW_ACCOUNT_MS) return notCounted;

      return whenTablesExist(notCounted, async () => {
        const [existing] = await database
          .select({ id: referrals.id })
          .from(referrals)
          .where(eq(referrals.referredUserId, ctx.user.id))
          .limit(1);
        if (existing) return notCounted;

        try {
          // One statement, so two people joining at once can't claim one visit.
          const result = await database
            .update(referrals)
            .set({ referredUserId: ctx.user.id, signedUpAt: joinedAt })
            .where(and(
              eq(referrals.referrerUserId, referrerUserId),
              isNull(referrals.referredUserId),
              gte(referrals.createdAt, new Date(joinedAt.getTime() - VISIT_LASTS_MS)),
              lte(referrals.createdAt, joinedAt),
            ))
            .orderBy(desc(referrals.createdAt))
            .limit(1);
          return { ok: true, attributed: result[0].affectedRows === 1 };
        } catch (err) {
          // Another tab got there first: referredUserId is unique.
          if (isDuplicate(err)) return notCounted;
          throw err;
        }
      });
    }),

  /**
   * The three numbers on the invite card. `available: false` means we have
   * nothing to count with, and the card says so. It must not print a zero.
   */
  myStats: protectedProcedure.query(async ({ ctx }) => {
    const unavailable = { available: false, joined: 0, visits: 0, shares: 0 };
    const database = await getDb();
    if (!database) return unavailable;
    return whenTablesExist(unavailable, async () => {
      const [invites] = await database
        .select({
          joined: sql<string>`COUNT(DISTINCT ${referrals.referredUserId})`,
          visits: sql<string>`COUNT(*)`,
        })
        .from(referrals)
        .where(eq(referrals.referrerUserId, ctx.user.id));
      const [shared] = await database
        .select({ count: sql<string>`COUNT(*)` })
        .from(shareEvents)
        .where(eq(shareEvents.userId, ctx.user.id));
      return {
        available: true,
        joined: Number(invites?.joined ?? 0),
        visits: Number(invites?.visits ?? 0),
        shares: Number(shared?.count ?? 0),
      };
    });
  }),
});
