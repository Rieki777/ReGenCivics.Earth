/**
 * Season Schedule tRPC router (/season-schedule).
 *
 * The land projects in a Season raise a hand for every weekly time they can
 * make. From the Season's `followsFrom` on, the schedule follows the vote the
 * way the Circle's does (rules in shared/seasonSchedule.ts, the move and its
 * email in server/lib/seasonSchedule.ts, ADR-64 and ADR-65).
 *
 * Public on purpose, like the Interoperability Circle's vote: most project
 * members have no account, so the browser holds a random voterKey and that key
 * owns the vote, one row per key per Season, updated in place.
 */
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, eq, isNull, sql } from "drizzle-orm";
import { adminProcedure, protectedProcedure, publicProcedure, rateLimited, router } from "../_core/trpc";
import { badgeIndex, emptyBadgeIndex, seasonVoteBadges } from "../lib/memberBadges";
import { getDb, setSiteSetting } from "../db";
import { seasonScheduleVotes } from "../../drizzle/schema";
import {
  ACTIVE_SEASON,
  SEASON_FACILITATION_MAX,
  SEASON_SLOT_KEYS,
  SEASON_TOPIC_MAX,
  nextSessionWeek,
  publicSeasonTally,
  seasonConfig,
  seasonRegister,
  seasonSettingKey,
  serializeOfferedTimes,
  serializeSeasonSlots,
  type SeasonScheduleConfig,
  type SeasonSlotTime,
} from "@shared/seasonSchedule";
import { movedByHand } from "@shared/seasonReturn";
import { cleanRepoUrl } from "@shared/interopTools";
import { eventStatusAt } from "../lib/eventStatusSweep";
import {
  recordSeasonFeedback,
  resolveSeasonState,
  seasonEpisodeRows,
  seasonFeedbackCount,
  seasonFeedbackRows,
  seasonPublicNotes,
  seasonStanding,
  setSeasonNotePublic,
  syncSeasonNow,
  syncSeasonSchedules,
} from "../lib/seasonSchedule";
import { untilRowsMoved } from "../lib/voteSync";
import { cleanDisplayName } from "./interopSessions";

/**
 * Every mutation here is public and unauthenticated, so each carries a per-IP
 * ceiling. Generous, because moving your own hands a few times is normal and a
 * whole land project may share one address; it is there to make minting fresh
 * voterKeys in a loop slow.
 */
const VOTE_LIMIT = { windowMs: 60_000, max: 20 };

/** Notes are written, not tapped: a handful a minute is plenty for a real person. */
const NOTE_LIMIT = { windowMs: 60_000, max: 5 };

/** A voterKey as the client generates it. Opaque to the server, so bound, not parsed. */
const voterKeySchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const seasonInput = z.string().max(50).optional();

function configFor(season: string | undefined): SeasonScheduleConfig {
  const config = seasonConfig(season ?? ACTIVE_SEASON);
  if (!config) throw new TRPCError({ code: "NOT_FOUND", message: "That Season has no schedule." });
  return config;
}

async function database() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
  return db;
}

/**
 * After a vote. Reading the state starts a new leader's day in the lead. When
 * the vote moves the sessions now, they have moved before the voter hears
 * back, so the next page anyone loads shows the new time. The vote is already
 * saved, so nothing here can fail it.
 */
async function carryVote(db: Awaited<ReturnType<typeof database>>, config: SeasonScheduleConfig): Promise<void> {
  try {
    const { applied, scheduled, following, decidedAt } = await resolveSeasonState(db, config, new Date());
    const moves = applied?.key !== scheduled.key || applied.hourPT !== scheduled.hourPT || (following && !decidedAt);
    if (moves) await untilRowsMoved(syncSeasonSchedules({ force: true }));
  } catch (err) {
    console.error("[seasonSchedule] carrying the vote failed:", err);
  }
}

export const seasonScheduleRouter = router({
  /**
   * Public: the offer, the live tally, where the vote stands, and every week's
   * session as scheduled. Names, projects, titles and times only.
   */
  state: publicProcedure
    .input(z.object({ season: seasonInput }).optional())
    .query(async ({ input }) => {
      const config = configFor(input?.season);
      const db = await database();
      const now = new Date();
      // Read together: each question asked after another costs someone far
      // from the database a full trip there.
      const [state, rows, publicNotes, badges] = await Promise.all([
        resolveSeasonState(db, config, now, cleanDisplayName),
        seasonEpisodeRows(db, config.season),
        seasonPublicNotes(db, config.season).catch((err: unknown): Awaited<ReturnType<typeof seasonPublicNotes>> => {
          console.error("[seasonSchedule] notes read failed:", err);
          return [];
        }),
        badgeIndex(db).catch(() => emptyBadgeIndex()),
      ]);
      // Beside the answer, once a minute: a time that takes over because the
      // clock moved on (a lead held for a day) shows on the next load. One a
      // vote moves is in the rows before the voter hears back (setSlots).
      void syncSeasonSchedules();
      const nextWeek = nextSessionWeek(
        rows.map((r) => ({ week: r.week, start: new Date(r.startTime), status: r.status })),
        now,
      );
      const notesForNext = nextWeek == null ? 0 : await seasonFeedbackCount(db, config.season, nextWeek).catch((err: unknown) => {
        console.error("[seasonSchedule] notes count failed:", err);
        return 0;
      });
      // Anonymous until enough projects have voted (Rye, 2026-09-28): the
      // winning day and each day's share of projects, and no counts, no names.
      // Names are withheld here, not just hidden by the page, so they cannot be
      // read from the network before the threshold.
      const tally = publicSeasonTally(state.tally, config.revealNamesAt);
      return {
        season: state.season,
        name: state.name,
        offered: state.offered,
        tally: tally.slots,
        anyVotes: tally.anyVotes,
        revealed: tally.revealed,
        revealNamesAt: config.revealNamesAt,
        leader: state.leader,
        // By hand or by a pin: the vote moves nothing, so the page asks for none.
        setByHand: state.setByHand,
        // The dates the vote counts from, for weeks that came back after a pause.
        newDates: state.back?.weeks ?? null,
        followsFrom: state.followsFrom,
        following: state.following,
        decided: state.decidedAt != null,
        scheduled: state.scheduled,
        // The projects in the room: names, projects and links people chose to
        // share. The links are cleaned again on the way out, so a row written
        // before the cleaner, or by any future caller, is still safe in an href.
        // Each entry carries its badges (accepted land project, Alliance
        // Partner), worked out now from the voter or the project's name, so a
        // vote cast before approval shows the badge as soon as it lands.
        register: seasonRegister(state.votes, cleanDisplayName, cleanRepoUrl, 60, (row) => seasonVoteBadges(badges, row)),
        nextWeek,
        notesForNext,
        // Only the notes their writers chose to share, and only what they chose
        // to sign them with. Names cleaned again on the way out.
        publicNotes: publicNotes.map((n) => ({
          week: n.week,
          topic: n.topic,
          facilitation: n.facilitation,
          displayName: cleanDisplayName(n.displayName),
          projectName: cleanDisplayName(n.projectName),
          createdAt: n.createdAt,
        })),
        selectionVideos: state.selectionVideos,
        sessions: rows
          .filter((r) => r.week != null && r.status !== "cancelled")
          .map((r) => ({
            week: r.week as number,
            title: r.title,
            startTime: r.startTime,
            endTime: r.endTime,
            // By the clock, the way the event lists say it.
            status: eventStatusAt(r, now),
          })),
      };
    }),

  /**
   * Public: set every time this voter can make. The same voterKey always owns
   * the same row, so calling again replaces that person's hands instead of
   * stuffing the count. An empty list withdraws the vote.
   */
  setSlots: publicProcedure
    .use(rateLimited(VOTE_LIMIT))
    .input(z.object({
      season: seasonInput,
      voterKey: voterKeySchema,
      slots: z.array(z.enum(SEASON_SLOT_KEYS)).max(SEASON_SLOT_KEYS.length),
      // Bounded well above the columns so a long paste is trimmed by
      // cleanDisplayName rather than rejected with nothing to show for it.
      displayName: z.string().max(200).optional(),
      projectName: z.string().max(300).optional(),
      projectUrl: z.string().max(500).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const config = configFor(input.season);
      const db = await database();
      const now = new Date();

      // The link is public and ends up in an href, so only http and https
      // survive. Something typed that does not clean is refused out loud,
      // rather than dropped where the person cannot see it vanish.
      const projectUrl = cleanRepoUrl(input.projectUrl);
      if (input.projectUrl && input.projectUrl.trim() && !projectUrl) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "That does not look like a link. Use a web address, like yourproject.org.",
        });
      }

      // Only times on offer count. A stale tab holding a retired time would
      // otherwise keep voting for something nobody can pick any more. An empty
      // list withdraws the hands but keeps the row, because the same row holds
      // the project and link on the register; the tally ignores it.
      const [state, { phase, next, setByHand }] = await Promise.all([
        resolveSeasonState(db, config, now),
        seasonStanding(db, config, now),
      ]);
      // Voting never closes while weeks are still to come (ADR-65): between
      // dates it picks the time the next ones will use. During a pause, and
      // once every week has run, there is no time to pick.
      if (phase === "paused") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `${config.name} is on pause, so there is no call time to vote on right now. The picks you saved before are kept.`,
        });
      }
      if (phase === "finished") {
        throw new TRPCError({ code: "BAD_REQUEST", message: `${config.name} has finished.` });
      }
      if (setByHand) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "The organizers set the time for these weeks, so there is no vote on it right now. The picks you saved before are kept.",
        });
      }
      const offered = new Set(state.offered.map((o) => o.key));
      const stored = serializeSeasonSlots(input.slots.filter((k) => offered.has(k)));

      const displayName = cleanDisplayName(input.displayName);
      const projectName = cleanDisplayName(input.projectName);
      // The page shows each time's share of projects, so a hand needs a
      // project to count toward. Taking hands down never does.
      if (stored && !projectName) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Add your land project first, so each project counts once.",
        });
      }
      await db
        .insert(seasonScheduleVotes)
        .values({ season: config.season, voterKey: input.voterKey, slots: stored, displayName, projectName, projectUrl, userId: ctx.user?.id ?? null })
        .onDuplicateKeyUpdate({
          // A signed-in vote records its voter for the badges; a guest's
          // never clears one that is already there.
          set: { slots: stored, displayName, projectName, projectUrl, ...(ctx.user ? { userId: ctx.user.id } : {}), updatedAt: sql`CURRENT_TIMESTAMP` },
        });
      if (next) await carryVote(db, config);
      return { ok: true as const };
    }),

  /**
   * Public: put a project, a link and a name on the register without touching
   * the hands. Works before, during and after voting, because the register is
   * the cohort's common ground for the whole Season: who is in the room and
   * where to find their work. Blank fields never erase what is already there.
   */
  setProject: publicProcedure
    .use(rateLimited(VOTE_LIMIT))
    .input(z.object({
      season: seasonInput,
      voterKey: voterKeySchema,
      displayName: z.string().max(200).optional(),
      projectName: z.string().max(300).optional(),
      projectUrl: z.string().max(500).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const config = configFor(input.season);
      const projectUrl = cleanRepoUrl(input.projectUrl);
      if (input.projectUrl && input.projectUrl.trim() && !projectUrl) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "That does not look like a link. Use a web address, like yourproject.org.",
        });
      }
      const displayName = cleanDisplayName(input.displayName);
      const projectName = cleanDisplayName(input.projectName);
      if (!displayName && !projectName && !projectUrl) return { ok: true as const };
      const db = await database();
      await db
        .insert(seasonScheduleVotes)
        .values({ season: config.season, voterKey: input.voterKey, slots: "", displayName, projectName, projectUrl, userId: ctx.user?.id ?? null })
        .onDuplicateKeyUpdate({
          set: {
            ...(ctx.user ? { userId: ctx.user.id } : {}),
            ...(displayName ? { displayName } : {}),
            ...(projectName ? { projectName } : {}),
            ...(projectUrl ? { projectUrl } : {}),
            updatedAt: sql`CURRENT_TIMESTAMP`,
          },
        });
      return { ok: true as const };
    }),

  /**
   * Signed in: attach this browser's vote to the account, so the badges know
   * whose it is, and say whether this person has voted this Season. Called by
   * the Season Schedule and the status page when someone signed in opens them.
   */
  linkMyVote: protectedProcedure
    .use(rateLimited(VOTE_LIMIT))
    .input(z.object({ season: seasonInput, voterKey: voterKeySchema.optional() }))
    .mutation(async ({ ctx, input }) => {
      const config = configFor(input.season);
      const db = await database();
      if (input.voterKey) {
        await db
          .update(seasonScheduleVotes)
          .set({ userId: ctx.user.id })
          .where(and(
            eq(seasonScheduleVotes.season, config.season),
            eq(seasonScheduleVotes.voterKey, input.voterKey),
            isNull(seasonScheduleVotes.userId),
          ));
      }
      const [row] = await db
        .select({ id: seasonScheduleVotes.id })
        .from(seasonScheduleVotes)
        .where(and(
          eq(seasonScheduleVotes.season, config.season),
          eq(seasonScheduleVotes.userId, ctx.user.id),
          sql`${seasonScheduleVotes.slots} <> ''`,
        ))
        .limit(1);
      return { voted: !!row, season: config.season, name: config.name };
    }),

  /**
   * Public: a note filed against the next session. What the cohort wants to
   * talk about, and how the facilitation is landing, taken in week by week as
   * the Season runs. The writer decides whether it shows on the page for the
   * cohort (Rye, 2026-09-28) or stays with the organizers; private is the
   * default, and an admin can take a public note down. A note with no name is
   * anonymous: nothing else ties it to a person.
   */
  sendFeedback: publicProcedure
    .use(rateLimited(NOTE_LIMIT))
    .input(z.object({
      season: seasonInput,
      topic: z.string().max(SEASON_TOPIC_MAX * 2).optional(),
      facilitation: z.string().max(SEASON_FACILITATION_MAX * 2).optional(),
      displayName: z.string().max(200).optional(),
      projectName: z.string().max(300).optional(),
      isPublic: z.boolean().optional(),
    }))
    .mutation(async ({ input }) => {
      const config = configFor(input.season);
      if (!input.topic?.trim() && !input.facilitation?.trim()) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Write something in either box first." });
      }
      const db = await database();
      const result = await recordSeasonFeedback(
        db,
        config,
        {
          topic: input.topic,
          facilitation: input.facilitation,
          displayName: cleanDisplayName(input.displayName),
          projectName: cleanDisplayName(input.projectName),
          isPublic: input.isPublic === true,
        },
        new Date(),
      );
      return { ok: true as const, week: result.week, isPublic: input.isPublic === true };
    }),

  /** Admin: every note for the Season, shared or not, newest first. */
  adminFeedback: adminProcedure
    .input(z.object({ season: seasonInput }).optional())
    .query(async ({ input }) => {
      const config = configFor(input?.season);
      const rows = await seasonFeedbackRows(await database(), config.season);
      return rows.map((r) => ({ ...r, isPublic: !!r.isPublic }));
    }),

  /**
   * Admin: take a shared note off the page. One way only: publishing a note
   * its writer kept private is the writer's call, never an admin's.
   */
  adminHideNote: adminProcedure
    .input(z.object({ season: seasonInput, id: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const config = configFor(input.season);
      await setSeasonNotePublic(await database(), config.season, input.id, false);
      return { ok: true as const };
    }),

  /** Admin: the vote, the settings, and every week with its admin-only flags. */
  adminState: adminProcedure
    .input(z.object({ season: seasonInput }).optional())
    .query(async ({ input }) => {
      const config = configFor(input?.season);
      const db = await database();
      const { config: _rules, back, told: _told, notice: _notice, ...state } = await resolveSeasonState(db, config, new Date(), cleanDisplayName);
      const rows = await seasonEpisodeRows(db, config.season);
      return {
        ...state,
        opening: config.opening,
        defaultFollowsFrom: config.followsFrom,
        revealNamesAt: config.revealNamesAt,
        sessions: rows.map((r) => ({
          id: r.id,
          week: r.week,
          title: r.title,
          startTime: r.startTime,
          status: r.status,
          staysPut: movedByHand({ week: r.week, start: new Date(r.startTime), manualOverride: !!r.manualOverride }, back),
        })),
      };
    }),

  /**
   * Admin: which weekdays the Season offers and at what Pacific hour. An empty
   * list is refused rather than stored: a vote with no times is a page with
   * nothing to tap.
   */
  adminSetOffered: adminProcedure
    .input(z.object({
      season: seasonInput,
      slots: z.array(z.object({
        key: z.enum(SEASON_SLOT_KEYS),
        hourPT: z.number().int().min(0).max(23),
      })).min(1).max(SEASON_SLOT_KEYS.length),
    }))
    .mutation(async ({ input }) => {
      const config = configFor(input.season);
      await setSiteSetting(seasonSettingKey(config.season, "offered"), serializeOfferedTimes(input.slots as SeasonSlotTime[]));
      const result = await syncSeasonNow(config);
      return { ok: true as const, result };
    }),

  /**
   * Admin: when the vote starts steering the schedule. A time in the past
   * starts it now; a later time holds the sessions still until then. null
   * goes back to the Season's default.
   */
  adminSetFollowsFrom: adminProcedure
    .input(z.object({ season: seasonInput, followsFrom: z.string().datetime().nullable() }))
    .mutation(async ({ input }) => {
      const config = configFor(input.season);
      await setSiteSetting(seasonSettingKey(config.season, "follows_from"), input.followsFrom ?? "");
      const result = await syncSeasonNow(config);
      return { ok: true as const, result };
    }),

  /** Admin: pin the Season to one offered time (overrides the vote), or let the vote pick again. Either ends a time set by hand. */
  adminPin: adminProcedure
    .input(z.object({ season: seasonInput, slot: z.enum(SEASON_SLOT_KEYS).nullable() }))
    .mutation(async ({ input }) => {
      const config = configFor(input.season);
      await setSiteSetting(seasonSettingKey(config.season, "pinned"), input.slot ?? "");
      await setSiteSetting(seasonSettingKey(config.season, "held"), "");
      const result = await syncSeasonNow(config);
      return { ok: true as const, result };
    }),

  /**
   * Admin: show or hide the page's note asking projects who missed Selection
   * Day for their video. Turn it off once the session has gone public.
   */
  adminSetSelectionVideos: adminProcedure
    .input(z.object({ season: seasonInput, open: z.boolean() }))
    .mutation(async ({ input }) => {
      const config = configFor(input.season);
      await setSiteSetting(seasonSettingKey(config.season, "selection_videos"), input.open ? "on" : "off");
      return { ok: true as const };
    }),

  /** Admin: run the sync now instead of waiting for the next sweep. */
  adminSync: adminProcedure
    .input(z.object({ season: seasonInput }).optional())
    .mutation(async ({ input }) => {
      const config = configFor(input?.season);
      const result = await syncSeasonNow(config);
      return { ok: true as const, result };
    }),
});
