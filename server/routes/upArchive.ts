/**
 * United Planet: from the archive to Upgrades.
 *
 * A curator pastes one recording's transcript (Descript holds close to 4,000
 * hours of them). It is read part by part; each part proposes Upgrades with
 * the exact words, speaker and timecode; a curator approves, edits or sets
 * each one aside.
 *
 * Consent (Lucian Tarnowski, 2026-12-22): how archive footage is shown is
 * still United Planet's to decide, so the defaults show least. A transcript
 * needs a curator to confirm the people recorded agreed to it. Passages can be
 * left out, and are gone before anything is stored. An approved Upgrade says
 * which game it came from; the speaker's name, their words and a clip each
 * stay private until a curator turns them on. Clips are links into the
 * recording, never copies of it.
 */

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { router, protectedProcedure, rateLimited } from "../_core/trpc";
import { logger } from "../_core/logger";
import { isLLMConfigured, LLMBudgetExceededError } from "../_core/llm";
import { upArchiveTranscripts, upPastGames, upUpgradeCandidates, upUpgradeSources, upUpgrades } from "../../drizzle/schema";
import { UP_QUEST_SLUGS, UP_STAR_AWARDS } from "@shared/upGame";
import { leaveOut, parseTimeRanges, parseTranscript, transcriptParts, type TranscriptSegment } from "@shared/upTranscript";
import { asJsonArray, asStringArray, assertCurator, cleanText, requireDb } from "../lib/upAccess";
import { proposeUpgrades } from "../lib/upArchiveReader";
import { creditStars, starRefKey } from "../lib/upStars";
import { uniqueUpgradeSlug } from "../lib/upSlug";
import { refuseUnfit } from "../lib/upWords";

const log = logger("up-archive");

const idSchema = z.number().int().positive();
const curatorRate = rateLimited({ windowMs: 60_000, max: 40 });

/** Where a clip link may point. A curator pastes these, and visitors follow them. */
const CLIP_HOSTS = ["descript.com", "youtube.com", "youtu.be", "vimeo.com"];

/** An https link to a recording on one of those hosts, tidied; null when empty. Throws on anything else. */
export function clipLink(raw: string | null): string | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  let url: URL | null = null;
  try {
    url = new URL(text);
  } catch {
    url = null;
  }
  const host = url?.hostname.toLowerCase() ?? "";
  const known = CLIP_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  if (!url || url.protocol !== "https:" || url.username || url.password || url.port || !known || url.href.length > 500) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Use an https link to the recording on Descript, YouTube or Vimeo." });
  }
  return url.href;
}

function readSegments(value: unknown): TranscriptSegment[] {
  return asJsonArray(value).flatMap((v) => {
    const s = v as Partial<TranscriptSegment> | null;
    return s && typeof s.text === "string" && typeof s.start === "number" ? [{ start: s.start, text: s.text, speaker: typeof s.speaker === "string" ? s.speaker : null }] : [];
  });
}

type OpenPart = { part: number; since: number };

/** Parts started and not finished. */
const readOpenParts = (value: unknown): OpenPart[] =>
  asJsonArray(value).flatMap((v) => {
    const p = v as Partial<OpenPart> | null;
    return p && typeof p.part === "number" && typeof p.since === "number" ? [{ part: p.part, since: p.since }] : [];
  });

/** A reading that hasn't answered by now never will: the server restarted under it. */
const READING_GIVEN_UP_MS = 10 * 60_000;

const affected = (result: any): number => Number((Array.isArray(result) ? result[0] : result)?.affectedRows ?? 0);
const insertedId = (result: any): number => Number((Array.isArray(result) ? result[0] : result)?.insertId);

/** An approved source as a curator sees it. */
const curatorSource = ({ source, slug, title }: { source: typeof upUpgradeSources.$inferSelect; slug: string; title: string }) => ({
  id: source.id,
  slug,
  title,
  quote: source.quote,
  speaker: source.speaker,
  startSec: source.startSec,
  clipUrl: source.clipUrl,
  showSpeaker: Boolean(source.showSpeaker),
  showQuote: Boolean(source.showQuote),
});

export const upArchiveRouter = router({
  /** The transcripts a curator has added, and how far each has been read. */
  transcripts: protectedProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    await assertCurator(db, ctx.user);
    const rows = await db
      .select({
        id: upArchiveTranscripts.id,
        title: upArchiveTranscripts.title,
        gameTitle: upPastGames.title,
        partCount: upArchiveTranscripts.partCount,
        nextPart: upArchiveTranscripts.nextPart,
        openParts: upArchiveTranscripts.openParts,
        createdAt: upArchiveTranscripts.createdAt,
      })
      .from(upArchiveTranscripts)
      .leftJoin(upPastGames, eq(upPastGames.id, upArchiveTranscripts.pastGameId))
      .orderBy(desc(upArchiveTranscripts.id))
      .limit(100);
    const counts = rows.length
      ? await db
          .select({ transcriptId: upUpgradeCandidates.transcriptId, status: upUpgradeCandidates.status, n: sql<number>`count(*)` })
          .from(upUpgradeCandidates)
          .where(inArray(upUpgradeCandidates.transcriptId, rows.map((r) => r.id)))
          .groupBy(upUpgradeCandidates.transcriptId, upUpgradeCandidates.status)
      : [];
    // Credits whose transcript has been removed still show on their Upgrades,
    // so a curator has to be able to hide them when someone changes their mind.
    const kept = await db
      .select({ source: upUpgradeSources, slug: upUpgrades.slug, title: upUpgrades.title })
      .from(upUpgradeSources)
      .innerJoin(upUpgrades, eq(upUpgrades.id, upUpgradeSources.upgradeId))
      .where(isNull(upUpgradeSources.candidateId))
      .orderBy(desc(upUpgradeSources.id))
      .limit(300);
    const count = (id: number, status: string) => Number(counts.find((c) => c.transcriptId === id && c.status === status)?.n ?? 0);
    return {
      canRead: isLLMConfigured(),
      transcripts: rows.map((r) => ({
        id: r.id,
        title: r.title,
        gameTitle: r.gameTitle,
        partCount: r.partCount,
        partsLeft: r.partCount - r.nextPart + readOpenParts(r.openParts).length,
        waiting: count(r.id, "new"),
        approved: count(r.id, "approved"),
        createdAt: r.createdAt,
      })),
      credits: kept.map(curatorSource),
    };
  }),

  /** Add one recording's transcript. Left-out passages are dropped before it is stored. */
  addTranscript: protectedProcedure
    .use(rateLimited({ windowMs: 60 * 60_000, max: 30 }))
    .input(
      z.object({
        title: z.string().trim().min(1).max(200),
        pastGameId: idSchema.nullable(),
        recordingUrl: z.string().max(500).nullable(),
        transcript: z.string().min(40).max(1_000_000),
        leaveOut: z.string().max(4000),
        consentConfirmed: z.literal(true),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertCurator(db, ctx.user);
      const title = cleanText(input.title, 200);
      if (!title) throw new TRPCError({ code: "BAD_REQUEST", message: "Name the recording." });
      const ranges = parseTimeRanges(input.leaveOut);
      if (!ranges) throw new TRPCError({ code: "BAD_REQUEST", message: "One of the passages to leave out can't be read. Write each like 0:10:00 to 0:25:00, one to a line." });
      const parsed = parseTranscript(input.transcript);
      if (parsed.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "There's nothing to read in that transcript." });
      if (!parsed.some((s) => s.start > 0)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That transcript has no timecodes. Export it again from Descript with timecodes and speaker labels on." });
      }
      const segments = leaveOut(parsed, ranges);
      if (segments.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "The passages to leave out cover the whole recording." });
      if (input.pastGameId) {
        const game = await db.select({ id: upPastGames.id }).from(upPastGames).where(eq(upPastGames.id, input.pastGameId)).limit(1);
        if (!game[0]) throw new TRPCError({ code: "BAD_REQUEST", message: "That game isn't on the list." });
      }
      const result = await db.insert(upArchiveTranscripts).values({
        title,
        pastGameId: input.pastGameId,
        recordingUrl: clipLink(input.recordingUrl),
        segments,
        partCount: transcriptParts(segments).length,
        openParts: [],
        consentConfirmedBy: ctx.user.id,
        createdBy: ctx.user.id,
      });
      return { id: insertedId(result), segments: segments.length, leftOut: parsed.length - segments.length };
    }),

  /**
   * Read the next part. The part is claimed under a row lock before the model
   * is called, so nobody reads or pays for the same part twice. A part whose
   * reading fails, or never comes back, is offered again.
   */
  readNext: protectedProcedure
    .use(rateLimited({ windowMs: 60 * 60_000, max: 150 }))
    .input(z.object({ transcriptId: idSchema }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertCurator(db, ctx.user);
      const claim = await db.transaction(async (tx) => {
        const [row] = await tx.select().from(upArchiveTranscripts).where(eq(upArchiveTranscripts.id, input.transcriptId)).limit(1).for("update");
        if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "That transcript has been removed." });
        const open = readOpenParts(row.openParts);
        const now = Date.now();
        const fresh = row.nextPart < row.partCount;
        const part = fresh ? row.nextPart : open.find((p) => p.since < now - READING_GIVEN_UP_MS)?.part;
        if (part === undefined) return null;
        await tx
          .update(upArchiveTranscripts)
          .set({ nextPart: fresh ? row.nextPart + 1 : row.nextPart, openParts: [...open.filter((p) => p.part !== part), { part, since: now }] })
          .where(eq(upArchiveTranscripts.id, row.id));
        return { part, since: now, segments: row.segments };
      });
      if (!claim) return { done: true, found: 0 };

      /**
       * Close this claim under the transcript's lock. False when the
       * transcript has been removed, or someone else has taken the part over:
       * then nothing found here may be kept.
       */
      const settle = (found: Awaited<ReturnType<typeof proposeUpgrades>> | null) =>
        db.transaction(async (tx) => {
          const [row] = await tx
            .select({ openParts: upArchiveTranscripts.openParts })
            .from(upArchiveTranscripts)
            .where(eq(upArchiveTranscripts.id, input.transcriptId))
            .limit(1)
            .for("update");
          const open = readOpenParts(row?.openParts);
          if (!open.some((p) => p.part === claim.part && p.since === claim.since)) return false;
          const others = open.filter((p) => p.part !== claim.part);
          await tx
            .update(upArchiveTranscripts)
            .set({ openParts: found ? others : [...others, { part: claim.part, since: 0 }] })
            .where(eq(upArchiveTranscripts.id, input.transcriptId));
          if (found && found.length > 0) {
            await tx.insert(upUpgradeCandidates).values(found.map((p) => ({ transcriptId: input.transcriptId, part: claim.part, ...p })));
          }
          return true;
        });

      try {
        const segments = readSegments(claim.segments);
        const range = transcriptParts(segments)[claim.part];
        const proposals = range ? await proposeUpgrades(segments.slice(range[0], range[1])) : [];
        const kept = await settle(proposals);
        return { done: !kept, found: kept ? proposals.length : 0 };
      } catch (err) {
        await settle(null).catch(() => undefined);
        // Ids only: the transcript is private.
        log.warn(`transcript ${input.transcriptId} part ${claim.part}: ${err instanceof Error ? err.name : "failed"}`);
        throw new TRPCError({
          code: err instanceof LLMBudgetExceededError ? "TOO_MANY_REQUESTS" : "SERVICE_UNAVAILABLE",
          message: err instanceof LLMBudgetExceededError ? "Today's reading allowance is used up. Carry on tomorrow; nothing is lost." : "That part couldn't be read. It's back in the queue, so press Read again.",
        });
      }
    }),

  /** What the reader proposed, waiting for a curator, and what has been approved. */
  review: protectedProcedure.input(z.object({ transcriptId: idSchema })).query(async ({ ctx, input }) => {
    const db = await requireDb();
    await assertCurator(db, ctx.user);
    const waiting = await db
      .select()
      .from(upUpgradeCandidates)
      .where(and(eq(upUpgradeCandidates.transcriptId, input.transcriptId), eq(upUpgradeCandidates.status, "new")))
      .orderBy(upUpgradeCandidates.startSec, upUpgradeCandidates.id)
      .limit(300);
    const approved = await db
      .select({ source: upUpgradeSources, slug: upUpgrades.slug, title: upUpgrades.title })
      .from(upUpgradeSources)
      .innerJoin(upUpgradeCandidates, eq(upUpgradeCandidates.id, upUpgradeSources.candidateId))
      .innerJoin(upUpgrades, eq(upUpgrades.id, upUpgradeSources.upgradeId))
      .where(eq(upUpgradeCandidates.transcriptId, input.transcriptId))
      .orderBy(upUpgradeSources.startSec)
      .limit(300);
    const [transcript] = await db
      .select({ recordingUrl: upArchiveTranscripts.recordingUrl })
      .from(upArchiveTranscripts)
      .where(eq(upArchiveTranscripts.id, input.transcriptId))
      .limit(1);
    return {
      recordingUrl: transcript?.recordingUrl ?? null,
      waiting: waiting.map((c) => ({ id: c.id, title: c.title, story: c.story, questSlugs: asStringArray(c.questSlugs), quote: c.quote, speaker: c.speaker, startSec: c.startSec })),
      approved: approved.map(curatorSource),
    };
  }),

  /** Approve a proposal, edited or as it stands. It becomes an Upgrade people can signal. */
  approve: protectedProcedure
    .use(curatorRate)
    .input(
      z.object({
        candidateId: idSchema,
        title: z.string().trim().min(3).max(200),
        story: z.string().trim().min(10).max(2000),
        questSlugs: z.array(z.string().refine((s) => UP_QUEST_SLUGS.includes(s), "Unknown Quest")).min(1).max(4),
        clipUrl: z.string().max(500).nullable(),
        showSpeaker: z.boolean(),
        showQuote: z.boolean(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertCurator(db, ctx.user);
      const title = cleanText(input.title, 200);
      const story = cleanText(input.story, 2000);
      if (!title || !story) throw new TRPCError({ code: "BAD_REQUEST", message: "An Upgrade needs a title and a story." });
      refuseUnfit(ctx.user, `${title}. ${story}`);
      const clipUrl = clipLink(input.clipUrl);
      const made = await db.transaction(async (tx) => {
        const [candidate] = await tx.select().from(upUpgradeCandidates).where(eq(upUpgradeCandidates.id, input.candidateId)).limit(1).for("update");
        if (!candidate || candidate.status !== "new") throw new TRPCError({ code: "CONFLICT", message: "Someone has already looked at that one." });
        const [transcript] = await tx
          .select({ pastGameId: upArchiveTranscripts.pastGameId })
          .from(upArchiveTranscripts)
          .where(eq(upArchiveTranscripts.id, candidate.transcriptId))
          .limit(1);
        const slug = await uniqueUpgradeSlug(tx, title);
        const upgradeId = insertedId(
          await tx.insert(upUpgrades).values({
            slug,
            title,
            story,
            questSlugs: [...new Set(input.questSlugs)],
            status: "proposed",
            sourceNote: null,
            createdBy: ctx.user.id,
            updatedBy: ctx.user.id,
          }),
        );
        await tx.insert(upUpgradeSources).values({
          upgradeId,
          candidateId: candidate.id,
          pastGameId: transcript?.pastGameId ?? null,
          // From the stored candidate, never from the request: a credit is what was said.
          quote: candidate.quote,
          speaker: candidate.speaker,
          startSec: candidate.startSec,
          clipUrl,
          showSpeaker: input.showSpeaker,
          showQuote: input.showQuote,
          createdBy: ctx.user.id,
        });
        await tx
          .update(upUpgradeCandidates)
          .set({ status: "approved", upgradeId, reviewedBy: ctx.user.id, reviewedAt: new Date() })
          .where(eq(upUpgradeCandidates.id, candidate.id));
        return { upgradeId, slug };
      });
      await creditStars(db, {
        userId: ctx.user.id,
        amount: UP_STAR_AWARDS.upgradeNamed,
        source: "up_upgrade_named",
        refKey: starRefKey("up_upgrade_named", made.upgradeId),
      });
      return { slug: made.slug };
    }),

  setAside: protectedProcedure.use(curatorRate).input(z.object({ candidateId: idSchema })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    await assertCurator(db, ctx.user);
    await db
      .update(upUpgradeCandidates)
      .set({ status: "set_aside", reviewedBy: ctx.user.id, reviewedAt: new Date() })
      .where(and(eq(upUpgradeCandidates.id, input.candidateId), eq(upUpgradeCandidates.status, "new")));
    return { ok: true };
  }),

  /** Change what an approved source shows, or take the clip away. */
  setSource: protectedProcedure
    .use(curatorRate)
    .input(z.object({ sourceId: idSchema, showSpeaker: z.boolean(), showQuote: z.boolean(), clipUrl: z.string().max(500).nullable() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertCurator(db, ctx.user);
      const result = await db
        .update(upUpgradeSources)
        .set({ showSpeaker: input.showSpeaker, showQuote: input.showQuote, clipUrl: clipLink(input.clipUrl) })
        .where(eq(upUpgradeSources.id, input.sourceId));
      if (affected(result) === 0) throw new TRPCError({ code: "NOT_FOUND", message: "That source has been removed." });
      return { ok: true };
    }),

  /**
   * Remove a transcript and everything still private in it. The Upgrades it
   * gave stay; the words, names and clips behind them go too when asked, for
   * when someone takes their consent back.
   */
  removeTranscript: protectedProcedure
    .use(curatorRate)
    .input(z.object({ transcriptId: idSchema, withSources: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertCurator(db, ctx.user);
      await db.transaction(async (tx) => {
        const candidates = await tx.select({ id: upUpgradeCandidates.id }).from(upUpgradeCandidates).where(eq(upUpgradeCandidates.transcriptId, input.transcriptId));
        if (candidates.length > 0) {
          const ids = candidates.map((c) => c.id);
          if (input.withSources) await tx.delete(upUpgradeSources).where(inArray(upUpgradeSources.candidateId, ids));
          else await tx.update(upUpgradeSources).set({ candidateId: null }).where(inArray(upUpgradeSources.candidateId, ids));
          await tx.delete(upUpgradeCandidates).where(inArray(upUpgradeCandidates.id, ids));
        }
        await tx.delete(upArchiveTranscripts).where(eq(upArchiveTranscripts.id, input.transcriptId));
      });
      return { ok: true };
    }),
});
