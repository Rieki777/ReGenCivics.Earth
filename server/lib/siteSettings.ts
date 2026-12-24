/**
 * Several site settings in one question.
 *
 * getSiteSetting (server/db.ts) asks for one. A page that needs six would ask
 * six times, and far from the database each of those costs a full trip there.
 */
import { inArray } from "drizzle-orm";
import { siteSettings } from "../../drizzle/schema";
import { getDb } from "../db";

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
