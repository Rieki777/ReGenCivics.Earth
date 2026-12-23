/**
 * What a SEEDS claim has put in the private $ReGen ledger, and the two ways it
 * changes: settling a claim to its approved amount, and taking a denied claim's
 * credit back.
 *
 * Both work from the ledger's own total for the claim, so running either twice
 * changes nothing the second time. The idempotency key carries how many rows
 * the claim already had, so two requests racing each other write one row: the
 * second one breaks the unique index and rolls back.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { seedsClaims, userTokenLedger } from "../../drizzle/schema";
import { getDb } from "../db";
import { creditPrivateTokens } from "../db/tokens";

const CLAIM_SOURCES = ["seeds_claim", "seeds_claim_denied"];

export type SeedsClaimCredit = { userId: number; amount: number; rows: number };

/** Net $ReGen on the ledger for these claims, by claim and by who holds it. */
export async function getSeedsClaimCredits(claimIds: number[]): Promise<Map<number, SeedsClaimCredit[]>> {
  const byClaim = new Map<number, SeedsClaimCredit[]>();
  const db = await getDb();
  if (!db || claimIds.length === 0) return byClaim;
  const rows = await db
    .select({
      claimId: userTokenLedger.sourceId,
      userId: userTokenLedger.userId,
      amount: sql<string>`COALESCE(SUM(${userTokenLedger.amount}), 0)`,
      rows: sql<string>`COUNT(*)`,
    })
    .from(userTokenLedger)
    .where(
      and(
        eq(userTokenLedger.tokenType, "regen"),
        inArray(userTokenLedger.source, CLAIM_SOURCES),
        inArray(userTokenLedger.sourceId, claimIds),
      ),
    )
    .groupBy(userTokenLedger.sourceId, userTokenLedger.userId);
  for (const row of rows) {
    if (row.claimId == null) continue;
    const list = byClaim.get(row.claimId) ?? [];
    list.push({ userId: row.userId, amount: Number(row.amount), rows: Number(row.rows) });
    byClaim.set(row.claimId, list);
  }
  return byClaim;
}

const creditsFor = async (claimId: number) => (await getSeedsClaimCredits([claimId])).get(claimId) ?? [];

/** Thrown when another member already holds this claim's credit. */
export class SeedsClaimCreditedToOther extends Error {}

/**
 * Bring this member's credit for the claim to `targetRegen`. Returns what moved.
 * Mark the claim approved first: a denial marks its claim, then reads the
 * credits, so one that lands while this runs either finds this credit or is
 * found here, and the credit goes back.
 */
export async function settleSeedsClaim(input: {
  claimId: number;
  userId: number;
  targetRegen: number;
  description: string;
}): Promise<{ moved: number; balanceAfter: number | null }> {
  const credits = await creditsFor(input.claimId);
  if (credits.some((c) => c.userId !== input.userId && c.amount > 0)) {
    throw new SeedsClaimCreditedToOther();
  }
  const mine = credits.find((c) => c.userId === input.userId);
  const delta = Math.round(input.targetRegen) - (mine?.amount ?? 0);
  if (delta === 0) return { moved: 0, balanceAfter: null };
  const balanceAfter = await creditPrivateTokens({
    userId: input.userId,
    tokenType: "regen",
    amount: delta,
    source: "seeds_claim",
    sourceId: input.claimId,
    description: input.description,
    idempotencyKey: `seeds_claim:${input.claimId}:${input.userId}:${mine?.rows ?? 0}`,
  });
  const db = await getDb();
  const [claim] = db
    ? await db
        .select({ status: seedsClaims.status, seedsAccount: seedsClaims.seedsAccount })
        .from(seedsClaims)
        .where(eq(seedsClaims.id, input.claimId))
        .limit(1)
    : [];
  if (claim?.status === "denied") {
    const { lowestBalance } = await reverseSeedsClaim({ claimId: input.claimId, seedsAccount: claim.seedsAccount });
    return { moved: 0, balanceAfter: lowestBalance };
  }
  return { moved: delta, balanceAfter };
}

/**
 * A denied claim is denied whole, the purchases we had on record included, so
 * everything it credited goes back. The balance can fall below zero when the
 * tokens already moved to Base: total (private plus public) then reads what the
 * member is really entitled to, and there is nothing private left to send.
 */
export async function reverseSeedsClaim(input: {
  claimId: number;
  seedsAccount: string;
}): Promise<{ reversed: number; lowestBalance: number | null }> {
  let reversed = 0;
  let lowestBalance: number | null = null;
  for (const credit of await creditsFor(input.claimId)) {
    if (credit.amount <= 0) continue;
    const balanceAfter = await creditPrivateTokens({
      userId: credit.userId,
      tokenType: "regen",
      amount: -credit.amount,
      source: "seeds_claim_denied",
      sourceId: input.claimId,
      description: `SEEDS claim denied, credit taken back (${input.seedsAccount})`,
      idempotencyKey: `seeds_claim:${input.claimId}:${credit.userId}:${credit.rows}`,
    });
    reversed += credit.amount;
    if (balanceAfter != null) {
      lowestBalance = lowestBalance == null ? balanceAfter : Math.min(lowestBalance, balanceAfter);
    }
  }
  return { reversed, lowestBalance };
}
