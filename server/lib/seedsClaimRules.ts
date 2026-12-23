/**
 * Who may file or change a SEEDS claim, and when one needs a person to look at
 * it. Pure, so every rule is tested without a database.
 *
 * The key on a claim is a SEEDS account name, which is public on Telos. So a
 * claim belongs to the account that filed it (seeds_claims.userId, ADR-86), and
 * nobody else can replace the wallet or the amount on it.
 */

import { SEEDS_CLAIMS_LAST_DAY, seedsClaimsClosed } from "@shared/seedsClaims";

export type ClaimStatus = "pending" | "approved" | "denied" | "flagged";

export type ExistingClaim = {
  status: ClaimStatus;
  isDispute: boolean;
  userId: number | null;
  email: string;
};

export type ClaimViewer = { id: number; email: string | null } | null;

export type ClaimAccess =
  | { ok: true }
  | { ok: false; reason: "closed" | "sign_in" | "other_owner"; message: string };

const sameEmail = (a: string | null | undefined, b: string | null | undefined) => {
  const left = (a ?? "").trim().toLowerCase();
  return left !== "" && left === (b ?? "").trim().toLowerCase();
};

/**
 * An admin released this SEEDS account after denying a claim on it, because the
 * person who filed turned out not to be its owner. adminRelease clears the
 * account and the email, and nothing else ever leaves the email empty.
 */
export function isReleased(claim: Pick<ExistingClaim, "status" | "userId" | "email">): boolean {
  return claim.status === "denied" && claim.userId == null && claim.email.trim() === "";
}

export function claimAccess(
  existing: ExistingClaim | null,
  viewer: ClaimViewer,
  now: Date = new Date(),
): ClaimAccess {
  const denied = existing?.status === "denied" && !isReleased(existing);
  // After the last day only an open question of ours can still be answered: a
  // claim we sent back for more proof takes that proof.
  if (!denied && existing?.status !== "flagged" && seedsClaimsClosed(now)) {
    return {
      ok: false,
      reason: "closed",
      message: `SEEDS claims closed on ${SEEDS_CLAIMS_LAST_DAY}. If you have a question about yours, write to us from the Connect page.`,
    };
  }

  if (!existing || isReleased(existing)) return { ok: true };

  if (denied) {
    return {
      ok: false,
      reason: "closed",
      message:
        "The claim for this SEEDS account was reviewed and denied, so it is closed. If that is a mistake, write to us from the Connect page.",
    };
  }

  const mine =
    viewer != null &&
    (existing.userId != null ? existing.userId === viewer.id : sameEmail(existing.email, viewer.email));
  if (mine) return { ok: true };

  if (!viewer) {
    return {
      ok: false,
      reason: "sign_in",
      message:
        "This SEEDS account already has a claim. Sign in with the account you filed it from to change it.",
    };
  }
  return {
    ok: false,
    reason: "other_owner",
    message:
      "Someone else has already filed for this SEEDS account. If it is yours, write to us from the Connect page and we will sort it out with you.",
  };
}

/**
 * Only a plain claim for exactly what our records show goes through without a
 * person. Once a claim has been custom, flagged or denied, every later version
 * of it is read by somebody, so nobody can swap false evidence for a quick yes.
 */
export function canAutoApprove(input: {
  isDispute: boolean;
  claimedUsdAmount: number;
  maxClaimableUsd: number;
  signedIn: boolean;
  existing: ExistingClaim | null;
}): boolean {
  if (input.isDispute || !input.signedIn) return false;
  if (!(input.maxClaimableUsd > 0) || input.claimedUsdAmount !== input.maxClaimableUsd) return false;
  const prior = input.existing;
  if (!prior) return true;
  return !prior.isDispute && (prior.status === "pending" || prior.status === "approved");
}

/**
 * The time to stamp on a claim's next version. Every write to a claim checks it
 * is over the version it read, by status and updatedAt, and the column keeps
 * whole seconds. Two versions in one second would look the same, so each one is
 * at least a second later than the one before.
 */
export function nextVersionAt(previous: Date | null, now: Date): Date {
  const second = Math.floor(now.getTime() / 1000) * 1000;
  return new Date(previous && previous.getTime() >= second ? previous.getTime() + 1000 : second);
}

const MAX_NOTES = 12_000;

/** Add a dated line to a claim's notes. The newest lines are the ones kept. */
export function appendClaimNote(existing: string | null, line: string, at: Date): string {
  const stamped = `[${at.toISOString().slice(0, 16).replace("T", " ")} UTC] ${line}`;
  const all = existing?.trim() ? `${existing.trim()}\n${stamped}` : stamped;
  return all.length > MAX_NOTES ? all.slice(all.length - MAX_NOTES) : all;
}
