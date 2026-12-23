// server/routes/villageCampaigns.ts
//
// Village campaigns on the hub (ADR-87). A village is the record for its own
// crowdpool campaign; the hub only shows the signed document it shares. So
// there is no write here for a visitor at all: no offer, no pledge, no form.
// The public reads take an id and nothing else, and the fetcher dials only
// origins an admin linked (server/lib/village-share.ts, share-contract.md).
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { adminProcedure, publicProcedure, router } from "../_core/trpc";
import {
  acceptNewKey,
  adminListLinks,
  getVillageCampaign,
  linkVillageCampaign,
  listVillageCampaigns,
  refreshLink,
  unlinkVillageCampaign,
  villageCampaignNames,
} from "../lib/village-share";

const idInput = z.object({ id: z.number().int().positive().max(2_147_483_647) });

export const villageCampaignsRouter = router({
  /** The gallery's cards: no money, no names. */
  list: publicProcedure.query(() => listVillageCampaigns()),

  /** One campaign for its page, names left out. Starts a refresh when one is due. */
  get: publicProcedure.input(idInput).query(async ({ input }) => {
    const view = await getVillageCampaign(input.id);
    if (!view) throw new TRPCError({ code: "NOT_FOUND", message: "This village campaign isn't shared here right now." });
    return view;
  }),

  /** The co-founders who chose to be named, for a visitor who taps to see them. */
  names: publicProcedure.input(idInput).query(({ input }) => villageCampaignNames(input.id)),

  // ── Admin ──
  adminList: adminProcedure.query(() => adminListLinks()),

  link: adminProcedure
    .input(z.object({ address: z.string().trim().min(10).max(512) }))
    .mutation(({ input, ctx }) => linkVillageCampaign(input.address, ctx.user.id)),

  refresh: adminProcedure.input(idInput).mutation(async ({ input }) => ({ event: await refreshLink(input.id) })),

  acceptKey: adminProcedure.input(idInput).mutation(({ input }) => acceptNewKey(input.id)),

  unlink: adminProcedure.input(idInput).mutation(async ({ input }) => {
    await unlinkVillageCampaign(input.id);
    return { ok: true as const };
  }),
});
