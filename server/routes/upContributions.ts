/**
 * United Planet: the record of contributions (ADR-94). Someone writes what
 * they did, when, and for which Quest or mission. That Quest's Steward or a
 * curator confirms it, or sends it back with a note.
 *
 * Rules this router keeps:
 * - Nobody confirms their own, curators included.
 * - Read by the person who wrote it, that Quest's Steward and the curators.
 *   No public call returns any of it.
 * - Only a waiting one can be confirmed, and only as it read when it was
 *   opened: `version` goes up on every change.
 * - The name is the one its writer gave with it, kept in the row. An account made
 *   by email has none, and an account's name can change after a confirmation.
 * - A confirmed one can't be edited, because the confirmation is of those
 *   words. It can be removed, because the words are its writer's own.
 * - No Stars, and no field for an amount of anything.
 */

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { router, protectedProcedure, rateLimited } from "../_core/trpc";
import { upContributions, upCouncilMembers, upCouncils, upUpgrades, users } from "../../drizzle/schema";
import { UP_QUEST_SLUGS } from "@shared/upGame";
import { isContributionDay, UP_CONTRIBUTION_MAX, UP_CONTRIBUTION_NAME_MAX, UP_CONTRIBUTION_NOTE_MAX, UP_CONTRIBUTIONS_WAITING_MAX } from "@shared/upContribution";
import { asStringArray, cleanText, councilAccess, ensurePassport, firstName, isCurator, requireDb, type UpDb, type UpSessionUser } from "../lib/upAccess";

const questSlugSchema = z.string().max(80).refine((s) => UP_QUEST_SLUGS.includes(s), "Unknown Quest");
const idSchema = z.number().int().positive();

const affected = (result: any): number => Number((Array.isArray(result) ? result[0] : result)?.affectedRows ?? 0);

function changed(): TRPCError {
  return new TRPCError({ code: "CONFLICT", message: "This changed while you were reading it. Here it is again." });
}

/** Whose contributions this person looks after: every Quest's, some Quests', or none. */
async function reviewScope(db: UpDb, user: UpSessionUser): Promise<{ access: "curator" | "steward"; quests: string[] | null } | null> {
  if (await isCurator(db, user)) return { access: "curator", quests: null };
  const rows = await db
    .select({ slug: upCouncils.scopeKey })
    .from(upCouncilMembers)
    .innerJoin(upCouncils, eq(upCouncils.id, upCouncilMembers.councilId))
    .where(and(eq(upCouncilMembers.userId, user.id), eq(upCouncilMembers.kind, "steward"), eq(upCouncilMembers.status, "accepted")));
  // scopeKey is the slug only for the whole Quest's Council, never a bioregional one.
  const quests = [...new Set(rows.map((r) => r.slug))].filter((s) => UP_QUEST_SLUGS.includes(s));
  return quests.length > 0 ? { access: "steward", quests } : null;
}

const inScope = (quests: string[] | null) => (quests ? inArray(upContributions.questSlug, quests) : undefined);

/** The mission a contribution is for, which has to belong to its Quest. */
async function missionId(db: UpDb, questSlug: string, upgradeSlug: string | null, kept: number | null): Promise<number | null> {
  if (!upgradeSlug) return null;
  const rows = await db
    .select({ id: upUpgrades.id, status: upUpgrades.status, questSlugs: upUpgrades.questSlugs })
    .from(upUpgrades)
    .where(eq(upUpgrades.slug, upgradeSlug))
    .limit(1);
  const mission = rows[0];
  // One it already names stays, even if the mission has been retired since.
  if (!mission || (mission.status === "retired" && mission.id !== kept) || !asStringArray(mission.questSlugs).includes(questSlug)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That mission isn't in this Quest." });
  }
  return mission.id;
}

export const upContributionsRouter = router({
  /** What this person wrote down, and how many wait for them to confirm. */
  mine: protectedProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const rows = await db
      .select({
        id: upContributions.id,
        version: upContributions.version,
        name: upContributions.name,
        questSlug: upContributions.questSlug,
        upgradeSlug: upUpgrades.slug,
        upgradeTitle: upUpgrades.title,
        what: upContributions.what,
        doneOn: upContributions.doneOn,
        status: upContributions.status,
        reviewNote: upContributions.reviewNote,
        reviewedAt: upContributions.reviewedAt,
        reviewer: users.name,
        reviewedBy: upContributions.reviewedBy,
      })
      .from(upContributions)
      .leftJoin(upUpgrades, eq(upUpgrades.id, upContributions.upgradeId))
      .leftJoin(users, eq(users.id, upContributions.reviewedBy))
      .where(eq(upContributions.userId, ctx.user.id))
      .orderBy(desc(upContributions.doneOn), desc(upContributions.id))
      .limit(500);
    const scope = await reviewScope(db, ctx.user);
    let toConfirm = 0;
    if (scope) {
      const [n] = await db
        .select({ n: sql<number>`count(*)` })
        .from(upContributions)
        .where(and(eq(upContributions.status, "waiting"), ne(upContributions.userId, ctx.user.id), inScope(scope.quests)));
      toConfirm = Number(n?.n ?? 0);
    }
    return {
      entries: rows.map(({ reviewer, reviewedBy, ...r }) => ({ ...r, reviewedBy: reviewedBy === null ? null : firstName(reviewer) })),
      reviews: scope !== null,
      toConfirm,
    };
  }),

  /** Write one down, or change one that isn't confirmed yet. Either way it waits to be confirmed. */
  save: protectedProcedure
    .use(rateLimited({ windowMs: 60_000, max: 20 }))
    .input(z.object({
      id: idSchema.optional(),
      name: z.string().trim().min(1).max(UP_CONTRIBUTION_NAME_MAX).refine((n) => !n.includes("@"), "Give your name, not an email address."),
      what: z.string().trim().min(3).max(UP_CONTRIBUTION_MAX),
      doneOn: z.string().refine((d) => isContributionDay(d), "Choose the day you did it, today or earlier."),
      questSlug: questSlugSchema,
      upgradeSlug: z.string().min(1).max(120).nullable(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const name = cleanText(input.name, UP_CONTRIBUTION_NAME_MAX);
      if (!name || name.includes("@")) throw new TRPCError({ code: "BAD_REQUEST", message: "Say who did it, so the Steward can tell." });
      const what = cleanText(input.what, UP_CONTRIBUTION_MAX);
      if (!what || what.length < 3) throw new TRPCError({ code: "BAD_REQUEST", message: "Say what you did, in a sentence or two." });

      if (input.id) {
        const [mine] = await db
          .select({ upgradeId: upContributions.upgradeId })
          .from(upContributions)
          .where(and(eq(upContributions.id, input.id), eq(upContributions.userId, ctx.user.id)))
          .limit(1);
        if (!mine) throw new TRPCError({ code: "NOT_FOUND", message: "That contribution isn't here any more." });
        const upgradeId = await missionId(db, input.questSlug, input.upgradeSlug, mine.upgradeId);
        const result = await db
          .update(upContributions)
          .set({
            name, what, doneOn: input.doneOn, questSlug: input.questSlug, upgradeId,
            status: "waiting", reviewedBy: null, reviewedAt: null, reviewNote: null,
            version: sql`${upContributions.version} + 1`,
          })
          .where(and(eq(upContributions.id, input.id), eq(upContributions.userId, ctx.user.id), ne(upContributions.status, "confirmed")));
        if (affected(result) === 0) throw new TRPCError({ code: "CONFLICT", message: "This one was confirmed, so its words stay as they are." });
        return { id: input.id };
      }

      const upgradeId = await missionId(db, input.questSlug, input.upgradeSlug, null);
      const [waiting] = await db
        .select({ n: sql<number>`count(*)` })
        .from(upContributions)
        .where(and(eq(upContributions.userId, ctx.user.id), eq(upContributions.status, "waiting")));
      if (Number(waiting?.n ?? 0) >= UP_CONTRIBUTIONS_WAITING_MAX) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `You have ${UP_CONTRIBUTIONS_WAITING_MAX} waiting to be confirmed. Add more once some of them are.` });
      }
      await ensurePassport(db, ctx.user.id);
      const result: any = await db.insert(upContributions).values({ userId: ctx.user.id, name, questSlug: input.questSlug, upgradeId, what, doneOn: input.doneOn });
      return { id: Number((Array.isArray(result) ? result[0] : result)?.insertId) };
    }),

  /** Take one's own away, confirmed or not. */
  remove: protectedProcedure
    .use(rateLimited({ windowMs: 60_000, max: 30 }))
    .input(z.object({ id: idSchema }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await db.delete(upContributions).where(and(eq(upContributions.id, input.id), eq(upContributions.userId, ctx.user.id)));
      return { ok: true };
    }),

  /** Everything waiting that this person may confirm, longest wait first. Null when that isn't theirs to do. */
  waiting: protectedProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const scope = await reviewScope(db, ctx.user);
    if (!scope) return null;
    const rows = await db
      .select({
        id: upContributions.id,
        version: upContributions.version,
        userId: upContributions.userId,
        questSlug: upContributions.questSlug,
        upgradeSlug: upUpgrades.slug,
        upgradeTitle: upUpgrades.title,
        what: upContributions.what,
        doneOn: upContributions.doneOn,
        sentAt: upContributions.updatedAt,
        who: upContributions.name,
      })
      .from(upContributions)
      .leftJoin(upUpgrades, eq(upUpgrades.id, upContributions.upgradeId))
      .where(and(eq(upContributions.status, "waiting"), inScope(scope.quests)))
      .orderBy(asc(upContributions.updatedAt), asc(upContributions.id))
      .limit(200);
    return {
      access: scope.access,
      quests: scope.quests,
      entries: rows.map(({ userId, ...r }) => ({ ...r, isYours: userId === ctx.user.id })),
    };
  }),

  /** Confirm it, send it back with a note, or take back a decision just made. */
  decide: protectedProcedure
    .use(rateLimited({ windowMs: 60_000, max: 60 }))
    .input(z.discriminatedUnion("decision", [
      z.object({ decision: z.literal("confirm"), id: idSchema, version: idSchema }),
      z.object({ decision: z.literal("send_back"), id: idSchema, version: idSchema, note: z.string().trim().min(3).max(UP_CONTRIBUTION_NOTE_MAX) }),
      z.object({ decision: z.literal("undo"), id: idSchema, version: idSchema }),
    ]))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const [row] = await db
        .select({ userId: upContributions.userId, questSlug: upContributions.questSlug })
        .from(upContributions)
        .where(eq(upContributions.id, input.id))
        .limit(1);
      // One answer for "gone" and "not yours to see", so an id tells nobody anything.
      if (!row || !(await councilAccess(db, ctx.user, row.questSlug))) {
        throw new TRPCError({ code: "NOT_FOUND", message: "That contribution isn't waiting for you." });
      }
      if (row.userId === ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "Someone else confirms yours." });

      const note = input.decision === "send_back" ? cleanText(input.note, UP_CONTRIBUTION_NOTE_MAX) : null;
      if (input.decision === "send_back" && !note) throw new TRPCError({ code: "BAD_REQUEST", message: "Say what would help." });
      const same = and(
        eq(upContributions.id, input.id),
        eq(upContributions.version, input.version),
        eq(upContributions.questSlug, row.questSlug),
        ne(upContributions.userId, ctx.user.id),
      );
      const version = sql`${upContributions.version} + 1`;
      const result =
        input.decision === "undo"
          ? await db
              .update(upContributions)
              .set({ status: "waiting", reviewedBy: null, reviewedAt: null, reviewNote: null, version })
              .where(and(same, ne(upContributions.status, "waiting"), eq(upContributions.reviewedBy, ctx.user.id)))
          : await db
              .update(upContributions)
              .set({ status: input.decision === "confirm" ? "confirmed" : "sent_back", reviewedBy: ctx.user.id, reviewedAt: new Date(), reviewNote: note, version })
              .where(and(same, eq(upContributions.status, "waiting")));
      if (affected(result) === 0) throw changed();
      return { version: input.version + 1 };
    }),
});
