/**
 * Who has each task from a call: whoever is doing it, or else whoever holds
 * the role it belongs to. The board and the morning list both ask here. Each
 * with a rule of its own, the list said "3" over a board of none (2026-12-23).
 */
import { and, eq, inArray } from "drizzle-orm";
import { bountyRoles, roleHolders } from "../../drizzle/schema";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export type CallTaskOwner = { userId: number; source: "doer" | "role_holder" };

export async function callTaskOwners(db: Db, tasks: Array<{ id: number; roleSlug: string | null }>): Promise<Map<number, CallTaskOwner>> {
  const owners = new Map<number, CallTaskOwner>();
  if (!tasks.length) return owners;
  const slugs = [...new Set(tasks.map((t) => t.roleSlug).filter((s): s is string => Boolean(s)))];
  const [doers, holders] = await Promise.all([
    db.select().from(bountyRoles).where(and(inArray(bountyRoles.bountyId, tasks.map((t) => t.id)), eq(bountyRoles.role, "doer"))),
    slugs.length ? db.select().from(roleHolders).where(inArray(roleHolders.roleSlug, slugs)) : [],
  ]);
  const holding = new Map(holders.map((h) => [h.roleSlug, h.userId]));
  for (const task of tasks) {
    const userId = task.roleSlug ? holding.get(task.roleSlug) : null;
    if (userId != null) owners.set(task.id, { userId, source: "role_holder" });
  }
  for (const doer of doers) {
    if (doer.userId != null) owners.set(doer.bountyId, { userId: doer.userId, source: "doer" });
  }
  return owners;
}
