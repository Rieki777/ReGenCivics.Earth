/**
 * Who may write to other members, and to whom.
 *
 * "Ban User" in Admin used to stop letters going out to somebody and nothing
 * else: they could still post, reply, react and write to anyone (found in the
 * review of 2026-12-23). A question that puts a member's words or reactions
 * before others as it is answered is built from `writingProcedure`, and
 * server/mayWrite.test.ts names each one.
 *
 * What a ban leaves open, so that nobody is locked out of what is theirs:
 * their own name, bio and settings (they must be able to take their details
 * down), their own applications, projects and campaigns, their votes and
 * objections in governance, and work an admin reads before anybody else does.
 */
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { CANT_WRITE_MSG } from "@shared/const";
import { forumUserMutes } from "../../drizzle/schema";
import { protectedProcedure } from "../_core/trpc";
import { getDb, isUserBanned } from "../db";

/** What somebody reads when the person they write to has muted them. */
export const NOT_TAKING_MESSAGES = "This person isn't taking messages from you.";

type Asking = Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">;

/** Whether `ownerId` has muted `otherId` everywhere. A mute of notifications alone, or of the feed, still lets them write. */
export async function hasMuted(db: Asking, ownerId: number, otherId: number): Promise<boolean> {
  const rows = await db
    .select({ id: forumUserMutes.id })
    .from(forumUserMutes)
    .where(and(eq(forumUserMutes.userId, ownerId), eq(forumUserMutes.mutedUserId, otherId), eq(forumUserMutes.scope, "both")))
    .limit(1);
  return rows.length > 0;
}

/** For words that land with one person: a message, gratitude, a vouch, an endorsement. */
export async function assertTakesWordsFrom(db: Asking, ownerId: number, writerId: number): Promise<void> {
  if (await hasMuted(db, ownerId, writerId)) throw new TRPCError({ code: "FORBIDDEN", message: NOT_TAKING_MESSAGES });
}

export async function assertMayWrite(userId: number): Promise<void> {
  if (await isUserBanned(userId)) throw new TRPCError({ code: "FORBIDDEN", message: CANT_WRITE_MSG });
}

/** A signed-in member writing or reacting where others will see it. */
export const writingProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  await assertMayWrite(ctx.user.id);
  return next();
});
