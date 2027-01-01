/**
 * The llms.txt shape: a small model, its renderer, and the cleaner for text
 * that came from a database.
 *
 * The shape is the one the llms.txt text asks for: one H1, a one-line summary
 * in a blockquote, prose and lists above the first H2, then H2 sections that
 * hold only link lists. A generator builds an LlmsModel from owner modules and
 * live state, and this file turns it into text. Pure: no clock, no database,
 * no file read.
 */

export type LlmsLink = { label: string; url: string; note?: string };
export type LlmsSection = { title: string; links: readonly LlmsLink[] };
export type LlmsBlock =
  | { kind: "p"; text: string }
  | { kind: "list"; lead: string; items: readonly string[]; after?: string };
export type LlmsModel = {
  title: string;
  summary: string;
  body: readonly LlmsBlock[];
  sections: readonly LlmsSection[];
};

/** One H1, a one-line blockquote, the body, then one H2 per section that has links. Ends with one newline. */
export function renderLlmsModel(model: LlmsModel): string {
  const lines: string[] = [`# ${model.title}`, "", `> ${model.summary}`];
  for (const block of model.body) {
    lines.push("");
    if (block.kind === "p") {
      lines.push(block.text);
      continue;
    }
    lines.push(block.lead, "");
    for (const item of block.items) lines.push(`- ${item}`);
    if (block.after) lines.push("", block.after);
  }
  for (const section of model.sections) {
    if (section.links.length === 0) continue;
    lines.push("", `## ${section.title}`, "");
    for (const link of section.links) {
      lines.push(`- [${link.label}](${link.url})${link.note ? `: ${link.note}` : ""}`);
    }
  }
  return `${lines.join("\n")}\n`;
}

// Property escapes, so this source holds no control or bidi character.
const FORMAT_MARKS = /\p{Cf}/gu;
const BRACKETS_AND_BACKTICKS = /[[\]`]/g;
const LEADING_MARKS = /^[#>\-+*=\s]+/;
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
 * 4. Marks at the start go (#, >, -, +, *, =), so the text cannot become a
 *    heading, a quote or a list of its own.
 * 5. Trimmed, then cut at `max` characters (default 300).
 */
export function oneLine(text: unknown, max = 300): string {
  if (typeof text !== "string") return "";
  const flat = text
    .replace(FORMAT_MARKS, "")
    .replace(BRACKETS_AND_BACKTICKS, "")
    .replace(SPACE_RUNS, " ")
    .replace(LEADING_MARKS, "")
    .trim();
  const limit = Number.isFinite(max) && max > 0 ? Math.floor(max) : 300;
  const letters = Array.from(flat);
  return letters.length <= limit ? flat : letters.slice(0, limit).join("").trimEnd();
}
