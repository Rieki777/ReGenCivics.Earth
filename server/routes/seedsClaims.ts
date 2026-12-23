// server/routes/seedsClaims.ts
import { publicProcedure, adminProcedure, rateLimited, router } from "../_core/trpc";
import { z } from "zod";
import { getDb } from "../db";
import { TRPCError } from "@trpc/server";
import { eq, and, like, or, desc, count, inArray } from "drizzle-orm";
import { seedsClaims, seedsContributions, users } from "../../drizzle/schema";

import { getGameVariable } from "../game";
import { SEEDS_REGEN_PER_USD as SEEDS_REGEN_PER_USD_FALLBACK } from "@shared/gameMechanics";
import { SEEDS_EVIDENCE_MAX_FILES, SEEDS_EVIDENCE_MAX_LINKS, parseEvidenceUrls } from "@shared/seedsClaims";
import { deriveSeedsClaimAmounts } from "../lib/seedsClaimAmounts";
import { appendClaimNote, canAutoApprove, claimAccess, nextVersionAt } from "../lib/seedsClaimRules";
import {
  SeedsClaimCreditedToOther,
  getSeedsClaimCredits,
  reverseSeedsClaim,
  settleSeedsClaim,
} from "../lib/seedsClaimLedger";
import { seedsClaimDecisionMail } from "../lib/seedsClaimMail";
import { notifyOwner } from "../_core/notification";
import { sendEmail, toAbsoluteUrl, type EmailSendStatus } from "../_core/email";

// $ReGen credited per $1 USD of SEEDS contribution. Read from the
// `seeds.regen_per_usd` game variable (tunable in the admin UI) so the claim
// page and the credit path share one source of truth. The claim amount is
// ALWAYS derived server-side as authoritative USD * this rate; it is never
// taken from client input (that was the unauthenticated minting hole).
async function getSeedsRegenPerUsd(): Promise<number> {
  try {
    return await getGameVariable("seeds.regen_per_usd");
  } catch {
    return SEEDS_REGEN_PER_USD_FALLBACK;
  }
}

// Validation schemas
const seedsAccountSchema = z
  .string()
  .min(1, "SEEDS account required")
  .max(12, "SEEDS account must be 12 chars or less")
  .regex(/^[a-z0-9.]*$/, "SEEDS account must be lowercase alphanumeric and dots only");

const ethereumAddressSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{40}$/, "Invalid Ethereum address format");

const emailSchema = z.string().email("Invalid email format");

/**
 * What `lookup` may say about an existing claim.
 *
 * The lookup key is a SEEDS account name, which is public on-chain, so
 * anyone can type someone else's. Everything else on the row (email,
 * baseWalletAddress, the claimed amounts, disputeReason, evidenceUrls,
 * adminNotes, reviewedBy) belongs to the claimant and the reviewers.
 */
export const PUBLIC_SEEDS_CLAIM_COLUMNS = {
  id: seedsClaims.id,
  status: seedsClaims.status,
  createdAt: seedsClaims.createdAt,
} as const;

/**
 * Tell the claimant what was decided, by email and on their profile. Never
 * throws: the decision is already saved, and the admin sees the email status.
 */
async function tellClaimant(input: {
  claim: typeof seedsClaims.$inferSelect;
  decision: "approved" | "denied" | "flagged";
  credited: boolean;
  reversed: number;
  message: string | null;
}): Promise<EmailSendStatus | "no_email"> {
  const { claim } = input;
  const mail = seedsClaimDecisionMail({
    decision: input.decision,
    seedsAccount: claim.seedsAccount,
    claimedUsdAmount: claim.claimedUsdAmount,
    regenAmount: claim.regenAmount,
    credited: input.credited,
    reversed: input.reversed,
    message: input.message,
    claimUrl: toAbsoluteUrl("/claim-seeds"),
    profileUrl: toAbsoluteUrl("/profile"),
    connectUrl: toAbsoluteUrl("/connect"),
  });
  if (claim.userId != null) {
    try {
      const { createUserNotification } = await import("../db");
      await createUserNotification({
        userId: claim.userId,
        type: "system",
        title: mail.title,
        message: mail.summary,
        link: input.decision === "approved" ? "/profile" : input.decision === "flagged" ? "/claim-seeds" : "/connect",
      });
    } catch (err) {
      console.error("[seedsClaims] notice failed for claim", claim.id, err);
    }
  }
  if (!claim.email.trim()) return "no_email";
  try {
    const sent = await sendEmail({
      to: claim.email,
      subject: mail.subject,
      html: mail.html,
      template: "seeds_claim_decision",
    });
    return sent.status;
  } catch (err) {
    console.error("[seedsClaims] decision email failed for claim", claim.id, err);
    return "provider_error";
  }
}

export const seedsClaimsRouter = router({
  /**
   * PUBLIC: Look up SEEDS account and check for existing claim
   */
  lookup: publicProcedure
    .input(
      z.object({
        seedsAccount: seedsAccountSchema,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database unavailable",
        });
      }

      // Find all contributions for this account
      const contributions = await db
        .select()
        .from(seedsContributions)
        .where(eq(seedsContributions.recipientAccount, input.seedsAccount));

      const found = contributions.length > 0;
      const totalUsd = contributions.reduce((sum, c) => sum + c.usdValue, 0);

      const transactions = contributions.map((c) => ({
        transactionId: c.transactionId,
        date: c.date,
        usdValue: c.usdValue,
      }));

      // Check for existing claim.
      //
      // The lookup key is a SEEDS account name, which is public on-chain, so
      // anyone can type someone else's. The claim row holds the claimant's
      // email, their Base wallet, their dispute text and the admin review
      // trail, and returning the row handed all of that to whoever guessed
      // the name. The claim page needs that a claim exists, where it stands,
      // and whether this person may change it (claimAccess, worked out here so
      // the email and the owner never leave the server).
      const [existingClaim] = await db
        .select(PUBLIC_SEEDS_CLAIM_COLUMNS)
        .from(seedsClaims)
        .where(eq(seedsClaims.seedsAccount, input.seedsAccount))
        .limit(1);
      const [ownership] = existingClaim
        ? await db
            .select({
              status: seedsClaims.status,
              isDispute: seedsClaims.isDispute,
              userId: seedsClaims.userId,
              email: seedsClaims.email,
            })
            .from(seedsClaims)
            .where(eq(seedsClaims.id, existingClaim.id))
            .limit(1)
        : [];
      const access = claimAccess(ownership ?? null, ctx.user ?? null);

      return {
        found,
        totalUsd,
        transactions,
        existingClaim: existingClaim ?? undefined,
        /** Set when this person cannot file for the account, with the reason to show. */
        blocked: access.ok ? undefined : { reason: access.reason, message: access.message },
      };
    }),

  /**
   * PUBLIC: Submit or update a SEEDS claim.
   *
   * Security model: guests may RECORD a claim (stored for the post-window
   * batch mint Rye runs after on-chain verification), but the private-ledger
   * auto-credit only fires for an AUTHENTICATED user and credits that user,
   * never an email lookup. Every monetary figure is recomputed server-side
   * from the authoritative `seeds_contributions` table; client-supplied USD
   * and $ReGen amounts are treated as untrusted and ignored. The claim is
   * bound to the account that filed it (`userId`, ADR-86), so nobody else can
   * replace its wallet or amount, or be credited for it a second time.
   *
   * A custom claim (isDispute) is somebody's own total. It needs an account, a
   * reason and at least one file or link, and it waits for a person: nothing
   * is credited until adminReview approves it.
   */
  submit: publicProcedure
    .use(rateLimited({ windowMs: 60 * 1000, max: 5 }))
    .input(
      z.object({
        seedsAccount: seedsAccountSchema,
        email: emailSchema,
        // The USD/regen numbers below are advisory only for accounts we have
        // records for. The server derives the real values from
        // seeds_contributions and ignores these for any money movement.
        // spentUsdAmount is the one genuine user input on the found path.
        // Custom claims carry their own claimedUsdAmount, stay pending and are
        // never auto-credited.
        originalUsdTotal: z.number().min(0, "Original USD cannot be negative"),
        spentUsdAmount: z.number().min(0, "Spent amount cannot be negative"),
        claimedUsdAmount: z.number().positive("Claimed USD must be positive"),
        regenAmount: z.number().min(0, "Regen amount cannot be negative"),
        baseWalletAddress: ethereumAddressSchema,
        isDispute: z.boolean().default(false),
        disputeReason: z.string().max(5000).optional(),
        evidenceUrls: z.string().max(20_000).optional(), // JSON array string
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database unavailable",
        });
      }

      const disputeReason = input.isDispute ? input.disputeReason?.trim() || null : null;
      const evidence = input.isDispute ? parseEvidenceUrls(input.evidenceUrls) : [];
      if (input.isDispute) {
        if (!ctx.user) {
          throw new TRPCError({
            code: "UNAUTHORIZED",
            message: "Sign in to send a custom claim, so we know whose profile the tokens go to.",
          });
        }
        if (!disputeReason) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Tell us how you got to your total.",
          });
        }
        if (evidence.length === 0) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Add at least one screenshot, file or link we can check.",
          });
        }
        if (evidence.length > SEEDS_EVIDENCE_MAX_FILES + SEEDS_EVIDENCE_MAX_LINKS) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `Send up to ${SEEDS_EVIDENCE_MAX_FILES} files and ${SEEDS_EVIDENCE_MAX_LINKS} links.`,
          });
        }
      }

      // AUTHORITATIVE USD: recompute from our contribution records. Never
      // trust the client's originalUsdTotal. An account with no recorded
      // contributions can only file a custom claim, which stays pending for
      // admin review and is never auto-credited.
      const contributions = await db
        .select()
        .from(seedsContributions)
        .where(eq(seedsContributions.recipientAccount, input.seedsAccount));
      const serverTotalUsd = contributions.reduce((sum, c) => sum + c.usdValue, 0);
      const regenPerUsd = await getSeedsRegenPerUsd();
      const derived = deriveSeedsClaimAmounts({
        isDispute: input.isDispute,
        contributionTotalUsd: serverTotalUsd,
        spentUsdAmount: input.spentUsdAmount,
        claimedUsdAmount: input.claimedUsdAmount,
        regenPerUsd,
      });
      if (!derived.ok) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: derived.message,
        });
      }
      const { originalUsdTotal, spentUsdAmount, claimedUsdAmount, regenAmount } = derived;

      const currentUserId: number | null = ctx.user?.id ?? null;

      // Check for existing claim
      const [existing] = await db
        .select()
        .from(seedsClaims)
        .where(eq(seedsClaims.seedsAccount, input.seedsAccount))
        .limit(1);

      const access = claimAccess(existing ?? null, ctx.user ?? null);
      if (!access.ok) {
        throw new TRPCError({
          code: access.reason === "sign_in" ? "UNAUTHORIZED" : "FORBIDDEN",
          message: access.message,
        });
      }

      const now = new Date();
      const canAutoCredit = canAutoApprove({
        isDispute: input.isDispute,
        claimedUsdAmount,
        maxClaimableUsd: originalUsdTotal - spentUsdAmount,
        signedIn: currentUserId != null,
        existing: existing ?? null,
      });
      const autoStatus: "approved" | "pending" = canAutoCredit ? "approved" : "pending";

      // A claim from before ADR-86 can have its credit on another account.
      // Checked before the row changes, so a refusal changes nothing.
      if (existing && currentUserId != null) {
        const credits = (await getSeedsClaimCredits([existing.id])).get(existing.id) ?? [];
        if (credits.some((c) => c.userId !== currentUserId && c.amount > 0)) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message:
              "This SEEDS claim has already been credited to another member. Write to us from the Connect page if this is an error.",
          });
        }
      }

      const claimValues = {
        email: input.email.trim(),
        originalUsdTotal,
        spentUsdAmount,
        claimedUsdAmount,
        regenAmount,
        baseWalletAddress: input.baseWalletAddress,
        isDispute: input.isDispute,
        disputeReason,
        evidenceUrls: evidence.length > 0 ? JSON.stringify(evidence) : null,
        status: autoStatus,
        reviewedAt: canAutoCredit ? now : null,
        reviewedBy: null,
        userId: currentUserId,
        updatedAt: nextVersionAt(existing?.updatedAt ?? null, now),
      };

      let claimId: number;
      if (existing) {
        // The new version replaces the old one, so what the old one said stays
        // in the notes for whoever reviews it.
        const before = [
          `Claimant sent a new version. Before: $${existing.claimedUsdAmount.toFixed(2)}${existing.isDispute ? " custom" : ""}, ${existing.status}, wallet ${existing.baseWalletAddress}.`,
          ...(existing.evidenceUrls && existing.evidenceUrls !== claimValues.evidenceUrls
            ? [`Earlier evidence: ${parseEvidenceUrls(existing.evidenceUrls).join(" ")}`]
            : []),
        ].join(" ");
        // Only over the version checked above. Without this, a new version sent
        // while an admin was denying the claim would put it back to pending.
        const updated = await db
          .update(seedsClaims)
          .set({ ...claimValues, adminNotes: appendClaimNote(existing.adminNotes, before, now) })
          .where(
            and(
              eq(seedsClaims.id, existing.id),
              eq(seedsClaims.status, existing.status),
              eq(seedsClaims.updatedAt, existing.updatedAt),
            ),
          );
        if (!((updated[0] as any)?.affectedRows > 0)) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "This claim was just updated by someone else. Look up the account again to see where it stands.",
          });
        }
        claimId = existing.id;
      } else {
        const result = await db.insert(seedsClaims).values({
          seedsAccount: input.seedsAccount,
          ...claimValues,
          createdAt: now,
        });

        const insertId = (result[0] as any)?.insertId;
        if (!insertId) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to create claim",
          });
        }
        claimId = insertId;
      }

      // Auto-credit the AUTHENTICATED user's private $ReGen ledger. A resubmit
      // only moves the difference (settleSeedsClaim works from the ledger).
      let autoCredited = false;
      let tokensOnProfile = false;
      let privateBalanceAfter: number | null = null;
      if (canAutoCredit && currentUserId != null) {
        try {
          const settled = await settleSeedsClaim({
            claimId,
            userId: currentUserId,
            targetRegen: regenAmount,
            description: `SEEDS claim auto-approved (${input.seedsAccount})`,
          });
          autoCredited = settled.moved !== 0;
          tokensOnProfile = true;
          privateBalanceAfter = settled.balanceAfter;
        } catch (err) {
          console.error("[seedsClaims.submit] auto-credit failed for user", currentUserId, err);
          // Don't fail the whole submit if the credit failed; admin can
          // retry. The claim row is still written.
        }
      }

      if (input.isDispute) {
        const link = toAbsoluteUrl("/admin?tab=seeds-claims");
        await notifyOwner({
          title: `SEEDS custom claim to review: ${input.seedsAccount}`,
          content: `**${input.seedsAccount}** claims $${claimedUsdAmount.toFixed(2)}. Our records show $${originalUsdTotal.toFixed(2)}. ${evidence.length} piece${evidence.length === 1 ? "" : "s"} of evidence attached.\n\nReview it in Admin, under SEEDS Claims: ${link}`,
        }).catch((err) => console.error("[seedsClaims.submit] owner notice failed", err));
      }

      return {
        claimId,
        regenAmount,
        isUpdate: existing != null,
        autoApproved: canAutoCredit,
        needsReview: input.isDispute || !canAutoCredit,
        autoCredited,
        /** The profile holds this claim's amount, whether or not this call moved any. */
        tokensOnProfile,
        privateBalanceAfter,
      };
    }),

  /**
   * ADMIN: List all claims with pagination and filtering
   */
  adminList: adminProcedure
    .input(
      z.object({
        status: z
          .enum(["pending", "approved", "denied", "flagged"])
          .optional(),
        isDispute: z.boolean().optional(),
        search: z.string().optional(), // Search by seedsAccount or email
        page: z.number().int().min(0).default(0), // 0-indexed. The admin UI is 1-indexed and must convert.
        limit: z.number().int().min(1).max(100).default(20),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database unavailable",
        });
      }

      // Build WHERE conditions
      const conditions = [];

      if (input.status) {
        conditions.push(eq(seedsClaims.status, input.status));
      }

      if (input.isDispute !== undefined) {
        conditions.push(eq(seedsClaims.isDispute, input.isDispute));
      }

      if (input.search) {
        conditions.push(
          or(
            like(seedsClaims.seedsAccount, `%${input.search}%`),
            like(seedsClaims.email, `%${input.search}%`)
          )
        );
      }

      const where = conditions.length > 0 ? and(...conditions) : undefined;

      // Get total count
      const countResult = await db
        .select({ count: count() })
        .from(seedsClaims)
        .where(where);
      const total = countResult[0]?.count || 0;

      // Paginate claims first, then attach filer names via a separate lookup.
      // users.email is not unique — a leftJoin would multiply rows and break
      // limit/offset. No seeds_claims migration.
      const offset = input.page * input.limit;
      const claimRows = await db
        .select()
        .from(seedsClaims)
        .where(where)
        .orderBy(desc(seedsClaims.createdAt))
        .limit(input.limit)
        .offset(offset);

      const emails = [...new Set(claimRows.map((c) => c.email).filter(Boolean))];
      const nameByEmail = new Map<string, string>();
      if (emails.length > 0) {
        const userRows = await db
          .select({ email: users.email, name: users.name })
          .from(users)
          .where(inArray(users.email, emails));
        for (const u of userRows) {
          const email = (u.email || "").trim().toLowerCase();
          const name = (u.name || "").trim();
          if (!email || !name) continue;
          // First non-empty name wins (stable enough for admin display).
          if (!nameByEmail.has(email)) nameByEmail.set(email, name);
        }
      }

      const credits = await getSeedsClaimCredits(claimRows.map((c) => c.id));
      const claims = claimRows.map((claim) => ({
        ...claim,
        filerName: nameByEmail.get((claim.email || "").trim().toLowerCase()) ?? null,
        /** $ReGen this claim has on a profile right now. */
        creditedRegen: (credits.get(claim.id) ?? []).reduce((sum, c) => sum + c.amount, 0),
      }));

      return {
        claims,
        total,
        page: input.page,
        limit: input.limit,
        pages: Math.ceil(total / input.limit),
      };
    }),

  /**
   * ADMIN: Decide a claim.
   *
   * approved: the claimant's profile is brought to the claim's amount.
   * denied:   the whole claim goes, the purchases on record included, and every
   *           token it credited is taken back.
   * flagged:  we need more proof. Nothing moves, and the claimant can send a
   *           new version.
   *
   * The claimant hears each decision by email and on their profile.
   */
  adminReview: adminProcedure
    .input(
      z.object({
        claimId: z.number().int(),
        status: z.enum(["approved", "denied", "flagged"]),
        /** For the team. The claimant never sees it. */
        adminNotes: z.string().max(4000).optional(),
        /** Goes into the claimant's email and notice. */
        claimantMessage: z.string().max(2000).optional(),
        /** updatedAt of the version on the reviewer's screen. */
        expectedUpdatedAt: z.coerce.date().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database unavailable",
        });
      }

      // Verify claim exists
      const [claim] = await db
        .select()
        .from(seedsClaims)
        .where(eq(seedsClaims.id, input.claimId))
        .limit(1);

      if (!claim) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Claim not found",
        });
      }

      const changed = () =>
        new TRPCError({
          code: "CONFLICT",
          message: "This claim changed since you opened it. Read the new version, then decide.",
        });
      if (input.expectedUpdatedAt && input.expectedUpdatedAt.getTime() !== claim.updatedAt.getTime()) {
        throw changed();
      }

      const now = new Date();
      const decidedAt = nextVersionAt(claim.updatedAt, now);
      const claimantMessage = input.claimantMessage?.trim() || null;
      const noteLine = [
        `Admin #${ctx.user.id}: ${claim.status} to ${input.status}.`,
        input.adminNotes?.trim(),
        claimantMessage ? `Told the claimant: ${claimantMessage}` : null,
      ].filter(Boolean).join(" ");

      // Only the version just read, so a claimant's edit in between wins the
      // race and the reviewer is asked to look again.
      const result = await db
        .update(seedsClaims)
        .set({
          status: input.status,
          adminNotes: appendClaimNote(claim.adminNotes, noteLine, now),
          reviewedAt: now,
          reviewedBy: ctx.user.id,
          updatedAt: decidedAt,
        })
        .where(
          and(
            eq(seedsClaims.id, claim.id),
            eq(seedsClaims.status, claim.status),
            eq(seedsClaims.updatedAt, claim.updatedAt),
          ),
        );
      if (!((result[0] as any)?.affectedRows > 0)) throw changed();

      let credited = 0;
      let reversed = 0;
      let lowestBalance: number | null = null;
      try {
        if (input.status === "approved" && claim.userId != null) {
          credited = (await settleSeedsClaim({
            claimId: claim.id,
            userId: claim.userId,
            targetRegen: claim.regenAmount,
            description: `SEEDS claim approved (${claim.seedsAccount})`,
          })).moved;
        } else if (input.status === "denied") {
          ({ reversed, lowestBalance } = await reverseSeedsClaim({
            claimId: claim.id,
            seedsAccount: claim.seedsAccount,
          }));
        }
      } catch (err) {
        // The decision and the tokens stand or fall together. Only this
        // decision is undone, never one somebody else made meanwhile.
        await db
          .update(seedsClaims)
          .set({
            status: claim.status,
            adminNotes: claim.adminNotes,
            reviewedAt: claim.reviewedAt,
            reviewedBy: claim.reviewedBy,
            updatedAt: nextVersionAt(decidedAt, now),
          })
          .where(
            and(
              eq(seedsClaims.id, claim.id),
              eq(seedsClaims.status, input.status),
              eq(seedsClaims.updatedAt, decidedAt),
            ),
          );
        if (err instanceof SeedsClaimCreditedToOther) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Another member already holds the tokens from this claim. Deny it first, which takes them back.",
          });
        }
        console.error("[seedsClaims.adminReview] ledger write failed for claim", claim.id, err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "The tokens could not be moved, so the claim was left as it was. Try again.",
        });
      }

      const emailStatus = await tellClaimant({
        claim,
        decision: input.status,
        credited: claim.userId != null,
        reversed,
        message: claimantMessage,
      });

      return {
        ok: true,
        credited,
        reversed,
        /** Below zero when a denied claim's tokens had already moved to Base. */
        balanceBelowZero: lowestBalance != null && lowestBalance < 0 ? lowestBalance : null,
        /** Approved, and no account to put the tokens on. */
        noAccount: input.status === "approved" && claim.userId == null,
        emailStatus,
      };
    }),

  /**
   * ADMIN: Open a denied SEEDS account to a new claim. For when the person who
   * filed was not its owner: the denial locks the account name, and the real
   * owner has to be able to file. Any new claim on it is read by a person.
   */
  adminRelease: adminProcedure
    .input(z.object({ claimId: z.number().int() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      }
      const [claim] = await db
        .select()
        .from(seedsClaims)
        .where(eq(seedsClaims.id, input.claimId))
        .limit(1);
      if (!claim) throw new TRPCError({ code: "NOT_FOUND", message: "Claim not found" });
      if (claim.status !== "denied") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Deny the claim first. That takes back any tokens it credited.",
        });
      }
      const now = new Date();
      const filer = `${claim.email || "no email"}${claim.userId != null ? `, user #${claim.userId}` : ""}`;
      await db
        .update(seedsClaims)
        .set({
          userId: null,
          email: "",
          adminNotes: appendClaimNote(
            claim.adminNotes,
            `Admin #${ctx.user.id} opened this account to a new claim. The denied claim came from ${filer}.`,
            now,
          ),
          updatedAt: nextVersionAt(claim.updatedAt, now),
        })
        .where(and(eq(seedsClaims.id, claim.id), eq(seedsClaims.status, "denied")));
      return { ok: true };
    }),

  /**
   * ADMIN: Get aggregated statistics
   */
  adminStats: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Database unavailable",
      });
    }

    const all = await db.select().from(seedsClaims);

    const stats = {
      totalClaims: all.length,
      pendingCount: all.filter((c) => c.status === "pending").length,
      approvedCount: all.filter((c) => c.status === "approved").length,
      deniedCount: all.filter((c) => c.status === "denied").length,
      flaggedCount: all.filter((c) => c.status === "flagged").length,
      disputeCount: all.filter((c) => c.isDispute).length,
      // Approved claims only. A custom claim nobody has read is one person's number.
      totalRegenCommitted: all.filter((c) => c.status === "approved").reduce((sum, c) => sum + c.regenAmount, 0),
      totalUsdClaimed: all.reduce((sum, c) => sum + c.claimedUsdAmount, 0),
    };

    return stats;
  }),

  /**
   * ADMIN: Export all approved claims for CSV
   */
  adminExport: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Database unavailable",
      });
    }

    const approvedClaims = await db
      .select()
      .from(seedsClaims)
      .where(eq(seedsClaims.status, "approved"));

    // What is already on a profile rides along, so nobody mints it twice.
    const credits = await getSeedsClaimCredits(approvedClaims.map((c) => c.id));
    return approvedClaims.map((claim) => ({
      ...claim,
      creditedRegen: (credits.get(claim.id) ?? []).reduce((sum, c) => sum + c.amount, 0),
    }));
  }),
});
