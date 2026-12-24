/**
 * United Planet: Quest Councils, the people standing for them, and Quest
 * Partner letters.
 *
 * Rules this router keeps (Lucian Tarnowski, 2026-12-22):
 * - A Quest opens with a founding Council of up to twelve, invited by its
 *   Steward or by United Planet, or recommended by Gaians.
 * - A name is public only after that person says yes, and goes when they step
 *   down. Someone standing for a Council is public only once a curator or the
 *   Steward lists them. Recommendations are never public.
 * - Standing behind someone tells the people who invite who is trusted. It is
 *   a count and never a vote, and it decides nothing by itself.
 * - Councils approve roles, never membership of a Quest: nothing here gates
 *   signals, teams or passports.
 * - No money moves. A Partner's letter is an expression of interest; budgets
 *   are typed in by curators and live in the database, never in this
 *   repository. Every money question goes to the legal session first.
 *
 * Private links follow server/lib/offer-status.ts: hashed at rest, shown once,
 * carried in the URL fragment, read through POST, one answer for any bad link.
 */

import { createHash } from "node:crypto";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { router, publicProcedure, protectedProcedure, rateLimited } from "../_core/trpc";
import { getDb } from "../db";
import {
  bioregions,
  upCouncilBacking,
  upCouncilMembers,
  upCouncilRecommendations,
  upCouncils,
  upCouncilStanding,
  upPartnerLetters,
  upPartnerPacks,
  upPassports,
  upPastGames,
  upSignals,
  upUpgrades,
  users,
  type UpCouncilMemberRow,
  type UpPartnerLine,
  type UpPartnerPackRow,
} from "../../drizzle/schema";
import { UP_COUNCIL_ROLE_KEYS, UP_QUEST_SLUGS } from "@shared/upGame";
import {
  councilPlaces,
  councilScopeKey,
  missingPerspectives,
  namedBioregions,
  sortCouncilMembers,
  UP_COUNCIL_PERSPECTIVE_KEYS,
  UP_PARTNER_CURRENCIES,
  UP_PARTNER_INTEREST_KEYS,
  type UpCouncilKind,
} from "@shared/upCouncil";
import {
  asJsonArray,
  asStringArray,
  assertCurator,
  cleanText,
  clearStanding,
  councilAccess,
  ensurePassport,
  firstName,
  linkNotOpen,
  newPrivateLink,
  privateTokenHash,
  requireDb,
  type UpDb,
  type UpSessionUser,
} from "../lib/upAccess";

const questSlugSchema = z.string().max(80).refine((s) => UP_QUEST_SLUGS.includes(s), "Unknown Quest");
const idSchema = z.number().int().positive();
/** Any string: a malformed token has to get the same answer as an unknown one. */
const tokenSchema = z.string();
const perspectiveSchema = z.array(z.string().refine((k) => UP_COUNCIL_PERSPECTIVE_KEYS.includes(k), "Unknown")).max(6);

const viewLink = rateLimited({ windowMs: 15 * 60_000, max: 60 });
const answerLink = rateLimited({ windowMs: 15 * 60_000, max: 10 });
const writeSome = rateLimited({ windowMs: 60_000, max: 10 });
const manageRate = rateLimited({ windowMs: 60_000, max: 40 });

type Tx = Parameters<Parameters<UpDb["transaction"]>[0]>[0];

function badRequest(message: string): TRPCError {
  return new TRPCError({ code: "BAD_REQUEST", message });
}

async function assertCouncilAccess(db: UpDb, user: UpSessionUser, questSlug: string): Promise<"curator" | "steward"> {
  const access = await councilAccess(db, user, questSlug);
  if (!access) throw new TRPCError({ code: "FORBIDDEN", message: "Only this Quest's Steward and United Planet's curators can do this." });
  return access;
}

async function requireBioregion(db: UpDb, id: number): Promise<{ id: number; name: string }> {
  const rows = await db
    .select({ id: bioregions.id, name: bioregions.name })
    .from(bioregions)
    .where(and(eq(bioregions.id, id), eq(bioregions.approved, 1)))
    .limit(1);
  if (!rows[0]) throw badRequest("That bioregion isn't on the list.");
  return rows[0];
}

/** The Council for a Quest, or for a Quest in one bioregion, made on first use. */
async function ensureCouncil(db: UpDb | Tx, questSlug: string, bioregionId: number | null, openedBy: number): Promise<number> {
  const scopeKey = councilScopeKey(questSlug, bioregionId);
  await db
    .insert(upCouncils)
    .values({ scopeKey, questSlug, bioregionId, openedBy })
    .onDuplicateKeyUpdate({ set: { scopeKey: sql`scopeKey` } });
  const rows = await db.select({ id: upCouncils.id }).from(upCouncils).where(eq(upCouncils.scopeKey, scopeKey)).limit(1);
  return rows[0].id;
}

/** An invitation whose link has ended no longer holds a place. */
function isHeld(m: Pick<UpCouncilMemberRow, "status" | "tokenExpiresAt">, now: number): boolean {
  return m.status === "invited" && Boolean(m.tokenExpiresAt) && new Date(m.tokenExpiresAt!).getTime() > now;
}

const publicMember = (m: UpCouncilMemberRow) => ({
  id: m.id,
  name: m.name,
  kind: m.kind as UpCouncilKind,
  councilRole: m.councilRole,
  line: m.line,
  organisation: m.organisation,
  isFounding: Boolean(m.isFounding),
  joinedAt: m.respondedAt ? new Date(m.respondedAt).getTime() : 0,
});

/**
 * The bioregions where this Quest's people live. Names only: with counts, or
 * a total for the rest, two Quests that share an Upgrade could be compared to
 * work out where one or two people live.
 */
async function questBioregions(db: UpDb, questSlug: string): Promise<{ id: number; name: string }[]> {
  const upgrades = await db
    .select({ id: upUpgrades.id, questSlugs: upUpgrades.questSlugs })
    .from(upUpgrades)
    .where(sql`${upUpgrades.status} <> 'retired'`);
  const ids = upgrades.filter((u) => asStringArray(u.questSlugs).includes(questSlug)).map((u) => u.id);
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: bioregions.id, name: bioregions.name, people: sql<number>`count(distinct ${upSignals.userId})` })
    .from(upSignals)
    .innerJoin(upPassports, eq(upPassports.userId, upSignals.userId))
    .innerJoin(bioregions, eq(bioregions.id, upPassports.bioregionId))
    .where(and(inArray(upSignals.upgradeId, ids), eq(bioregions.approved, 1)))
    .groupBy(bioregions.id, bioregions.name);
  return namedBioregions(rows.map((r) => ({ id: r.id, name: r.name, people: Number(r.people) })));
}

const partnerLineSchema = z.object({
  label: z.string().trim().min(1).max(200),
  amount: z.number().int().min(0).max(100_000_000),
  note: z.string().max(400).nullable(),
});

function cleanLines(lines: z.infer<typeof partnerLineSchema>[]): UpPartnerLine[] {
  return lines.flatMap((l) => {
    const label = cleanText(l.label, 200);
    return label ? [{ label, amount: l.amount, note: cleanText(l.note, 400) }] : [];
  });
}

function readLines(value: unknown): UpPartnerLine[] {
  return asJsonArray(value).flatMap((v) => {
    const l = v as Partial<UpPartnerLine> | null;
    return l && typeof l.label === "string" && typeof l.amount === "number" ? [{ label: l.label, amount: l.amount, note: typeof l.note === "string" ? l.note : null }] : [];
  });
}

/** The open pack behind a private link, or the one answer every bad link gets. */
async function packByToken(db: UpDb, token: string) {
  const tokenHash = privateTokenHash(token);
  if (!tokenHash) throw linkNotOpen();
  const rows = await db.select().from(upPartnerPacks).where(eq(upPartnerPacks.tokenHash, tokenHash)).limit(1);
  const pack = rows[0];
  if (!pack || pack.status !== "open" || !pack.tokenExpiresAt || new Date(pack.tokenExpiresAt).getTime() <= Date.now()) throw linkNotOpen();
  return pack;
}

/** Letters one private link may send. An organisation has a few people; a leaked link has many. */
const LETTERS_PER_LINK = 5;

/** Changes whenever what a letter answers changes, so nobody signs a budget they haven't seen. */
function packVersion(pack: Pick<UpPartnerPackRow, "questSlug" | "organisation" | "currency" | "lines">): string {
  return createHash("sha256")
    .update(JSON.stringify([pack.questSlug, pack.organisation, pack.currency, readLines(pack.lines)]))
    .digest("hex")
    .slice(0, 16);
}

const manageRouter = router({
  /** How many things wait for a curator, Quest by Quest. */
  summary: protectedProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    await assertCurator(db, ctx.user);
    const standing = await db
      .select({ questSlug: upCouncilStanding.questSlug, n: sql<number>`count(*)` })
      .from(upCouncilStanding)
      .where(eq(upCouncilStanding.status, "waiting"))
      .groupBy(upCouncilStanding.questSlug);
    const recommended = await db
      .select({ questSlug: upCouncilRecommendations.questSlug, n: sql<number>`count(*)` })
      .from(upCouncilRecommendations)
      .where(eq(upCouncilRecommendations.status, "new"))
      .groupBy(upCouncilRecommendations.questSlug);
    const waiting: Record<string, number> = {};
    for (const row of [...standing, ...recommended]) waiting[row.questSlug] = (waiting[row.questSlug] ?? 0) + Number(row.n);
    return { waiting };
  }),

  /** Everything the people who gather a Quest's Council work with. */
  overview: protectedProcedure.input(z.object({ questSlug: questSlugSchema })).query(async ({ ctx, input }) => {
    const db = await requireDb();
    const access = await assertCouncilAccess(db, ctx.user, input.questSlug);
    const now = Date.now();
    const councils = await db
      .select({ id: upCouncils.id, bioregionId: upCouncils.bioregionId, bioregionName: bioregions.name })
      .from(upCouncils)
      .leftJoin(bioregions, eq(bioregions.id, upCouncils.bioregionId))
      .where(eq(upCouncils.questSlug, input.questSlug))
      .orderBy(upCouncils.id);
    const members = councils.length
      ? await db
          .select()
          .from(upCouncilMembers)
          .where(and(inArray(upCouncilMembers.councilId, councils.map((c) => c.id)), inArray(upCouncilMembers.status, ["invited", "accepted", "declined"])))
          .orderBy(upCouncilMembers.id)
      : [];
    const standing = await db.select().from(upCouncilStanding).where(eq(upCouncilStanding.questSlug, input.questSlug)).orderBy(upCouncilStanding.createdAt);
    const backing = await db
      .select({ standingId: upCouncilBacking.standingId, n: sql<number>`count(*)` })
      .from(upCouncilBacking)
      .where(eq(upCouncilBacking.questSlug, input.questSlug))
      .groupBy(upCouncilBacking.standingId);
    const behind = new Map(backing.map((b) => [b.standingId, Number(b.n)]));
    const recommendations = await db
      .select({
        id: upCouncilRecommendations.id,
        name: upCouncilRecommendations.name,
        why: upCouncilRecommendations.why,
        contact: upCouncilRecommendations.contact,
        status: upCouncilRecommendations.status,
        byName: users.name,
        createdAt: upCouncilRecommendations.createdAt,
      })
      .from(upCouncilRecommendations)
      .leftJoin(users, eq(users.id, upCouncilRecommendations.recommendedBy))
      .where(and(eq(upCouncilRecommendations.questSlug, input.questSlug), eq(upCouncilRecommendations.status, "new")))
      .orderBy(desc(upCouncilRecommendations.createdAt))
      .limit(200);

    return {
      access,
      councils: councils.map((c) => {
        const own = members.filter((m) => m.councilId === c.id);
        const accepted = own.filter((m) => m.status === "accepted");
        return {
          id: c.id,
          bioregionId: c.bioregionId,
          bioregionName: c.bioregionName,
          places: councilPlaces({ accepted: accepted.length, invited: own.filter((m) => isHeld(m, now)).length }),
          missing: missingPerspectives(accepted.map((m) => ({ perspectives: asStringArray(m.perspectives) }))),
          members: sortCouncilMembers(accepted.map(publicMember)),
          invitations: own
            .filter((m) => m.status !== "accepted")
            .map((m) => ({ id: m.id, name: m.name, kind: m.kind as UpCouncilKind, declined: m.status === "declined", ended: m.status === "invited" && !isHeld(m, now) })),
        };
      }),
      standing: standing.map((s) => ({ id: s.id, name: s.name, line: s.line, status: s.status, behind: behind.get(s.id) ?? 0 })),
      recommendations: recommendations.map((r) => ({ ...r, byName: firstName(r.byName) })),
    };
  }),

  /** Open a Council for the Quest in one bioregion. It shows on the Quest's page as being gathered. */
  openBioregional: protectedProcedure
    .use(manageRate)
    .input(z.object({ questSlug: questSlugSchema, bioregionId: idSchema }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertCouncilAccess(db, ctx.user, input.questSlug);
      const place = await requireBioregion(db, input.bioregionId);
      return { id: await ensureCouncil(db, input.questSlug, place.id, ctx.user.id), name: place.name };
    }),

  /**
   * Invite someone onto a Council. Returns the private link's path once; the
   * person who invites sends it themself. No email goes out from here.
   */
  invite: protectedProcedure
    .use(manageRate)
    .input(
      z.object({
        questSlug: questSlugSchema,
        bioregionId: idSchema.nullable(),
        name: z.string().trim().min(1).max(200),
        kind: z.enum(["member", "steward", "partner"]),
        councilRole: z.string().refine((k) => UP_COUNCIL_ROLE_KEYS.includes(k), "Unknown Council role").nullable(),
        line: z.string().max(240).nullable(),
        organisation: z.string().max(200).nullable(),
        personalNote: z.string().max(1000).nullable(),
        standingId: idSchema.nullable().optional(),
        recommendationId: idSchema.nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const access = await assertCouncilAccess(db, ctx.user, input.questSlug);
      if (input.kind === "steward" && access !== "curator") {
        throw new TRPCError({ code: "FORBIDDEN", message: "United Planet names each Quest's Steward." });
      }
      const name = cleanText(input.name, 200);
      if (!name) throw badRequest("An invitation needs a name.");
      const organisation = cleanText(input.organisation, 200);
      if (input.kind === "partner" && !organisation) throw badRequest("A Quest Partner is an organisation: add its name.");
      if (input.bioregionId !== null) await requireBioregion(db, input.bioregionId);
      const link = newPrivateLink();

      const id = await db.transaction(async (tx) => {
        const councilId = await ensureCouncil(tx, input.questSlug, input.bioregionId, ctx.user.id);
        // Everyone inviting to this Council queues here, so twelve stays twelve.
        await tx.select({ id: upCouncils.id }).from(upCouncils).where(eq(upCouncils.id, councilId)).for("update");
        const now = Date.now();
        const current = await tx
          .select()
          .from(upCouncilMembers)
          .where(and(eq(upCouncilMembers.councilId, councilId), inArray(upCouncilMembers.status, ["accepted", "invited"])));
        const active = current.filter((m) => m.status === "accepted" || isHeld(m, now));
        const places = councilPlaces({
          accepted: active.filter((m) => m.status === "accepted").length,
          invited: active.filter((m) => m.status === "invited").length,
        });
        if (places.open === 0) throw new TRPCError({ code: "CONFLICT", message: "All twelve places are taken or held by an invitation." });
        if (input.kind !== "member" && active.some((m) => m.kind === input.kind)) {
          throw new TRPCError({
            code: "CONFLICT",
            message: input.kind === "steward" ? "This Council already has a Steward, or one invited." : "This Council already has a Quest Partner, or one invited.",
          });
        }
        let standingId: number | null = null;
        if (input.standingId) {
          const rows = await tx
            .select({ id: upCouncilStanding.id })
            .from(upCouncilStanding)
            .where(and(eq(upCouncilStanding.id, input.standingId), eq(upCouncilStanding.questSlug, input.questSlug)))
            .limit(1);
          standingId = rows[0]?.id ?? null;
          if (standingId) await tx.update(upCouncilStanding).set({ status: "invited", reviewedBy: ctx.user.id }).where(eq(upCouncilStanding.id, standingId));
        }
        if (input.recommendationId) {
          await tx
            .update(upCouncilRecommendations)
            .set({ status: "invited" })
            .where(and(eq(upCouncilRecommendations.id, input.recommendationId), eq(upCouncilRecommendations.questSlug, input.questSlug)));
        }
        const result: any = await tx.insert(upCouncilMembers).values({
          councilId,
          name,
          kind: input.kind,
          councilRole: input.councilRole,
          line: cleanText(input.line, 240),
          organisation,
          personalNote: cleanText(input.personalNote, 1000),
          tokenHash: link.tokenHash,
          tokenExpiresAt: link.tokenExpiresAt,
          invitedBy: ctx.user.id,
          standingId,
        });
        return Number((Array.isArray(result) ? result[0] : result)?.insertId);
      });
      return { id, path: `/council-invitation#${link.token}` };
    }),

  /** A fresh link for an invitation nobody has answered. The old link stops working. */
  renewInvitation: protectedProcedure.use(manageRate).input(z.object({ memberId: idSchema })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    const target = await invitationToManage(db, ctx.user, input.memberId);
    if (target.status !== "invited") throw invitationNotFound();
    const link = newPrivateLink();
    await db.transaction(async (tx) => {
      await tx.select({ id: upCouncils.id }).from(upCouncils).where(eq(upCouncils.id, target.councilId)).for("update");
      const now = Date.now();
      const others = (
        await tx
          .select()
          .from(upCouncilMembers)
          .where(and(eq(upCouncilMembers.councilId, target.councilId), inArray(upCouncilMembers.status, ["accepted", "invited"])))
      ).filter((m) => m.id !== target.id && (m.status === "accepted" || isHeld(m, now)));
      if (target.kind !== "member" && others.some((m) => m.kind === target.kind)) {
        throw new TRPCError({ code: "CONFLICT", message: target.kind === "steward" ? "This Council already has a Steward, or one invited." : "This Council already has a Quest Partner, or one invited." });
      }
      // An ended invitation gave its place back, so it needs a free one again.
      if (councilPlaces({ accepted: others.length, invited: 0 }).open === 0) {
        throw new TRPCError({ code: "CONFLICT", message: "All twelve places are taken or held by an invitation." });
      }
      await tx
        .update(upCouncilMembers)
        .set({ tokenHash: link.tokenHash, tokenExpiresAt: link.tokenExpiresAt })
        .where(and(eq(upCouncilMembers.id, target.id), eq(upCouncilMembers.status, "invited")));
    });
    return { path: `/council-invitation#${link.token}` };
  }),

  withdrawInvitation: protectedProcedure.use(manageRate).input(z.object({ memberId: idSchema })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    const target = await invitationToManage(db, ctx.user, input.memberId);
    const result: any = await db
      .update(upCouncilMembers)
      .set({ status: "withdrawn", tokenHash: null, tokenExpiresAt: null })
      .where(and(eq(upCouncilMembers.id, target.id), inArray(upCouncilMembers.status, ["invited", "declined"])));
    // Someone who stood for the Council goes back to be read again. Never
    // straight onto the page: their name may not have been shown before.
    if (target.standingId && Number((Array.isArray(result) ? result[0] : result)?.affectedRows ?? 0) > 0) {
      await db
        .update(upCouncilStanding)
        .set({ status: "waiting" })
        .where(and(eq(upCouncilStanding.id, target.standingId), eq(upCouncilStanding.status, "invited")));
    }
    return { ok: true };
  }),

  /** End someone's place on a Council. United Planet's curators only. */
  endPlace: protectedProcedure.use(manageRate).input(z.object({ memberId: idSchema })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    await assertCurator(db, ctx.user);
    await db
      .update(upCouncilMembers)
      .set({ status: "stepped_down" })
      .where(and(eq(upCouncilMembers.id, input.memberId), eq(upCouncilMembers.status, "accepted")));
    return { ok: true };
  }),

  /** List someone who is standing, or set them aside. Listing needs the words the reviewer read. */
  reviewStanding: protectedProcedure
    .use(manageRate)
    .input(z.object({ standingId: idSchema, status: z.enum(["listed", "set_aside"]), read: z.object({ name: z.string().max(400), line: z.string().max(800) }) }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const rows = await db.select().from(upCouncilStanding).where(eq(upCouncilStanding.id, input.standingId)).limit(1);
      if (!rows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "They've taken their name back." });
      await assertCouncilAccess(db, ctx.user, rows[0].questSlug);
      const result: any = await db
        .update(upCouncilStanding)
        .set({ status: input.status, reviewedBy: ctx.user.id })
        .where(
          and(
            eq(upCouncilStanding.id, input.standingId),
            inArray(upCouncilStanding.status, ["waiting", "listed", "set_aside"]),
            ...(input.status === "listed" ? [eq(upCouncilStanding.name, input.read.name), eq(upCouncilStanding.line, input.read.line)] : []),
          ),
        );
      if (input.status === "listed" && Number((Array.isArray(result) ? result[0] : result)?.affectedRows ?? 0) === 0) {
        throw new TRPCError({ code: "CONFLICT", message: "They've changed their words since you read them. Read them again first." });
      }
      return { ok: true };
    }),

  setRecommendationAside: protectedProcedure.use(manageRate).input(z.object({ recommendationId: idSchema })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    const rows = await db.select().from(upCouncilRecommendations).where(eq(upCouncilRecommendations.id, input.recommendationId)).limit(1);
    if (!rows[0]) return { ok: true };
    await assertCouncilAccess(db, ctx.user, rows[0].questSlug);
    await db.update(upCouncilRecommendations).set({ status: "set_aside" }).where(eq(upCouncilRecommendations.id, input.recommendationId));
    return { ok: true };
  }),
});

async function memberWithCouncil(db: UpDb, memberId: number) {
  const rows = await db
    .select({
      id: upCouncilMembers.id,
      status: upCouncilMembers.status,
      kind: upCouncilMembers.kind,
      userId: upCouncilMembers.userId,
      standingId: upCouncilMembers.standingId,
      councilId: upCouncilMembers.councilId,
      questSlug: upCouncils.questSlug,
    })
    .from(upCouncilMembers)
    .innerJoin(upCouncils, eq(upCouncils.id, upCouncilMembers.councilId))
    .where(eq(upCouncilMembers.id, memberId))
    .limit(1);
  return rows[0] ?? null;
}

const invitationNotFound = () => new TRPCError({ code: "NOT_FOUND", message: "That invitation isn't waiting for an answer." });

/**
 * An invitation this person may renew or withdraw. A Steward's invitation is
 * the curators' alone, here as in `invite`: a fresh link to one would let a
 * Steward name the next. Everyone else gets one answer, whether it exists or not.
 */
async function invitationToManage(db: UpDb, user: UpSessionUser, memberId: number) {
  const target = await memberWithCouncil(db, memberId);
  const access = target ? await councilAccess(db, user, target.questSlug) : null;
  if (!target || !access) throw invitationNotFound();
  if (target.kind === "steward" && access !== "curator") {
    throw new TRPCError({ code: "FORBIDDEN", message: "United Planet names each Quest's Steward." });
  }
  return target;
}

const partnersRouter = router({
  /** Every Partner page with its letters. Curators only: budgets and people's details are here. */
  list: protectedProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    await assertCurator(db, ctx.user);
    const packs = await db.select().from(upPartnerPacks).orderBy(desc(upPartnerPacks.id)).limit(200);
    const letters = packs.length
      ? await db.select().from(upPartnerLetters).where(inArray(upPartnerLetters.packId, packs.map((p) => p.id))).orderBy(desc(upPartnerLetters.createdAt))
      : [];
    return packs.map((p) => ({
      id: p.id,
      questSlug: p.questSlug,
      organisation: p.organisation,
      intro: p.intro,
      currency: p.currency,
      lines: readLines(p.lines),
      status: p.status,
      linkEndsAt: p.status === "open" ? p.tokenExpiresAt : null,
      letters: letters
        .filter((l) => l.packId === p.id)
        .map((l) => ({
          id: l.id,
          signerName: l.signerName,
          signerRole: l.signerRole,
          signerEmail: l.signerEmail,
          interests: asStringArray(l.interests),
          message: l.message,
          createdAt: l.createdAt,
        })),
    }));
  }),

  save: protectedProcedure
    .use(manageRate)
    .input(
      z.object({
        id: idSchema.nullable(),
        questSlug: questSlugSchema,
        organisation: z.string().trim().min(1).max(200),
        intro: z.string().max(2000).nullable(),
        currency: z.enum(UP_PARTNER_CURRENCIES),
        lines: z.array(partnerLineSchema).max(20),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertCurator(db, ctx.user);
      const organisation = cleanText(input.organisation, 200);
      if (!organisation) throw badRequest("Add the organisation's name.");
      const values = {
        questSlug: input.questSlug,
        organisation,
        intro: cleanText(input.intro, 2000),
        currency: input.currency,
        lines: cleanLines(input.lines),
      };
      if (input.id) {
        const result: any = await db.update(upPartnerPacks).set(values).where(eq(upPartnerPacks.id, input.id));
        if (Number((Array.isArray(result) ? result[0] : result)?.affectedRows ?? 0) === 0) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That Partner page doesn't exist." });
        }
        return { id: input.id };
      }
      const result: any = await db.insert(upPartnerPacks).values({ ...values, createdBy: ctx.user.id });
      return { id: Number((Array.isArray(result) ? result[0] : result)?.insertId) };
    }),

  /** Open the page to one organisation, or replace its link. Returns the link once. */
  open: protectedProcedure.use(manageRate).input(z.object({ id: idSchema })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    await assertCurator(db, ctx.user);
    const link = newPrivateLink();
    const result: any = await db
      .update(upPartnerPacks)
      .set({ status: "open", tokenHash: link.tokenHash, tokenExpiresAt: link.tokenExpiresAt, lettersOnLink: 0, openedBy: ctx.user.id })
      .where(eq(upPartnerPacks.id, input.id));
    if (Number((Array.isArray(result) ? result[0] : result)?.affectedRows ?? 0) === 0) {
      throw new TRPCError({ code: "NOT_FOUND", message: "That Partner page doesn't exist." });
    }
    return { path: `/partner#${link.token}` };
  }),

  close: protectedProcedure.use(manageRate).input(z.object({ id: idSchema })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    await assertCurator(db, ctx.user);
    await db.update(upPartnerPacks).set({ status: "closed", tokenHash: null, tokenExpiresAt: null }).where(eq(upPartnerPacks.id, input.id));
    return { ok: true };
  }),

  /** What the private link opens. */
  view: publicProcedure.use(viewLink).input(z.object({ token: tokenSchema })).mutation(async ({ input }) => {
    const db = await requireDb();
    const pack = await packByToken(db, input.token);
    return { questSlug: pack.questSlug, organisation: pack.organisation, intro: pack.intro, currency: pack.currency, lines: readLines(pack.lines), version: packVersion(pack) };
  }),

  /** Send a letter of intent. An expression of interest: nothing is owed and no money moves. */
  sendLetter: publicProcedure
    .use(answerLink)
    .input(
      z.object({
        token: tokenSchema,
        version: z.string().max(32),
        signerName: z.string().trim().min(1).max(200),
        signerRole: z.string().max(200).nullable(),
        signerEmail: z.string().trim().email().max(320),
        interests: z.array(z.string().refine((k) => UP_PARTNER_INTEREST_KEYS.includes(k), "Unknown")).max(10),
        message: z.string().max(2000).nullable(),
      }),
    )
    .mutation(async ({ input }) => {
      const db = await requireDb();
      const found = await packByToken(db, input.token);
      const signerName = cleanText(input.signerName, 200);
      if (!signerName) throw badRequest("Add your name.");
      await db.transaction(async (tx) => {
        const [pack] = await tx.select().from(upPartnerPacks).where(eq(upPartnerPacks.id, found.id)).limit(1).for("update");
        // Closed, or given a new link, while they were writing.
        if (!pack || pack.status !== "open" || pack.tokenHash !== found.tokenHash) throw linkNotOpen();
        if (packVersion(pack) !== input.version) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This page changed after you opened it. The new one is here now: read it again, then send." });
        }
        if (pack.lettersOnLink >= LETTERS_PER_LINK) {
          throw new TRPCError({ code: "CONFLICT", message: "This link has sent all the letters it can. Write to United Planet and they'll open another." });
        }
        await tx.update(upPartnerPacks).set({ lettersOnLink: pack.lettersOnLink + 1 }).where(eq(upPartnerPacks.id, pack.id));
        await tx.insert(upPartnerLetters).values({
          packId: pack.id,
          signerName,
          signerRole: cleanText(input.signerRole, 200),
          signerEmail: input.signerEmail.toLowerCase(),
          interests: [...new Set(input.interests)],
          message: cleanText(input.message, 2000),
          packSnapshot: { questSlug: pack.questSlug, organisation: pack.organisation, currency: pack.currency, lines: readLines(pack.lines) },
        });
      });
      return { ok: true };
    }),
});

const gamesRouter = router({
  /** Past UP Games, newest first. */
  list: publicProcedure.query(async () => {
    const db = await getDb();
    if (!db) return [];
    const rows = await db.select().from(upPastGames).orderBy(desc(upPastGames.startsOn), upPastGames.title);
    return rows.map((g) => ({ id: g.id, title: g.title, place: g.place, startsOn: String(g.startsOn).slice(0, 10) }));
  }),

  add: protectedProcedure
    .use(manageRate)
    .input(z.object({ title: z.string().trim().min(1).max(160), place: z.string().trim().min(1).max(160), startsOn: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/) }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertCurator(db, ctx.user);
      const title = cleanText(input.title, 160);
      const place = cleanText(input.place, 160);
      if (!title || !place) throw badRequest("A game needs a name and a place.");
      const day = new Date(`${input.startsOn}T00:00:00Z`);
      if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== input.startsOn) throw badRequest("That date doesn't exist.");
      if (day.getTime() > Date.now()) throw badRequest("This list holds games already played.");
      await db
        .insert(upPastGames)
        .values({ title, place, startsOn: input.startsOn, createdBy: ctx.user.id })
        .onDuplicateKeyUpdate({ set: { place } });
      return { ok: true };
    }),

  remove: protectedProcedure.use(manageRate).input(z.object({ id: idSchema })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    await assertCurator(db, ctx.user);
    await db.delete(upPastGames).where(eq(upPastGames.id, input.id));
    return { ok: true };
  }),
});

export const upCouncilRouter = router({
  /** A Quest's Council page: who sits, who is standing, and where its people live. */
  council: publicProcedure.input(z.object({ questSlug: questSlugSchema })).query(async ({ ctx, input }) => {
    const db = await getDb();
    const empty = { members: [], bioregional: [], standing: [], places: [], viewer: null };
    if (!db) return empty;

    // The three don't need each other, so they are asked together: from the
    // Americas each question to the database takes about 0.15 s.
    const [councils, listed, places] = await Promise.all([
      db
        .select({ id: upCouncils.id, bioregionId: upCouncils.bioregionId, bioregionName: bioregions.name })
        .from(upCouncils)
        .leftJoin(bioregions, eq(bioregions.id, upCouncils.bioregionId))
        .where(eq(upCouncils.questSlug, input.questSlug))
        .orderBy(upCouncils.id),
      db
        .select({ id: upCouncilStanding.id, name: upCouncilStanding.name, line: upCouncilStanding.line })
        .from(upCouncilStanding)
        .where(and(eq(upCouncilStanding.questSlug, input.questSlug), eq(upCouncilStanding.status, "listed")))
        .orderBy(upCouncilStanding.createdAt)
        .limit(100),
      questBioregions(db, input.questSlug),
    ]);
    const accepted = councils.length
      ? await db
          .select()
          .from(upCouncilMembers)
          .where(and(inArray(upCouncilMembers.councilId, councils.map((c) => c.id)), eq(upCouncilMembers.status, "accepted")))
      : [];
    const membersOf = (councilId: number) =>
      sortCouncilMembers(accepted.filter((m) => m.councilId === councilId).map(publicMember)).map(({ joinedAt: _joinedAt, ...m }) => m);

    const backing = listed.length
      ? await db
          .select({ standingId: upCouncilBacking.standingId, n: sql<number>`count(*)` })
          .from(upCouncilBacking)
          .where(inArray(upCouncilBacking.standingId, listed.map((l) => l.id)))
          .groupBy(upCouncilBacking.standingId)
      : [];
    const behind = new Map(backing.map((b) => [b.standingId, Number(b.n)]));

    const user = (ctx as { user?: UpSessionUser | null }).user ?? null;
    let viewer: {
      access: "curator" | "steward" | null;
      standing: { name: string; line: string; status: "waiting" | "listed" | "invited" | "set_aside" } | null;
      backingId: number | null;
      memberId: number | null;
    } | null = null;
    if (user) {
      const [own] = await db
        .select()
        .from(upCouncilStanding)
        .where(and(eq(upCouncilStanding.questSlug, input.questSlug), eq(upCouncilStanding.userId, user.id)))
        .limit(1);
      const [mine] = await db
        .select({ standingId: upCouncilBacking.standingId })
        .from(upCouncilBacking)
        .where(and(eq(upCouncilBacking.questSlug, input.questSlug), eq(upCouncilBacking.userId, user.id)))
        .limit(1);
      viewer = {
        access: await councilAccess(db, user, input.questSlug),
        standing: own ? { name: own.name, line: own.line, status: own.status } : null,
        backingId: mine?.standingId ?? null,
        memberId: accepted.find((m) => m.userId === user.id)?.id ?? null,
      };
    }

    const main = councils.find((c) => c.bioregionId === null);
    return {
      members: main ? membersOf(main.id) : [],
      bioregional: councils.filter((c) => c.bioregionId !== null && c.bioregionName).map((c) => ({ id: c.id, name: c.bioregionName!, members: membersOf(c.id) })),
      standing: listed.map((l) => ({ ...l, behind: behind.get(l.id) ?? 0 })),
      places,
      viewer,
    };
  }),

  /** Put yourself forward. It shows on the page once a curator or the Steward has read it. */
  standForward: protectedProcedure
    .use(writeSome)
    .input(z.object({ questSlug: questSlugSchema, name: z.string().trim().min(1).max(200), line: z.string().trim().min(10).max(400) }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const name = cleanText(input.name, 200);
      const line = cleanText(input.line, 400);
      if (!name || !line) throw badRequest("Add your name and what you'd bring.");
      await ensurePassport(db, ctx.user.id);
      const [own] = await db
        .select({ id: upCouncilStanding.id, name: upCouncilStanding.name, line: upCouncilStanding.line, status: upCouncilStanding.status })
        .from(upCouncilStanding)
        .where(and(eq(upCouncilStanding.questSlug, input.questSlug), eq(upCouncilStanding.userId, ctx.user.id)))
        .limit(1);
      if (own?.status === "invited") throw new TRPCError({ code: "CONFLICT", message: "You've been invited to this Council. Answer the invitation first." });
      // New words are read again before anyone else sees them.
      const status = own?.status === "listed" && own.name === name && own.line === line ? ("listed" as const) : ("waiting" as const);
      await db
        .insert(upCouncilStanding)
        .values({ questSlug: input.questSlug, userId: ctx.user.id, name, line, status: "waiting" })
        .onDuplicateKeyUpdate({ set: { name, line, status } });
      return { status };
    }),

  /** Take your name back, along with everyone standing behind you. */
  standBack: protectedProcedure.use(writeSome).input(z.object({ questSlug: questSlugSchema })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    await db.transaction(async (tx) => {
      const [own] = await tx
        .select({ id: upCouncilStanding.id })
        .from(upCouncilStanding)
        .where(and(eq(upCouncilStanding.questSlug, input.questSlug), eq(upCouncilStanding.userId, ctx.user.id)))
        .limit(1);
      if (!own) return;
      await clearStanding(tx, [own.id]);
    });
    return { ok: true };
  }),

  /** Stand behind one person per Quest. Moving your backing replaces it. */
  standBehind: protectedProcedure
    .use(writeSome)
    .input(z.object({ questSlug: questSlugSchema, standingId: idSchema.nullable() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      if (input.standingId === null) {
        await db.delete(upCouncilBacking).where(and(eq(upCouncilBacking.questSlug, input.questSlug), eq(upCouncilBacking.userId, ctx.user.id)));
        return { ok: true };
      }
      const [target] = await db
        .select({ id: upCouncilStanding.id, userId: upCouncilStanding.userId })
        .from(upCouncilStanding)
        .where(and(eq(upCouncilStanding.id, input.standingId), eq(upCouncilStanding.questSlug, input.questSlug), eq(upCouncilStanding.status, "listed")))
        .limit(1);
      if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "They aren't standing for this Council any more." });
      if (target.userId === ctx.user.id) throw badRequest("You're already standing. This is for the people behind you.");
      await ensurePassport(db, ctx.user.id);
      await db
        .insert(upCouncilBacking)
        .values({ questSlug: input.questSlug, userId: ctx.user.id, standingId: target.id })
        .onDuplicateKeyUpdate({ set: { standingId: target.id } });
      return { ok: true };
    }),

  /** Tell the people who invite about someone. They read it; nobody else does. */
  recommend: protectedProcedure
    .use(writeSome)
    .input(
      z.object({
        questSlug: questSlugSchema,
        name: z.string().trim().min(1).max(200),
        why: z.string().trim().min(10).max(1000),
        contact: z.string().max(320).nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const name = cleanText(input.name, 200);
      const why = cleanText(input.why, 1000);
      if (!name || !why) throw badRequest("Add their name and why them.");
      const [open] = await db
        .select({ n: sql<number>`count(*)` })
        .from(upCouncilRecommendations)
        .where(and(eq(upCouncilRecommendations.recommendedBy, ctx.user.id), eq(upCouncilRecommendations.status, "new")));
      if (Number(open?.n ?? 0) >= 20) throw new TRPCError({ code: "CONFLICT", message: "You have twenty people waiting to be read. Give the curators a little time." });
      await db.insert(upCouncilRecommendations).values({ questSlug: input.questSlug, name, why, contact: cleanText(input.contact, 320), recommendedBy: ctx.user.id });
      return { ok: true };
    }),

  /** What a Council invitation's private link opens. */
  viewInvitation: publicProcedure.use(viewLink).input(z.object({ token: tokenSchema })).mutation(async ({ input }) => {
    const db = await requireDb();
    const found = await invitationByToken(db, input.token);
    const from = await db.select({ name: users.name }).from(users).where(eq(users.id, found.member.invitedBy)).limit(1);
    return {
      questSlug: found.questSlug,
      bioregionName: found.bioregionName,
      name: found.member.name,
      kind: found.member.kind as UpCouncilKind,
      councilRole: found.member.councilRole,
      line: found.member.line,
      organisation: found.member.organisation,
      personalNote: found.member.personalNote,
      fromName: firstName(from[0]?.name),
    };
  }),

  /** Say yes. From here the name, role and line show on the Quest's page. */
  acceptInvitation: protectedProcedure
    .use(answerLink)
    .input(z.object({ token: tokenSchema, name: z.string().trim().min(1).max(200), line: z.string().max(240).nullable(), perspectives: perspectiveSchema }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const found = await invitationByToken(db, input.token);
      const name = cleanText(input.name, 200);
      if (!name) throw badRequest("Add the name to show.");
      await ensurePassport(db, ctx.user.id);
      await db.transaction(async (tx) => {
        await tx.select({ id: upCouncils.id }).from(upCouncils).where(eq(upCouncils.id, found.member.councilId)).for("update");
        const accepted = await tx
          .select({ userId: upCouncilMembers.userId })
          .from(upCouncilMembers)
          .where(and(eq(upCouncilMembers.councilId, found.member.councilId), eq(upCouncilMembers.status, "accepted")));
        if (accepted.some((m) => m.userId === ctx.user.id)) throw new TRPCError({ code: "CONFLICT", message: "You're already a member of this Council." });
        if (councilPlaces({ accepted: accepted.length, invited: 0 }).open === 0) {
          throw new TRPCError({ code: "CONFLICT", message: "This Council has all twelve of its members now. Write to whoever invited you." });
        }
        const result: any = await tx
          .update(upCouncilMembers)
          .set({
            status: "accepted",
            userId: ctx.user.id,
            name,
            line: cleanText(input.line, 240),
            perspectives: [...new Set(input.perspectives)],
            respondedAt: new Date(),
            tokenHash: null,
            tokenExpiresAt: null,
          })
          // The hash is in the condition, so a link answered twice at once counts once.
          .where(and(eq(upCouncilMembers.id, found.member.id), eq(upCouncilMembers.status, "invited"), eq(upCouncilMembers.tokenHash, found.member.tokenHash!)));
        if (Number((Array.isArray(result) ? result[0] : result)?.affectedRows ?? 0) !== 1) throw linkNotOpen();
      });
      return { questSlug: found.questSlug };
    }),

  /** Say no. No account is needed to decline. */
  declineInvitation: publicProcedure.use(answerLink).input(z.object({ token: tokenSchema })).mutation(async ({ input }) => {
    const db = await requireDb();
    const found = await invitationByToken(db, input.token);
    await db
      .update(upCouncilMembers)
      .set({ status: "declined", respondedAt: new Date(), tokenHash: null, tokenExpiresAt: null })
      .where(and(eq(upCouncilMembers.id, found.member.id), eq(upCouncilMembers.status, "invited"), isNotNull(upCouncilMembers.tokenHash)));
    return { ok: true };
  }),

  /** Leave a Council you sit on. Your name comes off the page at once. */
  stepDown: protectedProcedure.use(writeSome).input(z.object({ memberId: idSchema })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    await db
      .update(upCouncilMembers)
      .set({ status: "stepped_down" })
      .where(and(eq(upCouncilMembers.id, input.memberId), eq(upCouncilMembers.userId, ctx.user.id), eq(upCouncilMembers.status, "accepted")));
    return { ok: true };
  }),

  manage: manageRouter,
  partners: partnersRouter,
  games: gamesRouter,
});

async function invitationByToken(db: UpDb, token: string) {
  const tokenHash = privateTokenHash(token);
  if (!tokenHash) throw linkNotOpen();
  const rows = await db
    .select({ member: upCouncilMembers, questSlug: upCouncils.questSlug, bioregionName: bioregions.name })
    .from(upCouncilMembers)
    .innerJoin(upCouncils, eq(upCouncils.id, upCouncilMembers.councilId))
    .leftJoin(bioregions, eq(bioregions.id, upCouncils.bioregionId))
    .where(eq(upCouncilMembers.tokenHash, tokenHash))
    .limit(1);
  const found = rows[0];
  if (!found || !isHeld(found.member, Date.now())) throw linkNotOpen();
  return found;
}
