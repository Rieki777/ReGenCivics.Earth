/**
 * Joining a Quest: open to anyone with a passport, with no approval, and they
 * can leave again (Lucian, 2026-12-22). The site shows how many have joined a
 * Quest and never who. No Stars: Lucian hasn't decided that.
 */

import { and, eq, sql } from "drizzle-orm";
import { upQuestJoins } from "../../drizzle/schema";
import type { UpDb } from "./upAccess";

type Tx = UpDb | Parameters<Parameters<UpDb["transaction"]>[0]>[0];

/** True when this call joined them, false when they had joined already. */
export async function joinQuest(db: Tx, userId: number, questSlug: string): Promise<boolean> {
  const result: any = await db.insert(upQuestJoins).ignore().values({ questSlug, userId });
  return Number((Array.isArray(result) ? result[0] : result)?.affectedRows ?? 0) === 1;
}

export async function leaveQuest(db: Tx, userId: number, questSlug: string): Promise<void> {
  await db.delete(upQuestJoins).where(and(eq(upQuestJoins.questSlug, questSlug), eq(upQuestJoins.userId, userId)));
}

/** How many have joined one Quest. */
export async function questJoinCount(db: Tx, questSlug: string): Promise<number> {
  const [row] = await db.select({ n: sql<number>`count(*)` }).from(upQuestJoins).where(eq(upQuestJoins.questSlug, questSlug));
  return Number(row?.n ?? 0);
}

/** How many have joined each Quest, by slug. A Quest nobody has joined is left out. */
export async function questJoinCounts(db: Tx): Promise<Record<string, number>> {
  const rows = await db.select({ questSlug: upQuestJoins.questSlug, n: sql<number>`count(*)` }).from(upQuestJoins).groupBy(upQuestJoins.questSlug);
  return Object.fromEntries(rows.map((r) => [r.questSlug, Number(r.n)]));
}

/** The Quests this person has joined, latest first. */
export async function myQuests(db: Tx, userId: number): Promise<{ slug: string; joinedAt: Date }[]> {
  return db
    .select({ slug: upQuestJoins.questSlug, joinedAt: upQuestJoins.createdAt })
    .from(upQuestJoins)
    .where(eq(upQuestJoins.userId, userId))
    .orderBy(sql`${upQuestJoins.createdAt} desc, ${upQuestJoins.id} desc`);
}
