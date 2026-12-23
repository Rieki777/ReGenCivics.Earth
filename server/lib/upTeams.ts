/**
 * United Planet Upgrade teams: the pure, deterministic core (zero LLM), ADR-81.
 *
 * Everything here is a plain function over plain data, so the rules are
 * unit-tested without a database (server/upTeams.test.ts). The router loads
 * waiting signals, calls planUpgradeTeams and pickMeetingHour, and writes the
 * results in one go, so every member of every team sees their team at the same
 * moment.
 *
 * Rules:
 * - A team forms only when at least UP_TEAM_SIZE.min people are waiting on one
 *   Upgrade. Fewer keep waiting.
 * - Waiting people split into teams of about UP_TEAM_SIZE.target, never above
 *   UP_TEAM_SIZE.max, never below UP_TEAM_SIZE.min.
 * - People are dealt into teams so characters (the five archetypes) and
 *   elements (the four Leagues) mix: each next person goes to the team with the
 *   fewest of their character, then the fewest of their element, then the
 *   smallest team. Earliest signal first, so ties are stable.
 * - The first meeting is the UTC hour of the week most members can make, at
 *   least UP_TEAM_MEETING_LEAD_HOURS ahead.
 */

import { HOURS_PER_WEEK, UP_TEAM_MEETING_LEAD_HOURS, UP_TEAM_SIZE, isValidHourOfWeek } from "@shared/upGame";

export type TeamCandidate = {
  userId: number;
  archetypeKey: string | null;
  league: string | null;
  /** UTC hours of the week the person can meet. */
  availability: number[];
  signalledAt: Date;
};

export type TeamSize = { min: number; target: number; max: number };

export type TeamPlan<T extends TeamCandidate = TeamCandidate> = {
  teams: T[][];
  waiting: T[];
};

/** How many teams n people make, keeping every team inside [min, max]. */
export function teamCount(n: number, size: TeamSize = UP_TEAM_SIZE): number {
  if (n < size.min) return 0;
  let k = Math.max(1, Math.ceil(n / size.max), Math.round(n / size.target));
  // Never so many teams that one falls below the minimum.
  while (k > 1 && n / k < size.min) k--;
  return k;
}

export function planUpgradeTeams<T extends TeamCandidate>(
  candidates: T[],
  size: TeamSize = UP_TEAM_SIZE,
): TeamPlan<T> {
  // One place per person, earliest signal first; userId breaks ties.
  const seen = new Set<number>();
  const pool = [...candidates]
    .sort((a, b) => a.signalledAt.getTime() - b.signalledAt.getTime() || a.userId - b.userId)
    .filter((c) => {
      if (seen.has(c.userId)) return false;
      seen.add(c.userId);
      return true;
    });

  const k = teamCount(pool.length, size);
  if (k === 0) return { teams: [], waiting: pool };

  // Team capacities: the first (n mod k) teams take one extra.
  const base = Math.floor(pool.length / k);
  const extra = pool.length % k;
  const capacity = Array.from({ length: k }, (_, i) => base + (i < extra ? 1 : 0));
  const teams: T[][] = Array.from({ length: k }, () => []);

  const countOf = (team: T[], pick: (c: T) => string | null, value: string | null) =>
    value === null ? 0 : team.filter((m) => pick(m) === value).length;

  for (const person of pool) {
    let best = -1;
    for (let i = 0; i < k; i++) {
      if (teams[i].length >= capacity[i]) continue;
      if (best === -1) {
        best = i;
        continue;
      }
      const a = teams[i];
      const b = teams[best];
      const archetypeA = countOf(a, (m) => m.archetypeKey, person.archetypeKey);
      const archetypeB = countOf(b, (m) => m.archetypeKey, person.archetypeKey);
      if (archetypeA !== archetypeB) {
        if (archetypeA < archetypeB) best = i;
        continue;
      }
      const leagueA = countOf(a, (m) => m.league, person.league);
      const leagueB = countOf(b, (m) => m.league, person.league);
      if (leagueA !== leagueB) {
        if (leagueA < leagueB) best = i;
        continue;
      }
      if (a.length < b.length) best = i;
    }
    teams[best].push(person);
  }

  return { teams, waiting: [] };
}

/**
 * The UTC hour of the week most members can make. Ties go to the earliest hour
 * of the week. Null when nobody has said when they are free.
 */
export function pickMeetingHour(members: Pick<TeamCandidate, "availability">[]): { hourOfWeek: number; available: number } | null {
  const counts = new Array<number>(HOURS_PER_WEEK).fill(0);
  for (const m of members) {
    for (const h of new Set(m.availability)) {
      if (isValidHourOfWeek(h)) counts[h] += 1;
    }
  }
  let bestHour = -1;
  for (let h = 0; h < HOURS_PER_WEEK; h++) {
    if (counts[h] > 0 && (bestHour === -1 || counts[h] > counts[bestHour])) bestHour = h;
  }
  return bestHour === -1 ? null : { hourOfWeek: bestHour, available: counts[bestHour] };
}

/** Hour of the week (Monday 00:00 UTC = 0) for an instant. */
export function hourOfWeekUtc(d: Date): number {
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  return day * 24 + d.getUTCHours();
}

/**
 * The next instant, at least leadHours after `from`, that falls on the start of
 * the given UTC hour of the week.
 */
export function nextOccurrence(hourOfWeek: number, from: Date, leadHours: number = UP_TEAM_MEETING_LEAD_HOURS): Date {
  if (!isValidHourOfWeek(hourOfWeek)) throw new Error(`Not an hour of the week: ${hourOfWeek}`);
  const earliest = new Date(from.getTime() + leadHours * 3_600_000);
  // Round up to the next whole hour.
  const start = new Date(earliest);
  if (start.getUTCMinutes() !== 0 || start.getUTCSeconds() !== 0 || start.getUTCMilliseconds() !== 0) {
    start.setUTCMinutes(0, 0, 0);
    start.setUTCHours(start.getUTCHours() + 1);
  }
  const delta = (hourOfWeek - hourOfWeekUtc(start) + HOURS_PER_WEEK) % HOURS_PER_WEEK;
  return new Date(start.getTime() + delta * 3_600_000);
}
