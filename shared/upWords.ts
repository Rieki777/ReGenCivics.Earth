/**
 * The words United Planet's editors have changed, and how a page reads them
 * (ADR-93).
 *
 * An editor's words live in the database, so they show without a deploy. Only
 * the changed ones travel: a key that isn't here shows the words in the code.
 * The server draws a page's first paint and the app draws it again from the
 * same set, so this file holds no request and no React. What an editor may
 * change, and how each piece is checked, is in upWordFields.ts.
 *
 * An Upgrade's title and story are not here. They already live in the
 * database, in the Upgrade's own row.
 */
import { upQuestTelling } from "./upQuestFuture";
import type { UpLeague, UpQuest } from "./upGame";

export type UpWords = Readonly<Record<string, string>>;
export const NO_UP_WORDS: UpWords = {};

export type UpLeaguePart = "holds" | "leads" | "dayLine";
export const questLineKey = (slug: string) => `quest.${slug}.line`;
export const questOpeningKey = (slug: string) => `quest.${slug}.opening`;
export const leagueKey = (league: string, part: UpLeaguePart) => `league.${league}.${part}`;

/** The Quest with its line as United Planet has it now. */
export function questInWords(quest: UpQuest, words: UpWords): UpQuest {
  const line = words[questLineKey(quest.slug)];
  return line ? { ...quest, line } : quest;
}

/** The League with its three lines as United Planet has them now. */
export function leagueInWords(league: UpLeague, words: UpWords): UpLeague {
  const part = (p: UpLeaguePart) => words[leagueKey(league.key, p)] || league[p];
  return { ...league, holds: part("holds"), leads: part("leads"), dayLine: part("dayLine") };
}

/**
 * The paragraph a Quest's page opens on. Ours are drafts, and the page labels
 * them as examples. Once an editor has saved one it is United Planet's own, so
 * `draft` is false and the label goes; putting the draft back brings both back
 * together. Null when nobody has written one.
 */
export function questOpening(slug: string, words: UpWords): { telling: string; draft: boolean } | null {
  const own = words[questOpeningKey(slug)];
  if (own) return { telling: own, draft: false };
  const draft = upQuestTelling(slug);
  return draft ? { telling: draft, draft: true } : null;
}

/** The id of the element that carries the words inside the page (server/_core/up-crawler.ts). */
export const UP_WORDS_TAG = "up-words";
