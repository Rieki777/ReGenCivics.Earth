/**
 * The cleaner for text that came from a database, before a machine-read file
 * prints it. Pure: no clock, no database, no file read.
 */

// Property escapes, so this source holds no control or bidi character.
const FORMAT_MARKS = /\p{Cf}/gu;
const BRACKETS_AND_BACKTICKS = /[[\]`]/g;
const SPACE_RUNS = /[\s\p{Z}\p{Cc}]+/gu;

/**
 * For any text an admin or curator can edit. Never throws: anything that is no
 * string gives "".
 *
 * 1. Format characters go: zero-width marks, bidi marks, the byte order mark.
 *    They go first, so taking one out cannot leave two spaces side by side.
 * 2. Square brackets and backticks go, so the text cannot open a link or a
 *    code span.
 * 3. Every run of whitespace, line and paragraph separators and control
 *    characters becomes one space, so the text stays on one line.
 * 4. Trimmed, then cut at `max` characters (default 300).
 */
export function oneLine(text: unknown, max = 300): string {
  if (typeof text !== "string") return "";
  const flat = text
    .replace(FORMAT_MARKS, "")
    .replace(BRACKETS_AND_BACKTICKS, "")
    .replace(SPACE_RUNS, " ")
    .trim();
  const limit = Number.isFinite(max) && max > 0 ? Math.floor(max) : 300;
  const letters = Array.from(flat);
  return letters.length <= limit ? flat : letters.slice(0, limit).join("").trimEnd();
}
