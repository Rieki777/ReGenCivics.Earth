/**
 * United Planet (UP Games) module: the game site at up.regencivics.earth and
 * regencivics.earth/up (ADR-81).
 *
 * Public: the Upgrades with aggregate counts (never who signalled), one
 * Upgrade, and an approved invitation. Signed in: the passport, signals, Upgrade
 * teams and Stars. Curators (admins plus up_curators): Upgrades, team
 * formation, invitations, and (admins only) the curator list.
 *
 * Rules this router keeps:
 * - Stars go to up_star_ledger only (server/lib/upStars.ts). Nothing here
 *   touches user_token_ledger, ReGen balances or the Hypha bridge.
 * - Teams form when a curator says so, all at once, from the pure planner in
 *   server/lib/upTeams.ts. No email goes out in v1.
 * - An invitation link works only after a named curator approves it.
 * - No money moves here, and nothing binding is decided here.
 */

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { router, publicProcedure, protectedProcedure, rateLimited } from "../_core/trpc";
import { getDb } from "../db";
import { isAdminRole } from "@shared/adminRole";
import {
  bioregions,
  upContributions,
  upCouncilBacking,
  upCouncilMembers,
  upCouncilRecommendations,
  upCouncils,
  upCouncilStanding,
  upCurators,
  upInvitations,
  upPassports,
  upQuestJoins,
  upSignals,
  upStarLedger,
  upTeamMembers,
  upTeams,
  upUpgrades,
  users,
} from "../../drizzle/schema";
import {
  UP_COUNCIL_ROLE_KEYS,
  UP_LEAGUE_KEYS,
  UP_QUEST_SLUGS,
  UP_STAR_AWARDS,
  UP_STAR_SOURCE_LABELS,
  UP_TEAM_SIZE,
  UP_UPGRADE_STATUSES,
  type UpLeagueKey,
  type UpStarSource,
} from "@shared/upGame";
import { ARCHETYPES } from "@shared/archetypes";
import { cleanUtcHours } from "@shared/upAvailability";
import { nextOccurrence, pickMeetingHour, planUpgradeTeams } from "../lib/upTeams";
import { joinQuest, leaveQuest, myQuests, questJoinCount, questJoinCounts } from "../lib/upQuestJoins";
import { creditStars, starRefKey } from "../lib/upStars";
import { uniqueUpgradeSlug } from "../lib/upSlug";
import { loadUpgradeSources } from "../lib/upUpgradeSources";
import { canEditWords, recordUpgradeWords, refuseUnfit } from "../lib/upWords";
import { withDeadlockRetry } from "../lib/deadlock-retry";
import { summariseSeats, type UpSeat } from "@shared/upSeats";
import {
  asJsonArray,
  asStringArray,
  assertCurator,
  cleanText,
  clearStanding,
  ensurePassport,
  firstName,
  isCurator,
  newCode,
  requireDb,
  type UpDb as Db,
  type UpSessionUser as SessionUser,
} from "../lib/upAccess";

const ARCHETYPE_KEYS = ARCHETYPES.map((a) => a.key) as [string, ...string[]];
const leagueSchema = z.enum(UP_LEAGUE_KEYS as unknown as [UpLeagueKey, ...UpLeagueKey[]]);
const upgradeStatusSchema = z.enum(UP_UPGRADE_STATUSES as unknown as ["sample", "proposed", "curated", "retired"]);
const questSlugSchema = z.string().refine((s) => UP_QUEST_SLUGS.includes(s), "Unknown Quest");

function asNumberArray(value: unknown): number[] {
  if (Array.isArray(value)) return cleanUtcHours(value);
  if (typeof value === "string") {
    try {
      return asNumberArray(JSON.parse(value));
    } catch {
      return [];
    }
  }
  return [];
}

export type UpUpgradeView = {
  id: number;
  slug: string;
  title: string;
  story: string;
  questSlugs: string[];
  status: "sample" | "proposed" | "curated" | "retired";
  sourceNote: string | null;
  /** Everyone who has signalled, teamed or waiting. */
  signals: number;
  /** Signals not yet in a team. */
  waiting: number;
  teams: number;
  /** The characters among the waiting signals, with their usual element (shared/upSeats.ts). */
  seats: UpSeat[];
};

/** Every Upgrade with its aggregate counts. Counts only, never identities. */
async function loadUpgrades(db: Db, opts: { includeRetired: boolean }): Promise<UpUpgradeView[]> {
  const rows = await db
    .select()
    .from(upUpgrades)
    .where(opts.includeRetired ? undefined : sql`${upUpgrades.status} <> 'retired'`)
    .orderBy(upUpgrades.id);
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);

  // Asked together: from the Americas each question crosses the Atlantic, about
  // 0.15 s a time, and asked in turn the missions took 1.2 s to arrive (2026-12-23).
  const [signalCounts, teamCounts, seatRows] = await Promise.all([
    db
      .select({
        upgradeId: upSignals.upgradeId,
        total: sql<number>`count(*)`,
        waiting: sql<number>`sum(case when ${upSignals.teamId} is null then 1 else 0 end)`,
      })
      .from(upSignals)
      .where(inArray(upSignals.upgradeId, ids))
      .groupBy(upSignals.upgradeId),
    db
      .select({ upgradeId: upTeams.upgradeId, total: sql<number>`count(*)` })
      .from(upTeams)
      .where(inArray(upTeams.upgradeId, ids))
      .groupBy(upTeams.upgradeId),
    // Seats: who is waiting, as characters and elements only. Never identities.
    db
      .select({
        upgradeId: upSignals.upgradeId,
        archetypeKey: upPassports.archetypeKey,
        league: upPassports.league,
        n: sql<number>`count(*)`,
      })
      .from(upSignals)
      .innerJoin(upPassports, eq(upPassports.userId, upSignals.userId))
      .where(and(inArray(upSignals.upgradeId, ids), isNull(upSignals.teamId)))
      .groupBy(upSignals.upgradeId, upPassports.archetypeKey, upPassports.league),
  ]);
  const seatsBy = summariseSeats(seatRows.map((r) => ({ ...r, n: Number(r.n) })));

  const signalsBy = new Map(signalCounts.map((r) => [r.upgradeId, r]));
  const teamsBy = new Map(teamCounts.map((r) => [r.upgradeId, Number(r.total)]));

  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    story: r.story,
    questSlugs: asStringArray(r.questSlugs),
    status: r.status,
    sourceNote: r.sourceNote,
    signals: Number(signalsBy.get(r.id)?.total ?? 0),
    waiting: Number(signalsBy.get(r.id)?.waiting ?? 0),
    teams: teamsBy.get(r.id) ?? 0,
    seats: seatsBy.get(r.id) ?? [],
  }));
}

const passportInput = z.object({
  league: leagueSchema.nullable(),
  archetypeKey: z.enum(ARCHETYPE_KEYS).nullable(),
  councilRoles: z.array(z.string().refine((k) => UP_COUNCIL_ROLE_KEYS.includes(k), "Unknown Council role")).max(6),
  homePlace: z.string().max(120).nullable(),
  gamesPlayed: z.string().max(500).nullable(),
  consentRecall: z.boolean(),
  consentAttribution: z.boolean(),
  consentAgent: z.boolean(),
  availability: z.array(z.number().int().min(0).max(167)).max(168),
  // Newer fields are optional, so a tab opened before a deploy still saves.
  bioregionId: z.number().int().positive().nullable().optional(),
  pastGameIds: z.array(z.number().int().positive()).max(200).optional(),
  playedEveryGame: z.boolean().optional(),
});

const upgradeInput = z.object({
  id: z.number().int().positive().optional(),
  title: z.string().trim().min(3).max(200),
  story: z.string().trim().min(10).max(2000),
  questSlugs: z.array(questSlugSchema).min(1).max(4),
  status: upgradeStatusSchema,
  sourceNote: z.string().max(500).nullable(),
  /** The words the form opened with, so an editor's newer ones are never written over unseen. */
  was: z.object({ title: z.string().max(200), story: z.string().max(2000) }).optional(),
});

const invitationInput = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(320).nullable(),
  league: leagueSchema.nullable(),
  gamesPlayed: z.string().max(500).nullable(),
  personalNote: z.string().max(1000).nullable(),
});

/** Team meeting links must be https. Anything else is refused. */
const meetingLinkSchema = z
  .string()
  .trim()
  .max(500)
  .url()
  .refine((u) => u.startsWith("https://"), "Use an https link");

const curateRouter = router({
  /** Everything a curator works with. */
  dashboard: protectedProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    await assertCurator(db, ctx.user);

    const upgrades = await loadUpgrades(db, { includeRetired: true });
    const invitations = await db.select().from(upInvitations).orderBy(desc(upInvitations.createdAt)).limit(300);
    const curatorRows = await db
      .select({ userId: upCurators.userId, name: users.name, email: users.email, createdAt: upCurators.createdAt })
      .from(upCurators)
      .leftJoin(users, eq(users.id, upCurators.userId))
      .orderBy(upCurators.createdAt);

    const peopleIds = new Set<number>();
    for (const inv of invitations) {
      peopleIds.add(inv.createdBy);
      if (inv.approvedBy) peopleIds.add(inv.approvedBy);
    }
    const names = new Map<number, string>();
    if (peopleIds.size > 0) {
      const rows = await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, [...peopleIds]));
      for (const r of rows) names.set(r.id, r.name?.trim() || "A curator");
    }

    return {
      isAdmin: isAdminRole(ctx.user.role ?? null),
      upgrades,
      invitations: invitations.map((inv) => ({
        id: inv.id,
        name: inv.name,
        email: inv.email,
        league: inv.league,
        gamesPlayed: inv.gamesPlayed,
        personalNote: inv.personalNote,
        status: inv.status,
        // The link is shown only once a named curator has approved it.
        token: inv.status === "approved" || inv.status === "accepted" ? inv.token : null,
        createdByName: names.get(inv.createdBy) ?? "A curator",
        approvedByName: inv.approvedBy ? names.get(inv.approvedBy) ?? "A curator" : null,
        createdAt: inv.createdAt,
      })),
      curators: curatorRows.map((c) => ({ userId: c.userId, name: c.name ?? "", email: c.email ?? "" })),
    };
  }),

  /** Add or edit an Upgrade. */
  saveUpgrade: protectedProcedure
    .use(rateLimited({ windowMs: 60_000, max: 30 }))
    .input(upgradeInput)
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertCurator(db, ctx.user);
      const title = cleanText(input.title, 200);
      const story = cleanText(input.story, 2000);
      if (!title || !story) throw new TRPCError({ code: "BAD_REQUEST", message: "An Upgrade needs a title and a story." });
      const values = {
        title,
        story,
        questSlugs: [...new Set(input.questSlugs)],
        status: input.status,
        sourceNote: cleanText(input.sourceNote, 500),
        updatedBy: ctx.user.id,
      };

      if (input.id) {
        const id = input.id;
        await withDeadlockRetry(`up upgrade ${id}`, () =>
          db.transaction(async (tx) => {
            const [row] = await tx
              .select({ title: upUpgrades.title, story: upUpgrades.story, sourceNote: upUpgrades.sourceNote })
              .from(upUpgrades)
              .where(eq(upUpgrades.id, id))
              .limit(1)
              .for("update");
            if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "That Upgrade does not exist." });
            // The note is public too: it says who told it, and where.
            if (values.sourceNote && values.sourceNote !== row.sourceNote) refuseUnfit(ctx.user, values.sourceNote);
            const words = { title, story };
            for (const part of ["title", "story"] as const) {
              if (input.was && input.was[part] !== row[part]) {
                // Someone changed these words while this form was open. Left alone
                // here, theirs stay; changed here too, this curator has to choose.
                if (input[part] !== input.was[part].trim()) {
                  throw new TRPCError({ code: "CONFLICT", message: `Someone else changed this Upgrade's ${part} while you had it open. Copy your words, open it again, and save them if they should replace theirs.` });
                }
                words[part] = row[part];
              }
              // Words an admin has let through may stay while a curator changes the rest.
              if (words[part] !== row[part]) refuseUnfit(ctx.user, words[part]);
              await recordUpgradeWords(tx, { id, part, before: row[part], after: words[part], by: ctx.user.id });
            }
            await tx.update(upUpgrades).set({ ...values, ...words }).where(eq(upUpgrades.id, id));
          }),
        );
        return { id };
      }

      refuseUnfit(ctx.user, `${title}. ${story} ${values.sourceNote ?? ""}`);
      const slug = await uniqueUpgradeSlug(db, title);
      const result: any = await db.insert(upUpgrades).values({ ...values, slug, createdBy: ctx.user.id });
      const id = Number((Array.isArray(result) ? result[0] : result)?.insertId);
      if (id && input.status !== "sample") {
        await creditStars(db, {
          userId: ctx.user.id,
          amount: UP_STAR_AWARDS.upgradeNamed,
          source: "up_upgrade_named",
          refKey: starRefKey("up_upgrade_named", id),
          note: title,
        });
      }
      return { id, slug };
    }),

  /**
   * Form Upgrade teams from everyone waiting, all at once. One Upgrade, or
   * every Upgrade when upgradeId is left out.
   */
  formTeams: protectedProcedure
    .use(rateLimited({ windowMs: 60_000, max: 6 }))
    .input(z.object({ upgradeId: z.number().int().positive().optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertCurator(db, ctx.user);

      const upgrades = await db
        .select({ id: upUpgrades.id, slug: upUpgrades.slug })
        .from(upUpgrades)
        .where(
          input.upgradeId
            ? and(eq(upUpgrades.id, input.upgradeId), sql`${upUpgrades.status} <> 'retired'`)
            : sql`${upUpgrades.status} <> 'retired'`,
        );

      let teamsFormed = 0;
      let peopleTeamed = 0;
      let stillWaiting = 0;
      const now = new Date();

      for (const upgrade of upgrades) {
        const waiting = await db
          .select({
            signalId: upSignals.id,
            userId: upSignals.userId,
            createdAt: upSignals.createdAt,
            archetypeKey: upPassports.archetypeKey,
            league: upPassports.league,
            availability: upPassports.availability,
          })
          .from(upSignals)
          .leftJoin(upPassports, eq(upPassports.userId, upSignals.userId))
          .where(and(eq(upSignals.upgradeId, upgrade.id), isNull(upSignals.teamId)));
        if (waiting.length === 0) continue;

        const plan = planUpgradeTeams(
          waiting.map((w) => ({
            userId: w.userId,
            signalId: w.signalId,
            archetypeKey: w.archetypeKey ?? null,
            league: w.league ?? null,
            availability: asNumberArray(w.availability),
            signalledAt: new Date(w.createdAt),
          })),
          UP_TEAM_SIZE,
        );
        stillWaiting += plan.waiting.length;

        for (const members of plan.teams) {
          const hour = pickMeetingHour(members);
          const meetingAt = hour ? nextOccurrence(hour.hourOfWeek, now) : null;
          const meetingLink = `https://meet.jit.si/UPGame-${upgrade.slug.slice(0, 40)}-${newCode(6).replace(/[^A-Za-z0-9]/g, "")}`;
          const signalIds = members.map((m) => m.signalId);

          const teamId = await db.transaction(async (tx) => {
            const inserted: any = await tx.insert(upTeams).values({ upgradeId: upgrade.id, meetingAt, meetingLink, formedBy: ctx.user.id });
            const id = Number((Array.isArray(inserted) ? inserted[0] : inserted)?.insertId);
            // Claim the signals only if nobody else did first (two curators pressing at once).
            const claimed: any = await tx
              .update(upSignals)
              .set({ teamId: id })
              .where(and(inArray(upSignals.id, signalIds), isNull(upSignals.teamId)));
            const affected = Number((Array.isArray(claimed) ? claimed[0] : claimed)?.affectedRows ?? 0);
            if (affected !== signalIds.length) {
              throw new TRPCError({ code: "CONFLICT", message: "Another curator formed these teams a moment ago. Refresh to see them." });
            }
            await tx.insert(upTeamMembers).values(members.map((m) => ({ teamId: id, userId: m.userId })));
            return id;
          });

          for (const m of members) {
            await creditStars(db, {
              userId: m.userId,
              amount: UP_STAR_AWARDS.team,
              source: "up_team",
              refKey: starRefKey("up_team", teamId, m.userId),
              note: upgrade.slug,
            });
          }
          teamsFormed += 1;
          peopleTeamed += members.length;
        }
      }

      return { teamsFormed, peopleTeamed, stillWaiting };
    }),

  createInvitation: protectedProcedure
    .use(rateLimited({ windowMs: 60_000, max: 30 }))
    .input(invitationInput)
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertCurator(db, ctx.user);
      const name = cleanText(input.name, 200);
      if (!name) throw new TRPCError({ code: "BAD_REQUEST", message: "An invitation needs a name." });
      const result: any = await db.insert(upInvitations).values({
        token: newCode(24),
        name,
        email: input.email ? input.email.toLowerCase() : null,
        league: input.league,
        gamesPlayed: cleanText(input.gamesPlayed, 500),
        personalNote: cleanText(input.personalNote, 1000),
        status: "draft",
        createdBy: ctx.user.id,
      });
      return { id: Number((Array.isArray(result) ? result[0] : result)?.insertId) };
    }),

  /** A named curator approves the invitation. Only then does its link work. */
  approveInvitation: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertCurator(db, ctx.user);
      await db
        .update(upInvitations)
        .set({ status: "approved", approvedBy: ctx.user.id, approvedAt: new Date() })
        .where(and(eq(upInvitations.id, input.id), eq(upInvitations.status, "draft")));
      return { ok: true };
    }),

  withdrawInvitation: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertCurator(db, ctx.user);
      await db
        .update(upInvitations)
        .set({ status: "withdrawn" })
        .where(and(eq(upInvitations.id, input.id), inArray(upInvitations.status, ["draft", "approved"])));
      return { ok: true };
    }),

  /** Admins name the curators, by the email they sign in with. */
  addCurator: protectedProcedure
    .input(z.object({ email: z.string().trim().email().max(320) }))
    .mutation(async ({ ctx, input }) => {
      if (!isAdminRole(ctx.user.role ?? null)) throw new TRPCError({ code: "FORBIDDEN", message: "Only admins can name curators." });
      const db = await requireDb();
      const found = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.email}) = ${input.email.toLowerCase()}`)
        .limit(1);
      if (!found[0]) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Nobody has signed in with that email yet. Ask them to sign in once, then add them." });
      }
      await db.insert(upCurators).values({ userId: found[0].id, addedBy: ctx.user.id }).onDuplicateKeyUpdate({ set: { userId: sql`userId` } });
      return { ok: true };
    }),

  removeCurator: protectedProcedure
    .input(z.object({ userId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      if (!isAdminRole(ctx.user.role ?? null)) throw new TRPCError({ code: "FORBIDDEN", message: "Only admins can name curators." });
      const db = await requireDb();
      await db.delete(upCurators).where(eq(upCurators.userId, input.userId));
      return { ok: true };
    }),
});

type MyTeam = {
  id: number;
  upgradeSlug: string;
  upgradeTitle: string;
  meetingAt: Date | null;
  meetingLink: string | null;
  members: { userId: number; name: string; archetypeKey: string | null; league: string | null; isYou: boolean }[];
};

/** The Upgrade teams this person is in, with first names only. */
async function myTeams(db: Db, userId: number): Promise<MyTeam[]> {
  const memberships = await db
    .select({ teamId: upTeamMembers.teamId })
    .from(upTeamMembers)
    .where(and(eq(upTeamMembers.userId, userId), eq(upTeamMembers.status, "joined")));
  const teamIds = memberships.map((m) => m.teamId);

  let teams: MyTeam[] = [];
  if (teamIds.length > 0) {
    const teamRows = await db
      .select({ id: upTeams.id, meetingAt: upTeams.meetingAt, meetingLink: upTeams.meetingLink, slug: upUpgrades.slug, title: upUpgrades.title })
      .from(upTeams)
      .innerJoin(upUpgrades, eq(upUpgrades.id, upTeams.upgradeId))
      .where(inArray(upTeams.id, teamIds));
    const memberRows = await db
      .select({
        teamId: upTeamMembers.teamId,
        userId: upTeamMembers.userId,
        name: users.name,
        archetypeKey: upPassports.archetypeKey,
        league: upPassports.league,
      })
      .from(upTeamMembers)
      .leftJoin(users, eq(users.id, upTeamMembers.userId))
      .leftJoin(upPassports, eq(upPassports.userId, upTeamMembers.userId))
      .where(and(inArray(upTeamMembers.teamId, teamIds), eq(upTeamMembers.status, "joined")));
    teams = teamRows.map((t) => ({
      id: t.id,
      upgradeSlug: t.slug,
      upgradeTitle: t.title,
      meetingAt: t.meetingAt,
      meetingLink: t.meetingLink,
      members: memberRows
        .filter((m) => m.teamId === t.id)
        .map((m) => ({
          userId: m.userId,
          name: firstName(m.name),
          archetypeKey: m.archetypeKey ?? null,
          league: m.league ?? null,
          isYou: m.userId === userId,
        })),
    }));
  }
  return teams;
}

export const upGameRouter = router({
  /** Every live Upgrade with counts, and the totals for the collective score. */
  overview: publicProcedure.query(async () => {
    const db = await getDb();
    if (!db) return { upgrades: [] as UpUpgradeView[], gaians: 0, teams: 0, questJoins: {} as Record<string, number> };
    const [upgrades, [passportCount], [teamCount], questJoins] = await Promise.all([
      loadUpgrades(db, { includeRetired: false }),
      db.select({ n: sql<number>`count(*)` }).from(upPassports),
      db.select({ n: sql<number>`count(*)` }).from(upTeams),
      questJoinCounts(db),
    ]);
    return { upgrades, gaians: Number(passportCount?.n ?? 0), teams: Number(teamCount?.n ?? 0), questJoins };
  }),

  /** One Upgrade, with the signed-in person's own signal when there is one. */
  upgrade: publicProcedure.input(z.object({ slug: z.string().min(1).max(120) })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return null;
    const all = await loadUpgrades(db, { includeRetired: false });
    const upgrade = all.find((u) => u.slug === input.slug);
    if (!upgrade) return null;
    let mine: { note: string | null; teamId: number | null } | null = null;
    const user = (ctx as { user?: SessionUser | null }).user;
    if (user) {
      const rows = await db
        .select({ note: upSignals.note, teamId: upSignals.teamId })
        .from(upSignals)
        .where(and(eq(upSignals.upgradeId, upgrade.id), eq(upSignals.userId, user.id)))
        .limit(1);
      mine = rows[0] ?? null;
    }
    return { upgrade, mine, sources: await loadUpgradeSources(db, upgrade.id) };
  }),

  /** An approved invitation, for its landing page. Anything else reads as not found. */
  invitation: publicProcedure.input(z.object({ token: z.string().min(16).max(64) })).query(async ({ input }) => {
    const db = await getDb();
    if (!db) return null;
    const rows = await db.select().from(upInvitations).where(eq(upInvitations.token, input.token)).limit(1);
    const inv = rows[0];
    if (!inv || (inv.status !== "approved" && inv.status !== "accepted")) return null;
    const from = await db.select({ name: users.name }).from(users).where(eq(users.id, inv.approvedBy ?? inv.createdBy)).limit(1);
    return {
      name: inv.name,
      league: inv.league,
      gamesPlayed: inv.gamesPlayed,
      personalNote: inv.personalNote,
      accepted: inv.status === "accepted",
      fromName: firstName(from[0]?.name),
    };
  }),

  /** The signed-in person's passport, Stars, Quests, signals and teams. */
  me: protectedProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const mine = ctx.user.id;
    // None of these needs another's answer, so they are asked together.
    const askPassport = db.select().from(upPassports).where(eq(upPassports.userId, mine)).limit(1);
    const askLedger = db
      .select()
      .from(upStarLedger)
      .where(eq(upStarLedger.userId, mine))
      .orderBy(desc(upStarLedger.createdAt), desc(upStarLedger.id))
      .limit(50);
    const askTotal = db
      .select({ total: sql<number>`coalesce(sum(${upStarLedger.amount}), 0)` })
      .from(upStarLedger)
      .where(eq(upStarLedger.userId, mine));
    const askSignals = db
      .select({
        upgradeId: upSignals.upgradeId,
        note: upSignals.note,
        teamId: upSignals.teamId,
        createdAt: upSignals.createdAt,
        slug: upUpgrades.slug,
        title: upUpgrades.title,
      })
      .from(upSignals)
      .innerJoin(upUpgrades, eq(upUpgrades.id, upSignals.upgradeId))
      .where(eq(upSignals.userId, mine))
      .orderBy(desc(upSignals.createdAt));
    const askCouncils = db
      .select({
        memberId: upCouncilMembers.id,
        questSlug: upCouncils.questSlug,
        bioregionName: bioregions.name,
        kind: upCouncilMembers.kind,
        councilRole: upCouncilMembers.councilRole,
        isFounding: upCouncilMembers.isFounding,
      })
      .from(upCouncilMembers)
      .innerJoin(upCouncils, eq(upCouncils.id, upCouncilMembers.councilId))
      .leftJoin(bioregions, eq(bioregions.id, upCouncils.bioregionId))
      .where(and(eq(upCouncilMembers.userId, ctx.user.id), eq(upCouncilMembers.status, "accepted")))
      .orderBy(upCouncilMembers.respondedAt);

    const askInvited = db
      .select({ n: sql<number>`count(*)` })
      .from(upPassports)
      .where(eq(upPassports.invitedBy, mine));

    const [passportRows, ledger, [totalRow], signals, councils, [invited], teams, quests, curates, editsWords] = await Promise.all([
      askPassport,
      askLedger,
      askTotal,
      askSignals,
      askCouncils,
      askInvited,
      myTeams(db, mine),
      myQuests(db, mine),
      isCurator(db, ctx.user),
      canEditWords(db, ctx.user),
    ]);
    const passport = passportRows[0] ?? null;

    return {
      passport: passport
        ? {
            league: passport.league,
            archetypeKey: passport.archetypeKey,
            councilRoles: asStringArray(passport.councilRoles),
            homePlace: passport.homePlace,
            gamesPlayed: passport.gamesPlayed,
            consentRecall: passport.consentRecall,
            consentAttribution: passport.consentAttribution,
            consentAgent: passport.consentAgent,
            availability: asNumberArray(passport.availability),
            inviteCode: passport.inviteCode,
            invitedBy: passport.invitedBy,
            completedAt: passport.completedAt,
            bioregionId: passport.bioregionId ?? null,
            pastGameIds: asJsonArray(passport.pastGameIds).filter((n): n is number => typeof n === "number"),
            playedEveryGame: Boolean(passport.playedEveryGame),
          }
        : null,
      stars: {
        total: Number(totalRow?.total ?? 0),
        entries: ledger.map((e) => ({
          id: e.id,
          amount: e.amount,
          label: UP_STAR_SOURCE_LABELS[e.source as UpStarSource] ?? "Contribution",
          createdAt: e.createdAt,
        })),
      },
      quests,
      signals,
      teams,
      councils,
      invitedCount: Number(invited?.n ?? 0),
      isCurator: curates,
      canEditWords: editsWords,
    };
  }),

  /** Make or update the passport. Stars once, when it first has a League and a character. */
  savePassport: protectedProcedure
    .use(rateLimited({ windowMs: 60_000, max: 20 }))
    .input(passportInput)
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const passport = await ensurePassport(db, ctx.user.id);
      const completesNow = !passport.completedAt && input.league !== null && input.archetypeKey !== null;
      if (input.bioregionId) {
        const known = await db
          .select({ id: bioregions.id })
          .from(bioregions)
          .where(and(eq(bioregions.id, input.bioregionId), eq(bioregions.approved, 1)))
          .limit(1);
        if (!known[0]) throw new TRPCError({ code: "BAD_REQUEST", message: "That bioregion isn't on the list." });
      }
      await db
        .update(upPassports)
        .set({
          league: input.league,
          archetypeKey: input.archetypeKey,
          councilRoles: [...new Set(input.councilRoles)],
          homePlace: cleanText(input.homePlace, 120),
          gamesPlayed: cleanText(input.gamesPlayed, 500),
          consentRecall: input.consentRecall,
          consentAttribution: input.consentAttribution,
          consentAgent: input.consentAgent,
          availability: cleanUtcHours(input.availability),
          ...(input.bioregionId !== undefined ? { bioregionId: input.bioregionId } : {}),
          ...(input.pastGameIds !== undefined ? { pastGameIds: [...new Set(input.pastGameIds)] } : {}),
          ...(input.playedEveryGame !== undefined ? { playedEveryGame: input.playedEveryGame } : {}),
          ...(completesNow ? { completedAt: new Date() } : {}),
        })
        .where(eq(upPassports.userId, ctx.user.id));
      let starsCredited = 0;
      if (completesNow) {
        const wrote = await creditStars(db, {
          userId: ctx.user.id,
          amount: UP_STAR_AWARDS.passport,
          source: "up_passport",
          refKey: starRefKey("up_passport", ctx.user.id),
        });
        if (wrote) starsCredited = UP_STAR_AWARDS.passport;
      }
      return { ok: true, starsCredited };
    }),

  /** Record who brought this person in, from a passport holder's personal link. Once only. */
  recordJoinCode: protectedProcedure
    .use(rateLimited({ windowMs: 60_000, max: 5 }))
    .input(z.object({ code: z.string().min(6).max(24) }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const inviter = await db.select({ userId: upPassports.userId }).from(upPassports).where(eq(upPassports.inviteCode, input.code)).limit(1);
      if (!inviter[0] || inviter[0].userId === ctx.user.id) return { recorded: false };
      const passport = await ensurePassport(db, ctx.user.id);
      if (passport.invitedBy) return { recorded: false };
      await db
        .update(upPassports)
        .set({ invitedBy: inviter[0].userId })
        .where(and(eq(upPassports.userId, ctx.user.id), isNull(upPassports.invitedBy)));
      await creditStars(db, {
        userId: inviter[0].userId,
        amount: UP_STAR_AWARDS.invitationAccepted,
        source: "up_invitation",
        refKey: starRefKey("up_invitation", "join", ctx.user.id),
      });
      return { recorded: true };
    }),

  /** Join a Quest. Makes the passport when there isn't one yet. */
  joinQuest: protectedProcedure
    .use(rateLimited({ windowMs: 60_000, max: 20 }))
    .input(z.object({ questSlug: questSlugSchema }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await ensurePassport(db, ctx.user.id);
      await joinQuest(db, ctx.user.id, input.questSlug);
      return { joined: await questJoinCount(db, input.questSlug) };
    }),

  /** Leave a Quest. The missions this person joined in it stay theirs. */
  leaveQuest: protectedProcedure
    .use(rateLimited({ windowMs: 60_000, max: 20 }))
    .input(z.object({ questSlug: questSlugSchema }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await leaveQuest(db, ctx.user.id, input.questSlug);
      return { joined: await questJoinCount(db, input.questSlug) };
    }),

  /**
   * Signal an Upgrade: "I want to work on this." Pressed on a Quest's own page
   * (questSlug), it joins that Quest too, so one press is the whole act.
   */
  signal: protectedProcedure
    .use(rateLimited({ windowMs: 60_000, max: 20 }))
    .input(z.object({
      upgradeSlug: z.string().min(1).max(120),
      note: z.string().max(280).nullable().optional(),
      questSlug: questSlugSchema.optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const rows = await db
        .select({ id: upUpgrades.id, status: upUpgrades.status, questSlugs: upUpgrades.questSlugs })
        .from(upUpgrades)
        .where(eq(upUpgrades.slug, input.upgradeSlug))
        .limit(1);
      const upgrade = rows[0];
      if (!upgrade || upgrade.status === "retired") {
        throw new TRPCError({ code: "NOT_FOUND", message: "That Upgrade is not open for signals." });
      }
      await ensurePassport(db, ctx.user.id);
      const note = cleanText(input.note ?? null, 280);
      // A signal sent without a note (a card's button, or the mission kept
      // through sign-in) never wipes the note this person already left.
      // Only a Quest this Upgrade belongs to. A curator can move it while the
      // page is open, and the signal still counts then.
      const quest = input.questSlug && asStringArray(upgrade.questSlugs).includes(input.questSlug) ? input.questSlug : null;
      const joinedQuest = await db.transaction(async (tx) => {
        await tx
          .insert(upSignals)
          .values({ upgradeId: upgrade.id, userId: ctx.user.id, note })
          .onDuplicateKeyUpdate({ set: input.note === undefined ? { upgradeId: upgrade.id } : { note } });
        return quest !== null && (await joinQuest(tx, ctx.user.id, quest));
      });
      await creditStars(db, {
        userId: ctx.user.id,
        amount: UP_STAR_AWARDS.signal,
        source: "up_signal",
        refKey: starRefKey("up_signal", ctx.user.id, upgrade.id),
        note: input.upgradeSlug,
      });
      return { ok: true, joinedQuest };
    }),

  /** Take a signal back, while no team has formed from it. */
  unsignal: protectedProcedure
    .use(rateLimited({ windowMs: 60_000, max: 20 }))
    .input(z.object({ upgradeSlug: z.string().min(1).max(120) }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const rows = await db.select({ id: upUpgrades.id }).from(upUpgrades).where(eq(upUpgrades.slug, input.upgradeSlug)).limit(1);
      if (!rows[0]) return { ok: true };
      await db
        .delete(upSignals)
        .where(and(eq(upSignals.upgradeId, rows[0].id), eq(upSignals.userId, ctx.user.id), isNull(upSignals.teamId)));
      return { ok: true };
    }),

  /**
   * Delete the passport and everything in it: the Quests they joined, what
   * they wrote down as contributions, signals not yet in a team, team places
   * (marked left, so the team keeps its history), Stars, and everything they
   * put to a Council. A Council place they held is emptied of
   * their name and words, and stays only as a count of who has served.
   * The ReGen Civics account itself stays; that is the hub's to delete.
   */
  deletePassport: protectedProcedure
    .use(rateLimited({ windowMs: 60_000, max: 3 }))
    .mutation(async ({ ctx }) => {
      const db = await requireDb();
      await db.transaction(async (tx) => {
        await tx.delete(upQuestJoins).where(eq(upQuestJoins.userId, ctx.user.id));
        await tx.delete(upContributions).where(eq(upContributions.userId, ctx.user.id));
        // What they decided for others stands, without their name or their words.
        await tx.update(upContributions).set({ reviewedBy: null, reviewNote: null }).where(eq(upContributions.reviewedBy, ctx.user.id));
        await tx.delete(upSignals).where(and(eq(upSignals.userId, ctx.user.id), isNull(upSignals.teamId)));
        await tx.update(upTeamMembers).set({ status: "left" }).where(eq(upTeamMembers.userId, ctx.user.id));
        await tx.delete(upStarLedger).where(eq(upStarLedger.userId, ctx.user.id));
        const standing = await tx.select({ id: upCouncilStanding.id }).from(upCouncilStanding).where(eq(upCouncilStanding.userId, ctx.user.id));
        await clearStanding(tx, standing.map((s) => s.id));
        await tx.delete(upCouncilBacking).where(eq(upCouncilBacking.userId, ctx.user.id));
        await tx.delete(upCouncilRecommendations).where(eq(upCouncilRecommendations.recommendedBy, ctx.user.id));
        await tx
          .update(upCouncilMembers)
          .set({ userId: null, name: "", line: null, organisation: null, personalNote: null, perspectives: null, status: "stepped_down" })
          .where(eq(upCouncilMembers.userId, ctx.user.id));
        await tx.update(upPassports).set({ invitedBy: null }).where(eq(upPassports.invitedBy, ctx.user.id));
        await tx.delete(upPassports).where(eq(upPassports.userId, ctx.user.id));
      });
      return { ok: true };
    }),

  /** Leave an Upgrade team. */
  leaveTeam: protectedProcedure
    .input(z.object({ teamId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await db
        .update(upTeamMembers)
        .set({ status: "left" })
        .where(and(eq(upTeamMembers.teamId, input.teamId), eq(upTeamMembers.userId, ctx.user.id)));
      return { ok: true };
    }),

  /** Any member can change where the team meets. https links only. */
  setMeetingLink: protectedProcedure
    .use(rateLimited({ windowMs: 60_000, max: 10 }))
    .input(z.object({ teamId: z.number().int().positive(), link: meetingLinkSchema }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const member = await db
        .select({ id: upTeamMembers.id })
        .from(upTeamMembers)
        .where(and(eq(upTeamMembers.teamId, input.teamId), eq(upTeamMembers.userId, ctx.user.id), eq(upTeamMembers.status, "joined")))
        .limit(1);
      if (!member[0]) throw new TRPCError({ code: "FORBIDDEN", message: "Only the team's members can change where it meets." });
      await db.update(upTeams).set({ meetingLink: input.link }).where(eq(upTeams.id, input.teamId));
      return { ok: true };
    }),

  /** Accept an approved invitation: fills the passport from it and credits whoever approved it. */
  acceptInvitation: protectedProcedure
    .use(rateLimited({ windowMs: 60_000, max: 5 }))
    .input(z.object({ token: z.string().min(16).max(64) }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const rows = await db.select().from(upInvitations).where(eq(upInvitations.token, input.token)).limit(1);
      const inv = rows[0];
      if (!inv || (inv.status !== "approved" && !(inv.status === "accepted" && inv.acceptedBy === ctx.user.id))) {
        throw new TRPCError({ code: "NOT_FOUND", message: "This invitation is not open." });
      }
      const passport = await ensurePassport(db, ctx.user.id);
      await db
        .update(upPassports)
        .set({
          ...(passport.league ? {} : { league: inv.league }),
          ...(passport.gamesPlayed ? {} : { gamesPlayed: inv.gamesPlayed }),
          ...(passport.invitedBy || inv.createdBy === ctx.user.id ? {} : { invitedBy: inv.createdBy }),
        })
        .where(eq(upPassports.userId, ctx.user.id));
      if (inv.status === "approved") {
        await db
          .update(upInvitations)
          .set({ status: "accepted", acceptedBy: ctx.user.id, acceptedAt: new Date() })
          .where(and(eq(upInvitations.id, inv.id), eq(upInvitations.status, "approved")));
        if (inv.createdBy !== ctx.user.id) {
          await creditStars(db, {
            userId: inv.createdBy,
            amount: UP_STAR_AWARDS.invitationAccepted,
            source: "up_invitation",
            refKey: starRefKey("up_invitation", "inv", inv.id),
          });
        }
      }
      return { ok: true };
    }),

  curate: curateRouter,
});
