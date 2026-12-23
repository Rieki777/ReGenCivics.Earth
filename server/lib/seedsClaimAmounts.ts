/**
 * Server-side derivation of SEEDS claim money figures.
 *
 * Client-supplied USD / $ReGen numbers are untrusted. A plain claim is
 * recomputed from our contribution records minus what the claimant says they
 * spent, so it can never exceed what we have on record.
 *
 * A custom claim (isDispute) is the claimant's own total, whether or not we
 * have records for the account. It is stored as they sent it, beside the total
 * our records show, and is never credited until a person approves it. Until
 * ADR-86 an account with records had its custom total silently cut back to
 * those records, so a claim for more could not be made at all.
 */
import { SEEDS_CLAIM_MAX_USD } from "../../shared/seedsClaims";

export type SeedsClaimAmountInput = {
  isDispute: boolean;
  contributionTotalUsd: number;
  spentUsdAmount: number;
  claimedUsdAmount: number;
  regenPerUsd: number;
};

export type SeedsClaimAmountResult =
  | {
      ok: true;
      originalUsdTotal: number;
      spentUsdAmount: number;
      claimedUsdAmount: number;
      regenAmount: number;
    }
  | { ok: false; message: string };

export function deriveSeedsClaimAmounts(
  input: SeedsClaimAmountInput,
): SeedsClaimAmountResult {
  const contributionTotalUsd = Math.max(Number(input.contributionTotalUsd) || 0, 0);
  const regenPerUsd = Number(input.regenPerUsd) || 0;
  const spentIn = Number(input.spentUsdAmount) || 0;
  const claimedIn = Number(input.claimedUsdAmount) || 0;

  if (input.isDispute) {
    // To the cent, so a float tail never becomes the figure somebody reviews.
    const claimedUsdAmount = Math.round(claimedIn * 100) / 100;
    if (claimedUsdAmount <= 0) {
      return { ok: false, message: "Enter the USD total you are claiming." };
    }
    if (claimedUsdAmount > SEEDS_CLAIM_MAX_USD) {
      return {
        ok: false,
        message: `That total is above $${SEEDS_CLAIM_MAX_USD.toLocaleString("en-US")}. Check it for an extra digit.`,
      };
    }
    return {
      ok: true,
      originalUsdTotal: contributionTotalUsd,
      spentUsdAmount: 0,
      claimedUsdAmount,
      regenAmount: claimedUsdAmount * regenPerUsd,
    };
  }

  if (contributionTotalUsd <= 0) {
    return {
      ok: false,
      message: "No SEEDS contributions are on record for that account.",
    };
  }

  const spentUsdAmount = Math.min(Math.max(spentIn, 0), contributionTotalUsd);
  const maxClaimable = contributionTotalUsd - spentUsdAmount;
  const claimedUsdAmount = Math.min(Math.max(claimedIn, 0), maxClaimable);
  return {
    ok: true,
    originalUsdTotal: contributionTotalUsd,
    spentUsdAmount,
    claimedUsdAmount,
    regenAmount: claimedUsdAmount * regenPerUsd,
  };
}
