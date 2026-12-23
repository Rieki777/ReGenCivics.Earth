/** Slugs for United Planet's Upgrades: from the title, kept unique. */

import { eq } from "drizzle-orm";
import { upUpgrades } from "../../drizzle/schema";
import { newCode, type UpDb } from "./upAccess";

type Tx = Parameters<Parameters<UpDb["transaction"]>[0]>[0];

export function slugifyUpgrade(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 100) || "upgrade"
  );
}

export async function uniqueUpgradeSlug(db: UpDb | Tx, title: string): Promise<string> {
  const base = slugifyUpgrade(title);
  for (let n = 1; n < 50; n++) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    const taken = await db.select({ id: upUpgrades.id }).from(upUpgrades).where(eq(upUpgrades.slug, candidate)).limit(1);
    if (taken.length === 0) return candidate;
  }
  return `${base}-${newCode(4).toLowerCase()}`;
}
