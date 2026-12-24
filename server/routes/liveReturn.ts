/**
 * Admin > Events: bring the Season's sessions back after a pause, and send the
 * letter that says so. Two presses on purpose: the first writes to nobody.
 */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { adminProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { logger } from "../_core/logger";
import { RETURN_SERIES } from "@shared/returnLetter";
import { ACTIVE_SEASON, SEASON_SCHEDULES, SEASON_SLOT_KEYS } from "@shared/seasonSchedule";
import { pressSend, returnLetterCard, runReturnLetter, stopLetter } from "../lib/returnLetter";
import { bringSeasonBack, seasonReturnState } from "../lib/seasonReturn";

const log = logger("live-return");
const season = SEASON_SCHEDULES[ACTIVE_SEASON];
const seriesInput = z.object({ series: z.enum(RETURN_SERIES) });

export const liveReturnRouter = router({
  /** The weeks still to come and the time the vote gives, for the dates form. */
  adminState: adminProcedure.query(async () => {
    const database = await getDb();
    if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return seasonReturnState(database, season);
  }),

  /** Save the dates the admin is looking at, turn their reminders on and lift the pause. All or nothing. */
  adminBringBack: adminProcedure
    .input(z.object({
      slot: z.object({ key: z.enum(SEASON_SLOT_KEYS), hourPT: z.number().int().min(0).max(23) }),
      byHand: z.boolean(),
      weeks: z.array(z.object({ week: z.number().int().min(1).max(53), day: z.string().max(10) })).min(1).max(53),
    }))
    .mutation(({ input }) => bringSeasonBack(season, input)),

  /** The letter as it would go out now, who it goes to, and how far it has got. */
  adminLetter: adminProcedure.input(seriesInput).query(({ input }) => returnLetterCard(input.series)),

  /** Send it. Answers at once; the site writes to one person a second from here. */
  adminSendLetter: adminProcedure
    .input(seriesInput.extend({
      returnId: z.number().int().positive(),
      /** The dates in the letter on screen. If they have moved since, nothing is sent. */
      facts: z.object({
        slotLabel: z.string().max(100),
        voteOpen: z.boolean(),
        sessions: z.array(z.object({ title: z.string().max(300), week: z.number().int().nullable(), start: z.string().max(40) })).min(1).max(60).readonly(),
      }),
      /** Also to the newsletter members who may have asked for the dates. */
      maybe: z.boolean().default(false),
    }))
    .mutation(async ({ ctx, input }) => {
      await pressSend(input.series, { returnId: input.returnId, facts: input.facts, maybe: input.maybe, adminId: ctx.user.id });
      void runReturnLetter(input.series).catch((err) => log.error("letter run failed; the timer goes on with it", err));
      return { ok: true as const };
    }),

  /** Stop it before the next person. The sessions stay as they are, and another press reaches only the rest. */
  adminStopLetter: adminProcedure.input(seriesInput).mutation(async ({ ctx, input }) => {
    await stopLetter(input.series, ctx.user.id);
    return { ok: true as const };
  }),
});
