/**
 * An Upgrade's own title and story for the page the server sends, so a shared
 * link previews as that Upgrade. Upgrades live in the database, so the server
 * could not name one and every link previewed as "Upgrade" (2026-12-23).
 *
 * "missing" when the database says there is no such Upgrade, or it is retired,
 * so the server can answer 404. Null for any other page, and for a database
 * that doesn't answer: the page then carries the general words.
 */
import { eq } from "drizzle-orm";
import { upUpgrades } from "../../drizzle/schema";
import { getDb } from "../db";

export type UpUpgradeShare = { title: string; story: string };

export async function upUpgradeShare(appPath: string): Promise<UpUpgradeShare | "missing" | null> {
  const slug = /^\/upgrades\/([a-z0-9-]{1,120})$/.exec(appPath)?.[1];
  if (!slug) return null;
  try {
    const db = await getDb();
    if (!db) return null;
    const rows = await db
      .select({ title: upUpgrades.title, story: upUpgrades.story, status: upUpgrades.status })
      .from(upUpgrades)
      .where(eq(upUpgrades.slug, slug))
      .limit(1);
    const row = rows[0];
    return row && row.status !== "retired" ? { title: row.title, story: row.story } : "missing";
  } catch {
    return null;
  }
}
