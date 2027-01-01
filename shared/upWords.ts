/**
 * The words United Planet's editors have changed, and how a page reads them
 * (ADR-93).
 *
 * An editor's words live in the database, so they show without a deploy. Only
 * the changed ones travel: a key that isn't here shows the words in the code.
 * The server draws a page's first paint and the app draws it again from the
 * same set, so this file holds no request and no React. What an editor may
 * change, and how each piece is checked, is in upWordFields.ts. The wording of
 * the pages themselves is in upPageWords.ts.
 *
 * An Upgrade's title and story are not here. They already live in the
 * database, in the Upgrade's own row.
 */
import { upQuestTelling } from "./upQuestFuture";
import { UP_TEN_WAYS, type UpCouncilRole, type UpEmbassy, type UpGame, type UpLeague, type UpMove, type UpQuest } from "./upGame";

export type UpWords = Readonly<Record<string, string>>;
export const NO_UP_WORDS: UpWords = {};

export type UpLeaguePart = "holds" | "leads" | "dayLine";
export const questLineKey = (slug: string) => `quest.${slug}.line`;
export const questOpeningKey = (slug: string) => `quest.${slug}.opening`;
export const leagueKey = (league: string, part: UpLeaguePart) => `league.${league}.${part}`;
export const moveKey = (move: string, part: "line" | "here") => `move.${move}.${part}`;
export const roleKey = (role: string) => `role.${role}.line`;
export type UpUpgradePart = "title" | "story";
export const upgradeWordKey = (id: number, part: UpUpgradePart) => `upgrade.${id}.${part}`;
export const wayKey = (n: number) => `way.${n}`;
export const gameNoteKey = (slug: string) => `game.${slug}.note`;
export const embassyKey = (slug: string, part: "line" | "status") => `embassy.${slug}.${part}`;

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

/** One of the seven moves, with its two lines as United Planet has them now. */
export function moveInWords(move: UpMove, words: UpWords): UpMove {
  return { ...move, line: words[moveKey(move.key, "line")] || move.line, here: words[moveKey(move.key, "here")] || move.here };
}

/** One of a Council's six roles, with its line as United Planet has it now. */
export function roleInWords(role: UpCouncilRole, words: UpWords): UpCouncilRole {
  return { ...role, line: words[roleKey(role.key)] || role.line };
}

/** The ten ways we play, each with its key. */
export function tenWays(words: UpWords): { key: string; way: string }[] {
  return UP_TEN_WAYS.map((way, i) => ({ key: wayKey(i + 1), way: words[wayKey(i + 1)] || way }));
}

/** A game with the note under its place, if it has one. */
export function gameInWords(game: UpGame, words: UpWords): UpGame {
  const note = words[gameNoteKey(game.slug)];
  return note ? { ...game, note } : game;
}

/** An Embassy with its two sentences as United Planet has them now. */
export function embassyInWords(embassy: UpEmbassy, words: UpWords): UpEmbassy {
  return { ...embassy, line: words[embassyKey(embassy.slug, "line")] || embassy.line, status: words[embassyKey(embassy.slug, "status")] || embassy.status };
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
