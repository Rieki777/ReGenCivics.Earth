import { decodeEntities } from "@/utils/sanitize";

/** Longer than two lines of a list ever show; CSS cuts it to fit. */
const MAX = 280;

/** What a claimed space opens with (server/db.ts): a note to its steward, not to a reader. */
const SPACE_WELCOME = /^## Welcome to .+ space in the Gathering Grove/;

/** A forum post's first real words as plain text, for the line under its title. "" when it has none. */
export function threadExcerpt(content: string | null | undefined): string {
  if (!content || SPACE_WELCOME.test(content)) return "";
  const text = decodeEntities(content)
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/<\/(p|li|h[1-6]|blockquote)>|<br\s*\/?>/gi, "\n\n")
    .replace(/<\/?[a-z][^>]*>/gi, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .split("\n")
    // Headings, rules, and a line that is only a link say nothing on their own.
    .filter((line) => !/^\s*(#{1,6}\s|[-*_]{3,}\s*$|[*_]*\[[^\]]*\]\([^)]*\)[*_]*\s*$)/.test(line))
    .map((line) => line.replace(/^\s*([-*+>]|\d+\.)\s+/, "\n\n"))
    .join("\n")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\*\*|__|[*`~]/g, "")
    .split(/\n\s*\n/)
    .map((block) => block.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    // A title or a list item with no full stop would run into what follows.
    .reduce((all, block) => (!all ? block : `${all}${/[\p{L}\p{N}]$/u.test(all) ? " ·" : ""} ${block}`), "");
  return text.length <= MAX ? text : `${text.slice(0, MAX).replace(/\s+\S*$/, "")}…`;
}
