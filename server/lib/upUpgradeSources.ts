/** Where an Upgrade was said, holding back whatever a curator hasn't opened up. */

import { eq } from "drizzle-orm";
import { upPastGames, upUpgradeSources } from "../../drizzle/schema";
import type { UpDb } from "./upAccess";

export type UpUpgradeSourceView = {
  id: number;
  game: { title: string; place: string } | null;
  speaker: string | null;
  quote: string | null;
  /** Shown only beside a clip, so a private moment isn't given a time. */
  startSec: number | null;
  clipUrl: string | null;
};

type SourceRow = typeof upUpgradeSources.$inferSelect;

/** What a visitor may see of one source. */
export function publicSource(source: SourceRow, game: { title: string | null; place: string | null }): UpUpgradeSourceView {
  return {
    id: source.id,
    game: game.title ? { title: game.title, place: game.place ?? "" } : null,
    speaker: source.showSpeaker ? source.speaker : null,
    quote: source.showQuote ? source.quote : null,
    startSec: source.clipUrl ? source.startSec : null,
    clipUrl: source.clipUrl,
  };
}

export async function loadUpgradeSources(db: UpDb, upgradeId: number): Promise<UpUpgradeSourceView[]> {
  const rows = await db
    .select({ source: upUpgradeSources, title: upPastGames.title, place: upPastGames.place })
    .from(upUpgradeSources)
    .leftJoin(upPastGames, eq(upPastGames.id, upUpgradeSources.pastGameId))
    .where(eq(upUpgradeSources.upgradeId, upgradeId))
    .orderBy(upUpgradeSources.id)
    .limit(20);
  return rows.map((r) => publicSource(r.source, { title: r.title, place: r.place }));
}
