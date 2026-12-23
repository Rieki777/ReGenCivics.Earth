/**
 * Several site settings in one question.
 *
 * getSiteSetting (server/db.ts) asks for one. A page that needs six would ask
 * six times, and far from the database each of those costs a full trip there.
 */
import { eq, inArray } from "drizzle-orm";
import { siteSettings } from "../../drizzle/schema";
import { getDb } from "../db";

export type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** The values that are set, by key. A key nobody has set is not in the map. */
export async function getSiteSettings(keys: readonly string[]): Promise<Map<string, string>> {
  const database = await getDb();
  if (!database) return new Map();
  const rows = await database
    .select({ key: siteSettings.key, value: siteSettings.value })
    .from(siteSettings)
    .where(inArray(siteSettings.key, [...keys]));
  return new Map(rows.map((r) => [r.key, r.value]));
}

/** One setting inside a change, held against everybody else until the change is done. */
export async function lockSetting(tx: Tx, key: string): Promise<string | null> {
  const [row] = await tx.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, key)).limit(1).for("update");
  return row?.value ?? null;
}

/** Save a setting as part of a larger change: with it, or not at all. */
export async function saveSetting(on: Db | Tx, key: string, value: string): Promise<void> {
  await on.insert(siteSettings).values({ key, value }).onDuplicateKeyUpdate({ set: { value, updatedAt: new Date() } });
}
