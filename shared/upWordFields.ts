/**
 * What an editor may change on United Planet's site, and nothing else
 * (ADR-93). The server refuses any key that isn't here, so adding a line to
 * this file is what makes a piece of the site editable.
 *
 * Never here: anything a person wrote or said, who is on a Council, roles,
 * Stars, an Upgrade's status or Quests, the Partner letter, and consent,
 * privacy, sign-in and error wording.
 */
import { UP_COUNCIL_ROLES, UP_EMBASSIES, UP_GAMES_2027, UP_LEAGUES, UP_MOVES, UP_QUESTS, UP_TEN_WAYS } from "./upGame";
import { UP_PAGE_KEYS, UP_PAGES, type UpPageKey } from "./upPageWords";
import { UP_QUEST_FUTURES } from "./upQuestFuture";
import { embassyKey, gameNoteKey, leagueKey, moveKey, questLineKey, questOpeningKey, roleKey, wayKey, type UpUpgradePart } from "./upWords";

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
  /** The page whose wording it is (upPageWords.ts). A Quest's and a League's own words have none. */
  page?: UpPageKey;
  /** Only an admin changes these: words about Stars, money or partnership. */
  admin?: true;
  /** What the page fills in between { and }. */
  fills?: readonly string[];
  /** A number on its own, which other sentences fill in. */
  number?: true;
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

/** A page's own words, and then the lists it shows. */
const PAGE_LISTS: Partial<Record<UpPageKey, Omit<UpWordField, "path" | "page">[]>> = {
  how: [
    ...UP_MOVES.flatMap((m) => [
      { key: moveKey(m.key, "line"), label: `${m.name}: what it is`, limit: 110, hint: "One sentence.", draft: m.line, ...(m.key === "back" ? { admin: true as const } : {}) },
      { key: moveKey(m.key, "here"), label: `${m.name}: what this site does with it`, limit: 140, hint: "One or two sentences.", draft: m.here, ...(m.key === "back" ? { admin: true as const } : {}) },
    ]),
    ...UP_COUNCIL_ROLES.map((r) => ({ key: roleKey(r.key), label: `Council role, ${r.name}`, limit: 120, hint: "One sentence. Also on the passport and in a Council invitation.", draft: r.line, ...(r.key === "treasurer" ? { admin: true as const } : {}) })),
    ...UP_TEN_WAYS.map((way, i) => ({ key: wayKey(i + 1), label: `Ten ways: number ${i + 1}`, limit: 60, hint: "A few words, with no full stop.", draft: way, noStop: true as const })),
  ],
  games: UP_GAMES_2027.map((g) => ({
    key: gameNoteKey(g.slug),
    label: `${g.title}: note`,
    limit: 140,
    hint: "Under the game's place. Its name, place and dates are kept by the site.",
    draft: g.note ?? null,
  })),
  embassies: UP_EMBASSIES.flatMap((e) => [
    { key: embassyKey(e.slug, "line"), label: `${e.name}: what it is`, limit: 240, hint: "One or two sentences.", draft: e.line },
    { key: embassyKey(e.slug, "status"), label: `${e.name}: what it's doing now`, limit: 240, hint: "One or two sentences.", draft: e.status },
  ]),
};

const pageFields = (page: UpPageKey): UpWordField[] => [
  ...Object.entries(UP_PAGES[page].words).map(([name, piece]) => ({
    key: `page.${page}.${name}`,
    page,
    label: piece.label,
    path: UP_PAGES[page].path,
    limit: piece.limit,
    hint: [piece.hint, piece.fills && `The site fills in ${Object.keys(piece.fills).map((f) => `{${f}}`).join(", ")}.`].filter(Boolean).join(" "),
    draft: piece.words,
    ...(piece.admin ? { admin: true as const } : {}),
    ...(piece.fills ? { fills: Object.keys(piece.fills) } : {}),
    ...(piece.number ? { number: true as const } : {}),
  })),
  ...(PAGE_LISTS[page] ?? []).map((f) => ({ ...f, page, path: UP_PAGES[page].path })),
];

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
  ...UP_PAGE_KEYS.flatMap(pageFields),
];

const BY_KEY = new Map(UP_WORD_FIELDS.map((f) => [f.key, f]));
export function getUpWordField(key: string): UpWordField | undefined {
  return BY_KEY.get(key);
}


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

type Checkable = Pick<UpWordField, "limit" | "noStop" | "lines" | "fills" | "number">;

/** Control characters, zero-width marks and text-direction switches: invisible to an editor, and able to disguise words. */
// eslint-disable-next-line no-control-regex
const HIDDEN = new RegExp("[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f-\\u009f\\u00ad\\u200b\\u200c\\u200e\\u200f\\u202a-\\u202e\\u2060-\\u2069\\ufeff]", "g");
/** The tag characters, which can spell out words nobody sees. */
const TAGS = new RegExp("[\\u{E0000}-\\u{E007F}]", "gu");
/** Everything a reader can't see, joiners included. */
const UNSEEN = new RegExp("[\\p{Cf}\\p{Default_Ignorable_Code_Point}]", "gu");

/**
 * An editor's words, tidied, or the reason they can't be saved. The form and
 * the server both ask here, so they never disagree. Words are plain text
 * everywhere they show, so anything that looks like a link or a tag is refused
 * with a reason, where printing it would only look broken.
 */
export function checkUpWords(field: Checkable, raw: string): { words: string; problem?: undefined } | { words?: undefined; problem: string } {
  let words = raw.normalize("NFC").replace(HIDDEN, "").replace(TAGS, "");
  words = field.lines
    ? words.replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n")
    : words.replace(/\s+/g, " ");
  words = words.trim();
  if (field.noStop) words = words.replace(/\s*\.$/, "");
  if (!words) return { problem: "Write something first." };
  // A joined emoji keeps its joiner, so a tag, a mark or a link is looked for
  // as if no invisible character were there: one inside "https" hid it, and
  // llms.txt, which drops them, printed the address (2027-01-01).
  const seen = words.replace(UNSEEN, "");
  if (/<\/?[a-z!]/i.test(seen)) return { problem: "These are plain words, so take out anything in < and > signs." };
  if (hasPageMarks(seen)) return { problem: "Take out the double curly brackets: the page uses them itself." };
  if (field.fills) {
    const known = field.fills.map((f) => `{${f}}`);
    if (/[{}]/.test(known.reduce((left, f) => left.replaceAll(f, ""), words))) {
      return { problem: `The site can only fill in ${known.join(", ")}. Check the curly brackets.` };
    }
  }
  if (/\bhttps?:\/\/|\bwww\./i.test(seen)) return { problem: "Links can't go in these words. Take the web address out." };
  if (field.number && (!/\d/.test(words) || /[^~+\d.,\s]/.test(words))) return { problem: "Write a number on its own, like 43 or 1,000+." };
  const over = words.length - field.limit;
  if (over > 0) return { problem: `That's ${over} ${over === 1 ? "character" : "characters"} too long for the page.` };
  return { words };
}
