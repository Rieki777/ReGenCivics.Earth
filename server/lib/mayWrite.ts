/**
 * Who may write to other members.
 *
 * "Ban User" in Admin used to stop letters going out to somebody and nothing
 * else: they could still post, reply, react and write to anyone (found in the
 * review of 2026-12-23). Every place where a member's words or reactions reach
 * another member is built from `writingProcedure`, so a ban stops all of it.
 */
import { TRPCError } from "@trpc/server";
import { protectedProcedure } from "../_core/trpc";
import { isUserBanned } from "../db";
import { CANT_WRITE_MSG } from "@shared/const";

export async function assertMayWrite(userId: number): Promise<void> {
  if (await isUserBanned(userId)) throw new TRPCError({ code: "FORBIDDEN", message: CANT_WRITE_MSG });
}

/** A signed-in member writing or reacting where others will see it. */
export const writingProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  await assertMayWrite(ctx.user.id);
  return next();
});
