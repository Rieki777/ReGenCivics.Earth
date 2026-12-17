/**
 * seed-up-upgrades.ts (ADR-81)
 *
 * Loads the sample Upgrades from shared/upGame.ts into up_upgrades with status
 * "sample", so United Planet's site has something to show and signal before
 * the real Upgrades arrive. Idempotent: an Upgrade whose slug already exists is
 * left exactly as a curator last saved it.
 *
 *   npx tsx scripts/seed-up-upgrades.ts            # uses DATABASE_URL
 *   npx tsx scripts/seed-up-upgrades.ts --dry-run
 *
 * Run after drizzle/0303_up_game.sql.
 */

import mysql from "mysql2/promise";
import * as dotenv from "dotenv";
import { UP_QUEST_SLUGS, UP_SAMPLE_UPGRADES } from "../shared/upGame";

dotenv.config({ quiet: true });

const DRY_RUN = process.argv.includes("--dry-run");
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

for (const u of UP_SAMPLE_UPGRADES) {
  const unknown = u.questSlugs.filter((s) => !UP_QUEST_SLUGS.includes(s));
  if (unknown.length) throw new Error(`${u.slug}: unknown Quest ${unknown.join(", ")}`);
}

async function main() {
  const conn = await mysql.createConnection(url!);
  try {
    const [rows] = await conn.query("SELECT slug FROM up_upgrades");
    const existing = new Set((rows as { slug: string }[]).map((r) => r.slug));
    let added = 0;
    for (const u of UP_SAMPLE_UPGRADES) {
      if (existing.has(u.slug)) continue;
      if (DRY_RUN) {
        console.log(`[dry-run] would add ${u.slug}`);
        added++;
        continue;
      }
      await conn.execute(
        "INSERT IGNORE INTO up_upgrades (slug, title, story, questSlugs, status, sourceNote) VALUES (?, ?, ?, ?, 'sample', ?)",
        [u.slug, u.title, u.story, JSON.stringify(u.questSlugs), u.sourceNote],
      );
      added++;
    }
    console.log(`${DRY_RUN ? "Would add" : "Added"} ${added} sample Upgrades; ${existing.size} were already there.`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
