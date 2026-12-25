import { dateFormat } from "@shared/dateFormat";

/**
 * A post's date as a reader says it, in the language they chose: "2026-08-08"
 * reads "August 8, 2026" in English and "8 de agosto de 2026" in Spanish. The
 * posts carry two forms (shared data and the database give "2026-08-08", a
 * few older posts "Feb 2, 2026"); anything else is shown as written. No
 * lenient parsing: the browser's own reads "Season 2" as February 1, 2001.
 */
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const WRITTEN = /^([A-Za-z]{3,9})\.? (\d{1,2}), (\d{4})$/;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Year, month (1 to 12) and day, or null when the date is in neither form. */
function readDay(date: string): [number, number, number] | null {
  const s = date.trim();
  const iso = ISO_DAY.exec(s);
  if (iso) return [+iso[1], +iso[2], +iso[3]];
  const w = WRITTEN.exec(s);
  if (!w) return null;
  const m = MONTHS.indexOf(w[1].slice(0, 3).toLowerCase());
  return m < 0 ? null : [+w[3], m + 1, +w[2]];
}

export function formatPostDate(date: string, language = "en"): string {
  const day = readDay(date);
  if (!day) return date;
  // Read at noon UTC and written in UTC, so no time zone moves it to the day before.
  const when = new Date(Date.UTC(day[0], day[1] - 1, day[2], 12));
  const opts = { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" } as const;
  try {
    return dateFormat(language, opts).format(when);
  } catch {
    return dateFormat("en", opts).format(when);
  }
}

/** The machine-readable form for <time dateTime>, or undefined when the date can't be read. */
export function postDateTime(date: string): string | undefined {
  const day = readDay(date);
  if (!day) return undefined;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${day[0]}-${pad(day[1])}-${pad(day[2])}`;
}
