/**
 * A United Planet contribution: what someone did, when, and for which Quest or
 * mission, confirmed by that Quest's Steward or a curator (ADR-94). It is a
 * record of who did what and when. It earns no Stars and holds no amount of
 * anything; that is a decision for United Planet and its lawyers, not for a
 * form field.
 */
export const UP_CONTRIBUTION_MAX = 600;
export const UP_CONTRIBUTION_NOTE_MAX = 300;
export const UP_CONTRIBUTION_NAME_MAX = 120;
/** Enough for anyone's real work, and an end to a runaway script. */
export const UP_CONTRIBUTIONS_WAITING_MAX = 50;
/** Catches a mistyped year. Past work counts. */
export const UP_CONTRIBUTION_FIRST_DAY = "2000-01-01";

export type UpContributionStatus = "waiting" | "confirmed" | "sent_back";

/** Today where the day begins first (UTC+14), so nobody's own today is refused. */
export function upLatestDay(now: Date = new Date()): string {
  return new Date(now.getTime() + 14 * 3_600_000).toISOString().slice(0, 10);
}

/** Today on this person's own clock, for the date field. */
export function upLocalDay(now: Date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** A real calendar day, written YYYY-MM-DD, that has already come somewhere on Earth. */
export function isContributionDay(day: string, now: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const at = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== day) return false;
  return day >= UP_CONTRIBUTION_FIRST_DAY && day <= upLatestDay(now);
}

/** "23 December 2026", from the stored day, the same in every time zone. */
export function upDayWords(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
