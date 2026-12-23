/**
 * On the site these are characters and Mission Players, never "seats" (Rye,
 * 2026-12-22). The code keeps the older name.
 *
 * Mission seats (ADR-81, the Orbit home page). An Upgrade shows five seats,
 * one per character in shared/archetypes.ts. A seat is taken when at least one
 * person with that character has signalled the Upgrade and is not yet in a
 * team. The seat shows the element most of those people play.
 *
 * Seats are aggregates: a character, an element and a count. They never carry
 * who signalled. Teams still form when a curator says so (server/lib/upTeams.ts,
 * 3 to 7 people); the five seats are the mix a team aims for, not a limit.
 */

import { ARCHETYPES } from "./archetypes";
import { UP_LEAGUE_KEYS, type UpLeagueKey } from "./upGame";

/** The five characters in seat order. */
export const UP_SEAT_KEYS: readonly string[] = ARCHETYPES.map((a) => a.key);

export type UpSeat = {
  /** An archetype key from shared/archetypes.ts. */
  key: string;
  /** The element most of this seat's people play, or null when none chose one. */
  league: UpLeagueKey | null;
  /** How many people waiting in this seat. */
  count: number;
};

export type UpSeatRow = {
  upgradeId: number;
  archetypeKey: string | null;
  league: UpLeagueKey | null;
  n: number;
};

/** "The Builder" becomes "Builder". */
export function upSeatName(key: string): string {
  const name = ARCHETYPES.find((a) => a.key === key)?.name ?? key;
  return name.replace(/^The\s+/, "");
}

/**
 * Group per-(Upgrade, character, element) counts into each Upgrade's seats, in
 * seat order. Rows without a known character are left out. A tie between
 * elements goes to the one earlier in water, fire, air, earth.
 */
export function summariseSeats(rows: UpSeatRow[]): Map<number, UpSeat[]> {
  const byUpgrade = new Map<number, Map<string, Map<UpLeagueKey | null, number>>>();
  for (const row of rows) {
    if (!row.archetypeKey || !UP_SEAT_KEYS.includes(row.archetypeKey)) continue;
    const n = Number(row.n) || 0;
    if (n <= 0) continue;
    let seats = byUpgrade.get(row.upgradeId);
    if (!seats) byUpgrade.set(row.upgradeId, (seats = new Map()));
    let leagues = seats.get(row.archetypeKey);
    if (!leagues) seats.set(row.archetypeKey, (leagues = new Map()));
    const league = row.league && (UP_LEAGUE_KEYS as readonly string[]).includes(row.league) ? row.league : null;
    leagues.set(league, (leagues.get(league) ?? 0) + n);
  }
  const out = new Map<number, UpSeat[]>();
  byUpgrade.forEach((seats, upgradeId) => {
    const list: UpSeat[] = [];
    for (const key of UP_SEAT_KEYS) {
      const leagues = seats.get(key);
      if (!leagues) continue;
      let count = 0;
      let best: UpLeagueKey | null = null;
      let bestN = 0;
      leagues.forEach((v) => (count += v));
      for (const league of UP_LEAGUE_KEYS) {
        const v = leagues.get(league) ?? 0;
        if (v > bestN) {
          best = league;
          bestN = v;
        }
      }
      list.push({ key, league: best, count });
    }
    out.set(upgradeId, list);
  });
  return out;
}

/** The characters with no one waiting yet, in seat order. */
export function upOpenSeats(seats: readonly UpSeat[]): string[] {
  const taken = new Set(seats.map((s) => s.key));
  return UP_SEAT_KEYS.filter((k) => !taken.has(k));
}

/** One line saying which characters a mission still needs. */
export function upSeatNeedLine(seats: readonly UpSeat[]): string {
  const open = upOpenSeats(seats);
  if (open.length === UP_SEAT_KEYS.length) return "All five characters are still needed.";
  if (open.length === 0) return "All five characters are here. A curator forms the team next.";
  if (open.length === 1) return `One ${upSeatName(open[0])} completes the mix.`;
  return `Still needed: ${open.map(upSeatName).join(", ")}.`;
}

/** The short count on a mission card. */
export function upSeatCountLabel(seats: readonly UpSeat[]): string {
  const open = upOpenSeats(seats).length;
  return open === 0 ? "All five characters here" : open === 1 ? "1 character needed" : `${open} characters needed`;
}

/**
 * The missions to show first: the most seats taken, then the most people
 * waiting, then curated before proposed before sample, then the order they
 * were added. Retired Upgrades never show.
 */
export function upFeaturedMissions<
  T extends { id: number; status: string; waiting: number; seats: readonly UpSeat[] },
>(upgrades: readonly T[], count: number): T[] {
  const rank: Record<string, number> = { curated: 0, proposed: 1, sample: 2 };
  return upgrades
    .filter((u) => u.status !== "retired")
    .slice()
    .sort(
      (a, b) =>
        b.seats.length - a.seats.length ||
        b.waiting - a.waiting ||
        (rank[a.status] ?? 3) - (rank[b.status] ?? 3) ||
        a.id - b.id,
    )
    .slice(0, count);
}
