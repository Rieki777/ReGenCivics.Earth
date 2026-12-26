/**
 * How the tests read an llms.txt a generator wrote: its link lines, its
 * sections, the prose above the first H2, and where a text leaves the shape.
 *
 * The shape is the one the llms.txt text asks for: one H1, a one-line summary
 * in a blockquote, prose and lists, then H2 sections that hold only links. A
 * reader for tests, so it is strict where a program that reads the file in the
 * wild would be lenient.
 */

export type Link = { label: string; url: string; note: string | null; line: string };

/** A link line as a generator writes it: a label, an https address, and a note after a colon when there is one. */
export const LINK_LINE = /^- \[([^\]]+)\]\((https:\/\/[^\s()]+)\)(?:: (.+))?$/;

const sectionsCache = new Map<string, Map<string, Link[]>>();

/** The links of each H2 section, by its title, in the file's order. */
export function sectionsOf(text: string): Map<string, Link[]> {
  const held = sectionsCache.get(text);
  if (held) return held;
  const sections = new Map<string, Link[]>();
  sectionsCache.set(text, sections);
  let links: Link[] | null = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("## ")) {
      links = [];
      sections.set(line.slice(3), links);
      continue;
    }
    const match = links ? LINK_LINE.exec(line) : null;
    if (links && match) links.push({ label: match[1], url: match[2], note: match[3] ?? null, line });
  }
  return sections;
}

export const linksOf = (text: string): Link[] => Array.from(sectionsOf(text).values()).flat();
export const linkTo = (text: string, url: string): Link | undefined => linksOf(text).find((link) => link.url === url);

/** Everything above the first H2, without the blank line before it. */
export function headOf(text: string): string {
  const at = text.indexOf("\n\n## ");
  return at < 0 ? text : text.slice(0, at);
}

/** The paragraphs above the first H2: no title, no summary, no list item. */
export function proseOf(text: string): string[] {
  return headOf(text)
    .split("\n")
    .filter((line) => line && !line.startsWith("# ") && !line.startsWith("> ") && !line.startsWith("- "));
}

/**
 * Where a text leaves the llms.txt shape: one H1, a one-line summary, prose
 * and lists, then H2 sections that hold only links. Empty when it keeps it.
 */
export function shapeProblems(text: string): string[] {
  const problems: string[] = [];
  if (!text.endsWith("\n") || text.endsWith("\n\n")) problems.push("does not end with one newline");
  if (/[\t\r]/.test(text)) problems.push("holds a tab or a carriage return");
  const lines = text.slice(0, -1).split("\n");
  if (!lines[0].startsWith("# ")) problems.push("line 1 is no H1");
  if (lines.filter((line) => line.startsWith("# ")).length !== 1) problems.push("more than one H1");
  if (!lines.find((line, index) => index > 0 && line !== "")?.startsWith("> ")) problems.push("the first text after the H1 is no summary");
  if (lines.filter((line) => line.startsWith("> ")).length !== 1) problems.push("more than one summary line");
  if (lines.some((line) => line.startsWith("###"))) problems.push("a heading below H2");
  lines.forEach((line, index) => {
    if (line !== line.trimEnd()) problems.push(`a line trails a space: ${line}`);
    if (index > 0 && line === "" && lines[index - 1] === "") problems.push(`two blank lines at ${index}`);
  });
  const firstH2 = lines.findIndex((line) => line.startsWith("## "));
  if (firstH2 <= 0) return [...problems, "no H2 section"];
  const titles: string[] = [];
  let links = -1;
  for (const line of lines.slice(firstH2)) {
    if (line === "") continue;
    if (line.startsWith("## ")) {
      if (links === 0) problems.push(`an empty section: ${titles[titles.length - 1]}`);
      titles.push(line.slice(3));
      links = 0;
    } else if (LINK_LINE.test(line)) {
      links += 1;
    } else {
      problems.push(`a line under an H2 that is no link: ${line}`);
    }
  }
  if (links === 0) problems.push(`an empty section: ${titles[titles.length - 1]}`);
  if (new Set(titles).size !== titles.length) problems.push("a section title twice");
  return problems;
}
