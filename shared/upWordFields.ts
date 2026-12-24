/**
 * What an editor may change on United Planet's site, and nothing else
 * (ADR-93). The server refuses any key that isn't here, so adding a line to
 * this file is what makes a piece of the site editable.
 *
 * Never here: anything a person wrote or said, who is on a Council, roles,
 * Stars, an Upgrade's status or Quests, the Partner letter, and consent,
 * privacy, sign-in and error wording.
 */
import { UP_LEAGUES, UP_QUESTS } from "./upGame";
import { UP_QUEST_FUTURES } from "./upQuestFuture";
import { leagueKey, questLineKey, questOpeningKey } from "./upWords";

export type UpWordField = {
  key: string;
  /** What it is, on its own in a list: "Its opening paragraph". */
  label: string;
  /** Where to see it: a path in the UP app. */
  path: string;
  /** The most characters the layout holds. */
  limit: number;
  /** Past this many, a small phone loses something the form tells the editor about. */
  easy?: number;
  hint: string;
  /** The words in the code, or null where there are none yet. */
  draft: string | null;
  /** The page puts a full stop after these words itself. */
  noStop?: true;
  /** A story keeps its line breaks. Everything else is one paragraph. */
  lines?: true;
};

/**
 * A Quest's Join button has to end inside an iPhone's first screen with
 * Safari's bars open. Measured 2026-12-23 on the Join page with the real
 * Averta, a line of 90 and each of the sixteen names, some of which take two
 * lines: 300 characters end at 654 of 664 on a phone 390 wide, and 328 at 685.
 * On phones 375 and 360 wide only 240 fits, so past that the form says so.
 * One of our drafts is longer, under a name of one line, where it fits.
 */
const OPENING_LIMIT = 300;
const OPENING_EASY = 240;
const LINE_LIMIT = 90;

export const UP_WORD_FIELDS: readonly UpWordField[] = [
  ...UP_QUESTS.flatMap((q): UpWordField[] => [
    {
      key: questOpeningKey(q.slug),
      label: "Its opening paragraph",
      path: `/quests/${q.slug}`,
      limit: Math.max(OPENING_LIMIT, UP_QUEST_FUTURES[q.slug]?.telling.length ?? 0),
      easy: OPENING_EASY,
      hint: "The first thing people read on this Quest's page. Tell its future as if it has already happened.",
      draft: UP_QUEST_FUTURES[q.slug]?.telling ?? null,
    },
    {
      key: questLineKey(q.slug),
      label: "Its one line",
      path: `/quests/${q.slug}`,
      limit: LINE_LIMIT,
      hint: "Shown on the Quest ring, in every list of Quests, and when someone shares its page.",
      draft: q.line,
    },
  ]),
  ...UP_LEAGUES.flatMap((l): UpWordField[] => [
    {
      key: leagueKey(l.key, "holds"),
      label: "What it holds",
      path: `/leagues/${l.key}`,
      limit: 80,
      hint: "A few words. The page adds the full stop.",
      draft: l.holds,
      noStop: true,
    },
    { key: leagueKey(l.key, "leads"), label: "What happens when it leads", path: `/leagues/${l.key}`, limit: 120, hint: "One sentence.", draft: l.leads },
    { key: leagueKey(l.key, "dayLine"), label: "What its day opens", path: `/leagues/${l.key}`, limit: 120, hint: "One sentence, for its day at a game.", draft: l.dayLine },
  ]),
];

const BY_KEY = new Map(UP_WORD_FIELDS.map((f) => [f.key, f]));
export function getUpWordField(key: string): UpWordField | undefined {
  return BY_KEY.get(key);
}

export type UpUpgradePart = "title" | "story";
export const upgradeWordKey = (id: number, part: UpUpgradePart) => `upgrade.${id}.${part}`;

/** The Upgrade and part a key names, or null for any other key. */
export function readUpgradeWordKey(key: string): { id: number; part: UpUpgradePart } | null {
  const m = /^upgrade\.([1-9]\d{0,9})\.(title|story)$/.exec(key);
  return m ? { id: Number(m[1]), part: m[2] as UpUpgradePart } : null;
}

/** An Upgrade's two pieces have the same rules for every Upgrade. Its own words are the draft's place, so there is none. */
export const UP_UPGRADE_FIELDS: Record<UpUpgradePart, Pick<UpWordField, "label" | "limit" | "hint" | "lines">> = {
  title: { label: "Its title", limit: 200, hint: "What came true, in a few words." },
  story: { label: "Its story", limit: 2000, hint: "Told from the achieved future, in the past tense.", lines: true },
};

/** The server fills in a page's own {{markers}} last, after the words, so words may not hold one. */
export const hasPageMarks = (words: string): boolean => /\{\{|\}\}/.test(words);

type Checkable = Pick<UpWordField, "limit" | "noStop" | "lines">;

/** Control characters, zero-width marks and text-direction switches: invisible to an editor, and able to disguise words. */
// eslint-disable-next-line no-control-regex
const HIDDEN = new RegExp("[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f-\\u009f\\u00ad\\u200b\\u200e\\u200f\\u202a-\\u202e\\u2060-\\u2069\\ufeff]", "g");

/**
 * An editor's words, tidied, or the reason they can't be saved. The form and
 * the server both ask here, so they never disagree. Words are plain text
 * everywhere they show, so anything that looks like a link or a tag is refused
 * with a reason, where printing it would only look broken.
 */
export function checkUpWords(field: Checkable, raw: string): { words: string; problem?: undefined } | { words?: undefined; problem: string } {
  let words = raw.normalize("NFC").replace(HIDDEN, "");
  words = field.lines
    ? words.replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n")
    : words.replace(/\s+/g, " ");
  words = words.trim();
  if (field.noStop) words = words.replace(/\s*\.$/, "");
  if (!words) return { problem: "Write something first." };
  if (/<\/?[a-z!]/i.test(words)) return { problem: "These are plain words, so take out anything in < and > signs." };
  if (hasPageMarks(words)) return { problem: "Take out the double curly brackets: the page uses them itself." };
  if (/\bhttps?:\/\/|\bwww\./i.test(words)) return { problem: "Links can't go in these words. Take the web address out." };
  const over = words.length - field.limit;
  if (over > 0) return { problem: `That's ${over} ${over === 1 ? "character" : "characters"} too long for the page.` };
  return { words };
}
