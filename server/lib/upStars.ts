/**
 * Stars: United Planet's recognition currency (ADR-81).
 *
 * Kept in up_star_ledger and nowhere else. This module never touches
 * user_token_ledger, player_profiles balances or the Hypha bridge, so the four
 * ReGen tokens and STEERING.md section 5 are untouched. In 2027 Stars are
 * recognition only: not transferable, no exchange, no claim, no return.
 *
 * Every credit carries a refKey, unique in the table, so a repeated act (a
 * signal withdrawn and given again, a retried request) credits once, ever.
 */

import { sql } from "drizzle-orm";
import { upStarLedger } from "../../drizzle/schema";
import type { UpStarSource } from "@shared/upGame";

/** The idempotency key for one act. */
export function starRefKey(source: UpStarSource, ...parts: (string | number)[]): string {
  return [source, ...parts].join(":").slice(0, 191);
}

type Db = { insert: (table: typeof upStarLedger) => any };

/**
 * Credit Stars once per refKey. Returns true when this call wrote the row,
 * false when the act was already credited.
 */
export async function creditStars(
  db: Db,
  credit: { userId: number; amount: number; source: UpStarSource; refKey: string; note?: string },
): Promise<boolean> {
  if (!Number.isInteger(credit.amount) || credit.amount <= 0) return false;
  const result = await db
    .insert(upStarLedger)
    .values({
      userId: credit.userId,
      amount: credit.amount,
      source: credit.source,
      refKey: credit.refKey,
      note: credit.note?.slice(0, 200) ?? null,
    })
    .onDuplicateKeyUpdate({ set: { refKey: sql`refKey` } });
  const header = Array.isArray(result) ? result[0] : result;
  return Number(header?.affectedRows ?? 0) === 1;
}
