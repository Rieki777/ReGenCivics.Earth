/**
 * Availability for United Planet Upgrade teams (ADR-81). People pick parts of
 * the week in their own time zone; the server stores and compares UTC hours of
 * the week (Monday 00:00 UTC = 0). Gaians live in more than 100 nations, so
 * everything a person sees is local and everything stored is UTC.
 */

import { HOURS_PER_WEEK, isValidHourOfWeek } from "./upGame";

export const UP_WEEKDAYS: readonly string[] = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const UP_WEEKDAYS_SHORT: readonly string[] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export interface UpDayPart {
  key: string;
  label: string;
  startHour: number;
  hours: number;
}

/** Four parts of the day, local time. */
export const UP_DAY_PARTS: readonly UpDayPart[] = [
  { key: "morning", label: "Morning, 8 to 12", startHour: 8, hours: 4 },
  { key: "afternoon", label: "Afternoon, 12 to 4", startHour: 12, hours: 4 },
  { key: "evening", label: "Evening, 4 to 8", startHour: 16, hours: 4 },
  { key: "night", label: "Night, 8 to 12", startHour: 20, hours: 4 },
] as const;

export type UpBlock = { day: number; part: string };

const wrap = (h: number) => ((h % HOURS_PER_WEEK) + HOURS_PER_WEEK) % HOURS_PER_WEEK;

/**
 * UTC hours of the week covered by one local block. offsetMinutes is
 * Date.prototype.getTimezoneOffset(): UTC minus local, in minutes.
 * Whole hours only; a half-hour zone rounds down.
 */
export function blockUtcHours(block: UpBlock, offsetMinutes: number): number[] {
  const part = UP_DAY_PARTS.find((p) => p.key === block.part);
  if (!part || block.day < 0 || block.day > 6) return [];
  const out: number[] = [];
  for (let i = 0; i < part.hours; i++) {
    const localHour = block.day * 24 + part.startHour + i;
    out.push(wrap(Math.floor(localHour + offsetMinutes / 60)));
  }
  return out;
}

/** Every UTC hour the chosen local blocks cover, sorted, no repeats. */
export function blocksToUtcHours(blocks: UpBlock[], offsetMinutes: number): number[] {
  const out = new Set<number>();
  for (const b of blocks) for (const h of blockUtcHours(b, offsetMinutes)) out.add(h);
  return [...out].sort((a, b) => a - b);
}

/** The local blocks whose hours are all in the stored UTC set. */
export function utcHoursToBlocks(hours: readonly number[], offsetMinutes: number): UpBlock[] {
  const set = new Set(hours.filter(isValidHourOfWeek));
  const out: UpBlock[] = [];
  for (let day = 0; day < 7; day++) {
    for (const part of UP_DAY_PARTS) {
      const block = { day, part: part.key };
      const covered = blockUtcHours(block, offsetMinutes);
      if (covered.length > 0 && covered.every((h) => set.has(h))) out.push(block);
    }
  }
  return out;
}

/** Clean a list from the client: valid hours only, sorted, no repeats, capped at a week. */
export function cleanUtcHours(input: readonly unknown[]): number[] {
  return [...new Set(input.filter(isValidHourOfWeek))].sort((a, b) => a - b).slice(0, HOURS_PER_WEEK);
}
