/**
 * A village's shared crowdpool campaign, as the hub reads it (ADR-86).
 *
 * THE VILLAGE IS THE RECORD. A village on Village OS runs its own crowdpool and,
 * when its steward turns "Share on ReGen Civics" on, publishes one signed public
 * document per shared campaign. The hub fetches it, checks the signature against
 * the key it pinned when an admin linked the campaign, reads it here, and shows
 * it. The hub records no offer, takes no pledge and moves no money for it. Its
 * only action is the join button, which opens the village's own page.
 *
 * The contract is share-contract.md in the Village OS crowdpool program
 * (village-os-ops/internal/spec/crowdpool/), and its machine half is
 * shared/crowdpool/share.ts in Village OS. `readShareDoc` below ports that file's
 * reader, refusal codes and all, and adds the hub's own checks:
 *
 *  - Every field the hub shows is type-checked and length-capped. The village's
 *    reader trusts its own builder; the hub trusts nothing it fetched, so a
 *    title that is an object, a 5 MB label or a negative count is refused
 *    (BAD_FIELD) instead of reaching React.
 *  - The document must be the linked campaign: the pinned instanceId, the
 *    linked origin and the linked slug (NOT_THIS_CAMPAIGN).
 *  - A named co-founder whose name is shaped like an email address or a long
 *    number is refused as carrying more than a name, as the village's own
 *    `publishableName` would have dropped it. The rule is the village's own
 *    (v1.2.6): it tests a stripped NFKC copy (any script's digits, anything
 *    but letters allowed in a run), so width, script or a splitter cannot get a
 *    contact past it; it publishes the person's own text less controls and
 *    bidi characters; a name the rule would change is refused.
 *  - THE HUB'S OWN FLOOR. Totals show only from HUB_MIN_FLOOR (3) offers up,
 *    whatever floor the document claims: a document that set its floor to 1
 *    would show one person's offer (ADV, K11). A cash-per-place basis below
 *    that floor is refused for the same reason.
 *  - LIVE, EXACT FIGURES. Public money figures arrive as the village counts
 *    them and show as given. Rye ruled (R45, 2026-12-12): "It's truly okay if
 *    people can guess who did what offers. Not that important to try to
 *    avoid." So there is no rounding step, no pinned step and no
 *    TOTAL_NOT_ROUNDED (K11's rounding and K20 (a) to (c) are superseded); the
 *    floor of 3 above stays.
 *  - VISIBLE TEXT. The disclaimer, the title, the names and every label must
 *    carry visible text once default-ignorable, control and format characters, the Braille blank and spaces are
 *    stripped; a disclaimer made of zero-width characters is no disclaimer
 *    (ADV, K11).
 *  - What comes back is a fresh object holding only the fields named here.
 *    Unknown fields are ignored (an added field is not a version bump), and
 *    ignoring means they are never stored or shown.
 *
 * TALLIES (R29 item 7, contract v1.2, Village OS wt/crowdpool-spec b0a1d320).
 * There are four: offered, shortlisted, confirmed and delivered. A village
 * publishes offered and confirmed by default and keeps shortlisted and delivered
 * in its admin unless it makes them public. Every tally key is always present;
 * a tally kept in admin is null, and so are its counts on needs and categories,
 * `waitingOnPerson` and `cofounders.confirmed`. The hub shows only the tallies
 * that are there and never reads a null as zero. A document missing a tally key
 * is refused (MISSING_FIELD), as the village's own reader does. The tiers nest,
 * so they are never added together, and cash sits inside value, so the two are
 * never added either. The document version stays 1 (no hub had read the
 * three-tally shape before v1.2 replaced it).
 *
 * Pure: no clock, no network, no crypto. Safe in the browser bundle. The
 * signature check lives in server/lib/village-share.ts.
 */

/** The document's type field. Anything else is refused. */
export const SHARE_DOC_TYPE = "crowdpool-campaign" as const;

/** The document versions this hub reads. Served as `crowdpoolShare` by meta.contract. */
export const SHARE_DOC_VERSION = 1 as const;

/** The least time between two fetches of one campaign, whatever the village asks. */
export const SHARE_REFRESH_SECONDS = 900;
/** The most the hub waits between fetches, whatever the village asks. */
export const SHARE_REFRESH_MAX_SECONDS = 24 * 60 * 60;

/** Fetch limits (share-contract section 7). */
export const SHARE_FETCH_TIMEOUT_MS = 10_000;
export const SHARE_FETCH_MAX_BYTES = 256 * 1024;
export const SHARE_FETCH_MAX_REDIRECTS = 3;

/** A 404 hides a campaign at once; seen this many times, spread over at least this long, it also alerts an admin. */
export const SHARE_NOT_FOUND_HIDE_COUNT = 3;
export const SHARE_NOT_FOUND_HIDE_MS = 24 * 60 * 60 * 1000;

/** Length caps on what the hub shows. The village's own caps are NAME_MAX and DISCLAIMER_MAX. */
export const NAME_MAX = 60;
export const DISCLAIMER_MAX = 600;
export const VILLAGE_NAME_MAX = 120;
export const TITLE_MAX = 200;
export const SUMMARY_MAX = 2000;
export const LABEL_MAX = 120;
export const ID_MAX = 120;
export const URL_MAX = 512;
/**
 * The least number of offers a tally needs before its totals show, whatever
 * the document says (ADV, K11). The village's default is also 3; a village may
 * set a higher floor, never a lower one here.
 */
export const HUB_MIN_FLOOR = 3;

/** List caps: far above any real campaign, and well under the 256 KB body cap. */
export const LIST_MAX = { categories: 100, lots: 1000, needs: 200, named: 1000 } as const;

export const CAMPAIGN_MODES = ["lots", "seats"] as const;
export type CampaignMode = (typeof CAMPAIGN_MODES)[number];

export const CAMPAIGN_STATUSES = ["open", "accepting", "closed"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const SEAT_KINDS = ["person", "household", "organisation"] as const;
export type SeatKind = (typeof SEAT_KINDS)[number];

/** The village's part kinds. `cash` never appears as a need in a share document. */
export const PART_KINDS = ["role", "cash", "equipment", "land", "materials", "connections", "knowledge", "other"] as const;
export type PartKind = (typeof PART_KINDS)[number];

/** The hub's own resource words a need may carry (share-contract 4.1). Anything else reads as none. */
export const HUB_RESOURCE_WORDS = ["role", "shift", "equipment", "land", "materials", "network", "knowledge"] as const;
export type HubResourceWord = (typeof HUB_RESOURCE_WORDS)[number];

/** The four tallies, in the order a person reads them. */
export const TALLY_TIERS = ["offered", "shortlisted", "confirmed", "delivered"] as const;
export type TallyTier = (typeof TALLY_TIERS)[number];

export interface ShareTier {
  offers: number;
  /** Places held at this tier. Delivered carries none. */
  places: number | null;
  placesByCategory: Record<string, number>;
  /** Null below the floor. */
  valueMinor: number | null;
  /** Part of valueMinor, never added to it. Null below the floor. */
  cashMinor: number | null;
}

export interface ShareTally {
  /** A tally the village keeps private is null. */
  offered: ShareTier | null;
  shortlisted: ShareTier | null;
  confirmed: ShareTier | null;
  delivered: ShareTier | null;
  /** Accepted places waiting for the person to confirm, or null when the village keeps it private. */
  waitingOnPerson: number | null;
  floor: number;
}

/** Counts per tier on a need or a category: null where the village keeps that tally private. */
export type TierCounts = Record<TallyTier, number | null>;

export interface ShareNeed extends TierCounts {
  id: string;
  kind: Exclude<PartKind, "cash">;
  hubResource: HubResourceWord | null;
  label: string;
  wanted: number;
}

export interface ShareCategory extends TierCounts {
  id: string;
  label: string;
  minimumMinor: number;
  lots: number;
}

export interface ShareLot {
  id: string;
  label: string;
  categoryId: string;
  minimumMinor: number;
  /** The furthest tier an offer holding this lot reached, or null while it is open. */
  taken: TallyTier | null;
  /** While open: its share of the cash still needed. Null once taken. */
  cashShareMinor: number | null;
}

export interface ShareNamed {
  displayName: string;
  seatKind: SeatKind;
}

export interface ShareDocShared {
  type: typeof SHARE_DOC_TYPE;
  v: typeof SHARE_DOC_VERSION;
  shared: true;
  instanceId: string;
  village: { name: string; origin: string };
  campaign: { id: string; slug: string; title: string; summary: string; currency: string; status: CampaignStatus; mode: CampaignMode; closesOn: string | null };
  terms: { valuePerSeatMinor: number | null; minCashPerPlaceMinor: number; maxYears: number; roleRequired: true };
  targets: { valueMinor: number; cashMinor: number; places: number };
  tally: ShareTally;
  /** `basis` is informative: the tier the village counted against, or null when it does not say. */
  cashPerOpenPlace: { perSeatMinor: number | null; openPlaces: number; basis: TallyTier | null };
  categories: ShareCategory[];
  lots: ShareLot[];
  needs: ShareNeed[];
  cofounders: { confirmed: number | null; named: ShareNamed[] };
  disclaimer: { text: string; investorUrl: string | null };
  joinUrl: string;
  generatedAt: string;
  refreshSeconds: number;
}

export interface ShareDocWithdrawn {
  type: typeof SHARE_DOC_TYPE;
  v: typeof SHARE_DOC_VERSION;
  shared: false;
  instanceId: string;
  campaign: { id: string; slug: string };
  generatedAt: string;
}

export type ShareDoc = ShareDocShared | ShareDocWithdrawn;

/**
 * Why a document was refused. The first nine are the village reader's own codes
 * (shared/crowdpool/share.ts); the last two are the hub's. Each has words for the
 * admin in SHARE_PROBLEM_WORDS, and a new code fails the compiler until it has
 * them.
 */
export type ShareProblem =
  | "NOT_AN_OBJECT"
  | "WRONG_TYPE"
  | "UNKNOWN_VERSION"
  | "MISSING_FIELD"
  | "JOIN_OFF_ORIGIN"
  | "NAMED_ENTRY_CARRIES_MORE"
  | "CASH_NEED_PRESENT"
  | "TOTAL_BELOW_FLOOR"
  | "NO_DISCLAIMER"
  | "BAD_FIELD"
  | "NOT_THIS_CAMPAIGN";

/** What the link pinned: the document must be this village's copy of this campaign. */
export interface ShareExpect {
  origin: string;
  instanceId: string;
  slug: string;
}

export type ShareReadResult = { ok: true; doc: ShareDoc } | { ok: false; problem: ShareProblem };

// ── Canonical bytes ─────────────────────────────────────────────────────────

/**
 * Deterministic JSON, byte for byte the village's `canonicalJson`
 * (Village OS shared/canonicalJson.ts): every object's keys sorted at every
 * depth, arrays in order, no spaces. A signature is over these bytes, so any
 * difference here makes every real document fail to verify.
 */
export function canonicalJson(value: unknown): string {
  const walk = (v: any): any => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object" && !(v instanceof Date)) {
      const out: Record<string, any> = {};
      for (const k of Object.keys(v).sort()) out[k] = walk(v[k]);
      return out;
    }
    return v;
  };
  return JSON.stringify(walk(value));
}

/** The exact bytes a signature covers: the document without `proof`, with `signedAt` from the proof. */
export function signingBody(signed: Record<string, unknown> & { proof?: { signedAt?: unknown } }): string {
  const { proof, ...doc } = signed;
  return canonicalJson({ ...doc, signedAt: proof?.signedAt });
}

// ── Small checks ────────────────────────────────────────────────────────────

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const isCountOrNull = (v: unknown): v is number | null => v === null || isCount(v);
/**
 * Characters that show nothing, exactly as the village's `visibleText`
 * (Village OS shared/crowdpool/states.ts, contract v1.2.9) strips them: every
 * Unicode default-ignorable code point (zero-width characters, joiners, the
 * byte order mark, direction marks, the soft hyphen, Hangul fillers, variation
 * selectors, tags), every control and format character (U+0001, U+FFF9,
 * U+13430 and the like), the characters that draw nothing (the Braille blank
 * U+2800, the half fill space U+303F, the null notehead U+1D159; v1.2.9), and
 * white space. Written
 * as properties and an escape, so this file carries none of them. Matching the
 * village's set keeps both readers refusing the same documents.
 */
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\u2800\u303F\u{1D159}\s]/gu;
/** Whether a string has any character a person would see. */
export function hasVisibleText(s: string): boolean {
  return s.replace(INVISIBLE, "").length > 0;
}
const isText = (v: unknown, max: number, min = 0): v is string => typeof v === "string" && v.length <= max && (min === 0 || hasVisibleText(v));
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_RE = /^[A-Z]{3}$/;
/** What the village's `publishableName` refuses: an address or a long number beside a name. */
/*
 * The village's name rule, copied byte for byte from Village OS
 * shared/crowdpool/share.ts at contract v1.2.9 (wt/crowdpool-spec 3110553f),
 * the final rule (K28 (a) to (i)), from PUBLISH_STRIP to the end of
 * nameVerdict, unchanged. Checked again on 2026-12-22 against village-os main
 * (35df3ae5, contract v1.2.14): the rule is the same there, with its helpers
 * moved to shared/crowdpool/plainText.ts, and the two agree on 20,081 names.
 * Copy it again when the village changes it; never edit it here.
 */
/**
 * What a published name never carries: control characters and bidi controls (ADV on v1.2.3 to v1.2.5). Joiners
 * (the Persian ZWNJ, the Sinhala and Malayalam ZWJ, emoji sequences), variation selectors and flags stay: they are
 * the person's own text.
 */
const PUBLISH_STRIP = new RegExp("[\\p{Cc}\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]", "gu");
/** Characters that draw nothing although no category says so (K28 (g)): the Braille blank, the half fill space, the null notehead. */
const DRAWS_NOTHING = "\\u2800\\u303F\\u{1D159}";
/** One invisible character: a control, format or default-ignorable code point, or one that draws nothing. */
const HIDDEN = new RegExp("[\\p{Cc}\\p{Cf}\\p{Default_Ignorable_Code_Point}" + DRAWS_NOTHING + "]", "u");
/** Every invisible code point in a text, to count them (K28 (d)). */
const HIDDEN_ALL = new RegExp("[\\p{Cc}\\p{Cf}\\p{Default_Ignorable_Code_Point}" + DRAWS_NOTHING + "]", "gu");
/** K28 (d): no published name carries more than this many invisible code points in all, a cap on any channel. */
export const NAME_HIDDEN_MAX = 8;
/** K28 (c): the only tag sequences a name keeps, the flags of England, Scotland and Wales. */
const TAG_FLAG = new RegExp("\\u{1F3F4}\\u{E0067}\\u{E0062}(?:\\u{E0065}\\u{E006E}\\u{E0067}|\\u{E0073}\\u{E0063}\\u{E0074}|\\u{E0077}\\u{E006C}\\u{E0073})\\u{E007F}", "gu");
/** A variation selector after an emoji base, to be judged by K28 (b). */
const EMOJI_SELECTOR = new RegExp("(\\p{Emoji})([\\uFE0E\\uFE0F])", "gu");
/** An emoji shown as an emoji by default: FE0E may follow it, FE0F may not (K28 (b)). */
const EMOJI_DEFAULT = new RegExp("^\\p{Emoji_Presentation}$", "u");
/** A ZWJ inside an emoji ZWJ sequence: between two pictographs, after an optional skin tone (K28 (a)). */
const EMOJI_JOINER = new RegExp("(?<=\\p{Extended_Pictographic}[\\u{1F3FB}-\\u{1F3FF}]?)\\u200D(?=\\p{Extended_Pictographic})", "gu");
/** Viramas: a joiner after one changes how the cluster is drawn (Devanagari to Sinhala, Khmer, Myanmar and more). */
const VIRAMAS = "\\u094D\\u09CD\\u0A4D\\u0ACD\\u0B4D\\u0BCD\\u0C4D\\u0CCD\\u0D3B\\u0D3C\\u0D4D\\u0DCA\\u0E3A\\u0F84\\u1039\\u103A\\u1714\\u1715\\u1734\\u17D2\\u1A60\\u1B44\\u1BAA\\u1BAB\\u1BF2\\u1BF3\\uA806\\uA82C\\uA8C4\\uA953\\uA9C0\\uAAF6\\uABED";
/** A ZWJ or ZWNJ straight after a virama (K28 (a)). */
const VIRAMA_JOINER = new RegExp("(?<=[" + VIRAMAS + "])[\\u200C\\u200D]", "gu");
/**
 * A tester per Unicode script, skipping any script the running engine does not know, so an older engine never fails
 * to load this file over a script it cannot name.
 */
function scriptTesters(names: readonly string[]): Array<[string, RegExp]> {
  const out: Array<[string, RegExp]> = [];
  for (const name of names) {
    try {
      out.push([name, new RegExp("^\\p{Script=" + name + "}$", "u")]);
    } catch {
      // An engine older than this script's Unicode version: the script is simply not told apart.
    }
  }
  return out;
}

/** The joining scripts, whose letters a ZWNJ visibly keeps apart (K28 (a)). */
const JOINING = scriptTesters(["Arabic", "Syriac", "Nko", "Mandaic", "Adlam", "Hanifi_Rohingya", "Manichaean", "Psalter_Pahlavi", "Sogdian"])
  .map(([name]) => "\\p{Script=" + name + "}")
  .join("");
/** A ZWNJ between two letters of a joining script, the first perhaps with its marks (K28 (a)). */
const JOINING_ZWNJ = new RegExp("(?<=(?=[" + JOINING + "])\\p{L}\\p{M}*)\\u200C(?=(?=[" + JOINING + "])\\p{L})", "gu");

/**
 * Whether a published name carries an invisible character that does not change what a reader sees (K28, ADV on
 * v1.2.6 and v1.2.7: an address in tag characters, phone numbers in joiner bits, selector choices or tag digits).
 * Kept, as they change the text: a ZWNJ between letters of a joining script or after a virama; a ZWJ after a virama or
 * inside an emoji ZWJ sequence; FE0F after a text-default emoji and FE0E after an emoji-default one; the flags of
 * England, Scotland and Wales. Even those are capped at `NAME_HIDDEN_MAX` in all. Refused, never stripped, so the
 * rule stays idempotent. Traditional Mongolian, which needs its free variation selectors, stays refused (K28).
 */
function carriesHiddenText(published: string): boolean {
  if ((published.match(HIDDEN_ALL) ?? []).length > NAME_HIDDEN_MAX) return true;
  const rest = published
    .replace(TAG_FLAG, "\uD83C\uDFF4")
    .replace(EMOJI_SELECTOR, (whole: string, base: string, selector: string) => ((selector === "\uFE0E") === EMOJI_DEFAULT.test(base) ? base : whole))
    .replace(EMOJI_JOINER, "")
    .replace(VIRAMA_JOINER, "")
    .replace(JOINING_ZWNJ, "");
  return HIDDEN.test(rest);
}
/** The scripts a word is told apart by (K28 (f)); any other script reads as one "Other". */
const WORD_SCRIPTS = scriptTesters([
  "Latin", "Greek", "Cyrillic", "Armenian", "Hebrew", "Arabic", "Syriac", "Thaana", "Nko", "Devanagari", "Bengali",
  "Gurmukhi", "Gujarati", "Oriya", "Tamil", "Telugu", "Kannada", "Malayalam", "Sinhala", "Thai", "Lao", "Tibetan",
  "Myanmar", "Georgian", "Hangul", "Ethiopic", "Cherokee", "Canadian_Aboriginal", "Ogham", "Runic", "Khmer",
  "Mongolian", "Hiragana", "Katakana", "Bopomofo", "Han", "Yi", "Coptic", "Tifinagh", "Lisu", "Vai", "Javanese",
  "Balinese", "Sundanese", "Tagalog", "Old_Italic", "Gothic", "Deseret", "Glagolitic", "Samaritan", "Mandaic", "Cham",
  "Ol_Chiki", "Meetei_Mayek", "Adlam", "Osage",
]);
const COMMON_OR_INHERITED = new RegExp("^[\\p{Script=Common}\\p{Script=Inherited}]$", "u");
/** UTS #39's highly restrictive sets beyond a single script: Japanese, Chinese with Bopomofo, Korean, each with Latin. */
const RESTRICTIVE_SETS: ReadonlyArray<readonly string[]> = [
  ["Han", "Hiragana", "Katakana", "Latin"],
  ["Han", "Bopomofo", "Latin"],
  ["Han", "Hangul", "Latin"],
];
/** The Letterlike Symbols and Mathematical Alphanumeric blocks: a letter there is a styled look-alike. */
const STYLED_BLOCK = new RegExp("^[\\u2100-\\u214F\\u{1D400}-\\u{1D7FF}]$", "u");
/** K28 (h): for (f), a word ends at a space or any dash; a dot joins, so "A.B.C." is one word. */
const WORD_BREAK = new RegExp("[\\s\\p{Pd}]+", "u");
/** K28 (h): the scripts of UTS #39's highly restrictive sets count as one script across a name. */
const CJK = ["Han", "Hiragana", "Katakana", "Bopomofo", "Hangul"];
/** K28 (h): at most this many words outside a name's most-used script. */
const OTHER_SCRIPT_WORDS_MAX = 4;
/** K28 (h): the scripts with Latin look-alikes; where a name pairs two of them, a minority word has at least 3 letters. */
const LOOK_ALIKE_SCRIPTS = ["Latin", "Cyrillic", "Greek", "Lisu", "Cherokee", "Armenian", "Coptic"];
const OTHER_SCRIPT_WORD_LETTERS = 3;
/** K28 (i): the Latin presentation ligatures (ff, fi, fl, ffi, ffl, long s t, st): fonts draw those letters that way anyway. */
const LATIN_LIGATURE = new RegExp("^[\\uFB00-\\uFB06]$", "u");
const PLAIN_LETTER = new RegExp("^\\p{L}$", "u");
const LETTER_OR_MARK_ONLY = new RegExp("^[\\p{L}\\p{M}]+$", "u");
const LETTERS = new RegExp("\\p{L}", "gu");

/** The script of one character, Common and Inherited as null, any script not told apart as "Other". */
function scriptOf(ch: string): string | null {
  if (COMMON_OR_INHERITED.test(ch)) return null;
  const found = WORD_SCRIPTS.find(([, test]) => test.test(ch));
  return found ? found[0] : "Other";
}

/**
 * K28 (i): a letter NFKC spells as several letters of its own script stands (the Dutch IJ, the Croatian Dz, the
 * Afrikaans 'n, Armenian and Arabic ligatures such as men-now and the lam-alef). A letter number never does (XII), and
 * the Latin presentation ligatures U+FB00 to U+FB06 are refused, since fonts draw those letters that way anyway.
 */
function sameScriptLigature(ch: string): boolean {
  if (!PLAIN_LETTER.test(ch) || LATIN_LIGATURE.test(ch)) return false;
  const spelled = ch.normalize("NFKC");
  if (!LETTER_OR_MARK_ONLY.test(spelled) || (spelled.match(LETTERS) ?? []).length < 2) return false;
  const own = scriptOf(ch);
  return Array.from(spelled).every((c) => {
    const script = scriptOf(c);
    return script === null || script === own;
  });
}

const LETTER = new RegExp("^[\\p{L}\\p{Nl}]$", "u");
const MODIFIER_LETTER = new RegExp("^\\p{Lm}$", "u");
const WIDTH_FORM = new RegExp("^[\\uFF00-\\uFFEF]$", "u");

/**
 * K28 (f): whether a word mixes scripts, or a letter stands in for another. A word's scripts, Common and Inherited
 * aside, are one script or one of UTS #39's highly restrictive sets, so a Japanese or Korean name passes. A letter
 * from the Letterlike Symbols or Mathematical Alphanumeric blocks, or one NFKC maps to another letter (the Roman
 * numeral l), is refused; full-width and half-width forms and modifier letters (the okina) stand. Look-alikes inside
 * one script are accepted, and whole words in different scripts stay allowed.
 */
function mixesScripts(published: string): boolean {
  const words: Array<{ group: string; letters: number }> = [];
  for (const word of published.split(WORD_BREAK)) {
    const scripts = new Set<string>();
    for (const ch of Array.from(word)) {
      if (LETTER.test(ch) && STYLED_BLOCK.test(ch)) return true;
      if (LETTER.test(ch) && !MODIFIER_LETTER.test(ch) && !WIDTH_FORM.test(ch) && ch.normalize("NFKC") !== ch && !sameScriptLigature(ch)) return true;
      const script = scriptOf(ch);
      if (script !== null) scripts.add(script);
    }
    const used = Array.from(scripts);
    if (used.length > 1 && !RESTRICTIVE_SETS.some((set) => used.every((script) => set.indexOf(script) >= 0))) return true;
    if (used.length === 0) continue;
    // A restrictive set (Japanese, Chinese with Bopomofo, Korean, each with Latin) counts as one script.
    const group = used.some((script) => CJK.indexOf(script) >= 0) ? "CJK" : used[0]!;
    words.push({ group, letters: (word.match(LETTERS) ?? []).length });
  }
  // K28 (h): across the name, at most 4 words outside its most-used script, so no alphabet swap carries more than 4
  // bits. Where the name pairs two scripts with Latin look-alikes, each word outside the most-used one has 3 letters or
  // more, so spaced initials cannot swap alphabets a bit at a time. On a tie the limits cover every tied script.
  const count = new Map<string, number>();
  for (const w of words) count.set(w.group, (count.get(w.group) ?? 0) + 1);
  if (count.size < 2) return false;
  const most = Array.from(count.values()).reduce((top, n) => Math.max(top, n), 0);
  if (words.length - most > OTHER_SCRIPT_WORDS_MAX) return true;
  const mains = Array.from(count.entries()).filter(([, n]) => n === most).map(([group]) => group);
  const lookAlikes = Array.from(count.keys()).filter((group) => LOOK_ALIKE_SCRIPTS.indexOf(group) >= 0);
  if (lookAlikes.length < 2) return false;
  return words.some((w) => LOOK_ALIKE_SCRIPTS.indexOf(w.group) >= 0 && (mains.length > 1 || w.group !== mains[0]) && w.letters < OTHER_SCRIPT_WORD_LETTERS);
}

/** Six or more digits in any script with anything but letters between them: a phone, an account or a date (ADV on v1.2.5). */
const LONG_NUMBER = new RegExp("\\p{Nd}(?:[^\\p{L}\\p{Nd}]*\\p{Nd}){5,}", "u");

type GraphemeSegmenter = new (locale?: string, options?: { granularity: "grapheme" }) => { segment(text: string): Iterable<{ segment: string }> };

/** At most `max` UTF-16 units, cut on a grapheme boundary: never half a surrogate pair, never a split emoji. */
function cutAtGrapheme(text: string, max: number): string {
  if (text.length <= max) return text;
  const Segmenter = (Intl as unknown as { Segmenter?: GraphemeSegmenter }).Segmenter;
  const pieces = Segmenter ? Array.from(new Segmenter(undefined, { granularity: "grapheme" }).segment(text), (s) => s.segment) : Array.from(text);
  let out = "";
  for (const piece of pieces) {
    if (out.length + piece.length > max) break;
    out += piece;
  }
  return out;
}

/**
 * A name fit to publish: one line, trimmed, short, and nothing shaped like an address. Null when it is not.
 *
 * Two copies (ADV on v1.2.5). What is PUBLISHED is the person's own text, less controls and bidi controls only, never
 * re-normalised, so running the rule on its own answer changes nothing: the hub's reader re-runs it and must see the
 * same name. What is TESTED is a separate copy in NFKC, so a full-width @ is an @; a name carrying text a viewer cannot
 * see is refused before that (v1.2.7), so no invisible character can split a number or hide an address.
 */
export function publishableName(raw: string): string | null {
  const verdict = nameVerdict(raw);
  return verdict.ok ? verdict.name : null;
}

/** Why a name is not published (K28), so the page can tell a pasted invisible character from a phone number. */
export type NameRefusal = "EMPTY" | "HIDDEN_CHARACTER" | "CONTACT_DETAIL" | "MIXED_SCRIPT";

export type NameVerdict = { ok: true; name: string } | { ok: false; reason: NameRefusal };

/** The name rule with its reason: what `publishableName` publishes, or why it publishes nothing. */
export function nameVerdict(raw: string): NameVerdict {
  // K28 (e): strip, then NFC, then cut, never NFC before the strip; NFC is idempotent, so the rule stays twice-stable.
  const published = cutAtGrapheme(String(raw ?? "").replace(/\s+/g, " ").replace(PUBLISH_STRIP, "").replace(/\s+/g, " ").trim().normalize("NFC"), NAME_MAX).trim();
  if (published === "") return { ok: false, reason: "EMPTY" };
  // Text a viewer cannot see is refused before the checks, so no invisible character can split a number or hide an
  // address; the few kept are no letters, so a digit run counts straight across them.
  if (carriesHiddenText(published)) return { ok: false, reason: "HIDDEN_CHARACTER" };
  // A name nobody can see is no name (HUB, v1.2.3). Since K28 (g) every character that draws nothing is refused just
  // above, so a published name always has something visible: the old emptiness check could no longer fail.
  const test = published.normalize("NFKC");
  if (test.includes("@") || LONG_NUMBER.test(test)) return { ok: false, reason: "CONTACT_DETAIL" };
  if (mixesScripts(published)) return { ok: false, reason: "MIXED_SCRIPT" };
  return { ok: true, name: published };
}

/** A plain https origin with no path, no credentials and the default port, or null. */
export function httpsOriginOf(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > URL_MAX) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** An https link with no credentials, as a string, or null. */
function httpsLink(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > URL_MAX) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.username || u.password) return null;
    return u.href;
  } catch {
    return null;
  }
}

/** The floor as the village reads it (`floorOf`: at least 1, 3 when unreadable), raised to the hub's own floor. */
export function floorOf(raw: unknown): number {
  const n = Number(raw);
  return Math.max(HUB_MIN_FLOOR, Math.floor(Number.isFinite(n) ? n : 3));
}

class Refused extends Error {
  constructor(readonly problem: ShareProblem) {
    super(problem);
  }
}
function refuse(problem: ShareProblem): never {
  throw new Refused(problem);
}

/** Counts per tier, tolerating the v1 shape (three tiers) and the v1.2 shape (four, private ones null). */
function tierCounts(o: Record<string, any>): TierCounts {
  const out = {} as TierCounts;
  for (const t of TALLY_TIERS) {
    const v = o[t];
    if (v === undefined || v === null) out[t] = null;
    else if (isCount(v)) out[t] = v;
    else refuse("BAD_FIELD");
  }
  return out;
}

function readTier(raw: unknown, floor: number, withPlaces: boolean): ShareTier | null {
  if (raw === undefined || raw === null) return null;
  if (!isObj(raw) || typeof raw.offers !== "number") return refuse("MISSING_FIELD");
  if (raw.offers < floor && (raw.valueMinor != null || raw.cashMinor != null)) refuse("TOTAL_BELOW_FLOOR");
  // Money is exact (R45): a whole count of minor units, never negative, never text (v1.2.3).
  for (const money of [raw.valueMinor, raw.cashMinor]) {
    if (money !== null && !(Number.isSafeInteger(money) && money >= 0)) refuse("MISSING_FIELD");
  }
  if (!isCount(raw.offers) || !isCountOrNull(raw.valueMinor ?? null) || !isCountOrNull(raw.cashMinor ?? null)) refuse("BAD_FIELD");
  let places: number | null = null;
  if (withPlaces) {
    if (!isCount(raw.places)) refuse("BAD_FIELD");
    places = raw.places;
  }
  const placesByCategory: Record<string, number> = {};
  if (raw.placesByCategory !== undefined && raw.placesByCategory !== null) {
    if (!isObj(raw.placesByCategory)) refuse("BAD_FIELD");
    const entries = Object.entries(raw.placesByCategory);
    if (entries.length > LIST_MAX.categories) refuse("BAD_FIELD");
    for (const [k, v] of entries) {
      if (k.length > ID_MAX || !isCount(v)) refuse("BAD_FIELD");
      placesByCategory[k] = v as number;
    }
  }
  return { offers: raw.offers, places, placesByCategory, valueMinor: raw.valueMinor ?? null, cashMinor: raw.cashMinor ?? null };
}

function readList<T>(raw: unknown, max: number, read: (item: any) => T): T[] {
  if (!Array.isArray(raw)) return refuse("MISSING_FIELD");
  if (raw.length > max) refuse("BAD_FIELD");
  return raw.map(read);
}

// ── The reader ──────────────────────────────────────────────────────────────

/**
 * Read a document a village served, after its signature has been checked
 * against the pinned key. Refuses what it does not know, anything that breaks
 * the privacy rules or drops the disclaimer (share-contract section 6), and
 * anything that is not the linked campaign. Returns a fresh copy holding only
 * the known fields.
 *
 * The checks run in the village reader's order, so the same broken document
 * gets the same code from both. Pass `expect` everywhere but the parity test.
 */
export function readShareDoc(raw: unknown, expect?: ShareExpect): ShareReadResult {
  try {
    return { ok: true, doc: read(raw, expect) };
  } catch (e) {
    if (e instanceof Refused) return { ok: false, problem: e.problem };
    // Anything unforeseen in a hostile document is a refusal, never a crash.
    return { ok: false, problem: "BAD_FIELD" };
  }
}

function read(raw: unknown, expect?: ShareExpect): ShareDoc {
  if (!isObj(raw)) return refuse("NOT_AN_OBJECT");
  const d = raw;
  if (d.type !== SHARE_DOC_TYPE) refuse("WRONG_TYPE");
  if (d.v !== SHARE_DOC_VERSION) refuse("UNKNOWN_VERSION");
  if (typeof d.instanceId !== "string" || !isObj(d.campaign) || typeof d.campaign.slug !== "string" || typeof d.generatedAt !== "string") refuse("MISSING_FIELD");
  if (!isText(d.instanceId, ID_MAX, 1) || !isText(d.campaign.slug, ID_MAX, 1) || !Number.isFinite(Date.parse(d.generatedAt))) refuse("BAD_FIELD");
  if (expect && (d.instanceId !== expect.instanceId || d.campaign.slug !== expect.slug)) refuse("NOT_THIS_CAMPAIGN");

  // A withdrawal is honoured on the least it needs: the village, the slug and a
  // good signature. Refusing one over a stray field would keep the campaign up.
  if (d.shared === false) {
    const id = typeof d.campaign.id === "string" ? d.campaign.id.slice(0, ID_MAX) : "";
    return { type: SHARE_DOC_TYPE, v: SHARE_DOC_VERSION, shared: false, instanceId: d.instanceId, campaign: { id, slug: d.campaign.slug }, generatedAt: d.generatedAt };
  }

  if (
    d.shared !== true || !isObj(d.village) || typeof d.village.origin !== "string" || !isObj(d.tally) || !Array.isArray(d.needs) || !Array.isArray(d.lots) ||
    !Array.isArray(d.categories) || !isObj(d.cofounders) || !Array.isArray(d.cofounders.named) || typeof d.joinUrl !== "string" ||
    !(CAMPAIGN_MODES as readonly string[]).includes(d.campaign.mode) || typeof d.campaign.currency !== "string"
  ) {
    refuse("MISSING_FIELD");
  }
  if (!isObj(d.disclaimer) || typeof d.disclaimer.text !== "string" || !hasVisibleText(d.disclaimer.text)) refuse("NO_DISCLAIMER");

  const origin = httpsOriginOf(d.village.origin);
  let join: URL | null = null;
  try {
    join = new URL(d.joinUrl);
  } catch {
    refuse("JOIN_OFF_ORIGIN");
  }
  if (!origin || !join || join.origin !== origin || join.protocol !== "https:" || join.username || join.password || d.joinUrl.length > URL_MAX) refuse("JOIN_OFF_ORIGIN");
  if (expect && origin !== expect.origin) refuse("NOT_THIS_CAMPAIGN");

  const named = readList(d.cofounders.named, LIST_MAX.named, (n): ShareNamed => {
    if (!isObj(n) || Object.keys(n).some((k) => k !== "displayName" && k !== "seatKind") || !(SEAT_KINDS as readonly string[]).includes(n.seatKind)) {
      return refuse("NAMED_ENTRY_CARRIES_MORE");
    }
    // The village's own name rule, re-run: a name the rule would change carries more than a name.
    if (typeof n.displayName !== "string" || publishableName(n.displayName) !== n.displayName) return refuse("NAMED_ENTRY_CARRIES_MORE");
    if (!isText(n.displayName, NAME_MAX, 1)) return refuse("BAD_FIELD");
    return { displayName: n.displayName, seatKind: n.seatKind };
  });

  const needs = readList(d.needs, LIST_MAX.needs, (n): ShareNeed => {
    if (!isObj(n) || !(PART_KINDS as readonly string[]).includes(n.kind)) return refuse("MISSING_FIELD");
    if (n.kind === "cash") return refuse("CASH_NEED_PRESENT");
    if (!isText(n.id, ID_MAX) || !isText(n.label, LABEL_MAX, 1) || !isCount(n.wanted)) return refuse("BAD_FIELD");
    const hubResource = (HUB_RESOURCE_WORDS as readonly string[]).includes(n.hubResource) ? (n.hubResource as HubResourceWord) : null;
    return { id: n.id, kind: n.kind, hubResource, label: n.label, wanted: n.wanted, ...tierCounts(n) };
  });

  const floor = floorOf(d.tally.floor);
  // The waiting count travels only with a public shortlist (share-contract 4.3).
  if (d.tally.shortlisted === null && d.tally.waitingOnPerson !== null && d.tally.waitingOnPerson !== undefined) refuse("TOTAL_BELOW_FLOOR");
  // Every key is present in v1.2: null for a tally kept in admin, never absent.
  for (const t of TALLY_TIERS) if (!(t in d.tally)) refuse("MISSING_FIELD");
  const tally: ShareTally = {
    offered: readTier(d.tally.offered, floor, true),
    shortlisted: readTier(d.tally.shortlisted, floor, true),
    confirmed: readTier(d.tally.confirmed, floor, true),
    delivered: readTier(d.tally.delivered, floor, false),
    waitingOnPerson: d.tally.waitingOnPerson === undefined || d.tally.waitingOnPerson === null ? null : isCount(d.tally.waitingOnPerson) ? d.tally.waitingOnPerson : refuse("BAD_FIELD"),
    floor,
  };

  // From here on, every field the page shows.
  const v = d.village;
  const c = d.campaign;
  if (!isText(v.name, VILLAGE_NAME_MAX, 1)) refuse("BAD_FIELD");
  if (!isText(c.id, ID_MAX) || !isText(c.title, TITLE_MAX, 1) || !isText(c.summary, SUMMARY_MAX) || typeof c.currency !== "string" || !CURRENCY_RE.test(c.currency)) refuse("BAD_FIELD");
  if (!(CAMPAIGN_STATUSES as readonly string[]).includes(c.status)) refuse("BAD_FIELD");
  if (!(c.closesOn === null || (typeof c.closesOn === "string" && DATE_RE.test(c.closesOn)))) refuse("BAD_FIELD");

  const t = d.terms;
  if (!isObj(t) || !isCountOrNull(t.valuePerSeatMinor) || !isCount(t.minCashPerPlaceMinor) || !isCount(t.maxYears) || t.maxYears < 1 || t.maxYears > 99 || t.roleRequired !== true) refuse("BAD_FIELD");
  const g = d.targets;
  if (!isObj(g) || !isCount(g.valueMinor) || !isCount(g.cashMinor) || !isCount(g.places)) refuse("BAD_FIELD");
  const cp = d.cashPerOpenPlace;
  if (!isObj(cp) || !isCountOrNull(cp.perSeatMinor) || !isCount(cp.openPlaces)) refuse("BAD_FIELD");
  const basis: TallyTier | null = (TALLY_TIERS as readonly string[]).includes(cp.basis) ? cp.basis : null;
  // The village names a basis only once that tally reached its floor; below the
  // hub's floor the cash per place could be worked back to one person's cash.
  if (basis !== null && (tally[basis] === null || (tally[basis] as ShareTier).offers < floor)) refuse("TOTAL_BELOW_FLOOR");

  const categories = readList(d.categories, LIST_MAX.categories, (x): ShareCategory => {
    if (!isObj(x) || !isText(x.id, ID_MAX) || !isText(x.label, LABEL_MAX, 1) || !isCount(x.minimumMinor) || !isCount(x.lots)) return refuse("BAD_FIELD");
    return { id: x.id, label: x.label, minimumMinor: x.minimumMinor, lots: x.lots, ...tierCounts(x) };
  });
  const lots = readList(d.lots, LIST_MAX.lots, (x): ShareLot => {
    if (!isObj(x) || !isText(x.id, ID_MAX) || !isText(x.label, LABEL_MAX, 1) || !isText(x.categoryId, ID_MAX) || !isCount(x.minimumMinor) || !isCountOrNull(x.cashShareMinor)) return refuse("BAD_FIELD");
    if (!(x.taken === null || (TALLY_TIERS as readonly string[]).includes(x.taken))) return refuse("BAD_FIELD");
    return { id: x.id, label: x.label, categoryId: x.categoryId, minimumMinor: x.minimumMinor, taken: x.taken, cashShareMinor: x.cashShareMinor };
  });

  const disclaimerText: string = d.disclaimer.text.trim();
  if (disclaimerText.length > DISCLAIMER_MAX) refuse("BAD_FIELD");
  let investorUrl: string | null = null;
  if (d.disclaimer.investorUrl !== null && d.disclaimer.investorUrl !== undefined) {
    investorUrl = httpsLink(d.disclaimer.investorUrl);
    if (!investorUrl) refuse("BAD_FIELD");
  }
  if (!isCountOrNull(d.cofounders.confirmed ?? null)) refuse("BAD_FIELD");
  const refresh = d.refreshSeconds === undefined ? SHARE_REFRESH_SECONDS : isCount(d.refreshSeconds) ? d.refreshSeconds : refuse("BAD_FIELD");

  return {
    type: SHARE_DOC_TYPE,
    v: SHARE_DOC_VERSION,
    shared: true,
    instanceId: d.instanceId,
    village: { name: v.name, origin: origin as string },
    campaign: { id: c.id, slug: c.slug, title: c.title, summary: c.summary, currency: c.currency, status: c.status, mode: c.mode, closesOn: c.closesOn },
    terms: { valuePerSeatMinor: t.valuePerSeatMinor, minCashPerPlaceMinor: t.minCashPerPlaceMinor, maxYears: t.maxYears, roleRequired: true },
    targets: { valueMinor: g.valueMinor, cashMinor: g.cashMinor, places: g.places },
    tally,
    cashPerOpenPlace: { perSeatMinor: cp.perSeatMinor, openPlaces: cp.openPlaces, basis },
    categories,
    lots,
    needs,
    cofounders: { confirmed: d.cofounders.confirmed ?? null, named },
    disclaimer: { text: disclaimerText, investorUrl },
    joinUrl: (join as URL).href,
    generatedAt: d.generatedAt,
    refreshSeconds: refresh,
  };
}

// ── Reading for display ─────────────────────────────────────────────────────

/** The tallies the village made public, in reading order. Never summed. */
export function publicTiers(tally: ShareTally): Array<{ tier: TallyTier; data: ShareTier }> {
  const out: Array<{ tier: TallyTier; data: ShareTier }> = [];
  for (const tier of TALLY_TIERS) {
    const data = tally[tier];
    if (data) out.push({ tier, data });
  }
  return out;
}

/** Whether a tier is public in this document, so its counts may show on needs, categories and lots. */
export function isPublicTier(tally: ShareTally, tier: TallyTier): boolean {
  return tally[tier] !== null;
}

/** How long to wait between fetches: the village's hint, held between the hub's floor and ceiling. */
export function refreshIntervalMs(hintSeconds: number | null | undefined): number {
  const s = typeof hintSeconds === "number" && Number.isFinite(hintSeconds) ? hintSeconds : SHARE_REFRESH_SECONDS;
  return Math.min(SHARE_REFRESH_MAX_SECONDS, Math.max(SHARE_REFRESH_SECONDS, Math.floor(s))) * 1000;
}

/** How many decimal places a currency's minor unit has (2 for EUR and USD, 0 for JPY). */
export function minorDigits(currency: string): number {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/**
 * An amount in minor units, shown exactly in its own currency: never converted,
 * never rounded. Whole amounts drop the cents ("€850,000"); anything else
 * shows every minor digit ("€1,234.50").
 */
export function formatMinor(minor: number, currency: string): string {
  const digits = minorDigits(currency);
  const scale = 10 ** digits;
  const whole = minor % scale === 0;
  const shown = whole ? 0 : digits;
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: shown, maximumFractionDigits: shown }).format(minor / scale);
  } catch {
    return `${currency} ${(minor / scale).toFixed(shown)}`;
  }
}

// ── Linking ─────────────────────────────────────────────────────────────────

const SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,119}$/;

export type CampaignAddress = { ok: true; origin: string; slug: string } | { ok: false; reason: "not-https" | "not-a-campaign-address" | "address-host" };

/**
 * The address a hub admin pastes, for example https://village.example/crowdpool/founding.
 * The hub keeps only the origin and the slug. https on the default port only,
 * no credentials, and a named host: an IP literal, `localhost` or a bare word
 * is refused here, before any fetch.
 */
export function parseCampaignAddress(raw: string): CampaignAddress {
  let u: URL;
  try {
    u = new URL(String(raw).trim());
  } catch {
    return { ok: false, reason: "not-a-campaign-address" };
  }
  if (u.protocol !== "https:" || u.port) return { ok: false, reason: "not-https" };
  if (u.username || u.password) return { ok: false, reason: "not-a-campaign-address" };
  const host = u.hostname.toLowerCase();
  if (!host.includes(".") || host.startsWith("[") || /^[\d.]+$/.test(host) || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return { ok: false, reason: "address-host" };
  }
  const m = u.pathname.match(/^\/crowdpool\/([^/]+)\/?$/);
  if (!m) return { ok: false, reason: "not-a-campaign-address" };
  let slug: string;
  try {
    slug = decodeURIComponent(m[1]);
  } catch {
    return { ok: false, reason: "not-a-campaign-address" };
  }
  if (!SLUG_RE.test(slug)) return { ok: false, reason: "not-a-campaign-address" };
  return { ok: true, origin: u.origin, slug };
}

/** Where a village serves a campaign's document (share-contract section 3). */
export function shareDocUrl(origin: string, slug: string): string {
  return `${origin}/api/public/crowdpool/${encodeURIComponent(slug)}/share.json`;
}

/** Where a village serves its identity and key (share-contract section 2). */
export function villageJsonUrl(origin: string): string {
  return `${origin}/.well-known/village.json`;
}

/** The link's states (share-contract section 10.1, plus the hub's own `refused` and `not-found`). */
export const LINK_STATES = ["ok", "paused-key-changed", "unreachable", "refused", "withdrawn", "not-found"] as const;
export type LinkState = (typeof LINK_STATES)[number];

/** States in which the last verified document still shows, with its age. */
export const SHOWING_STATES: readonly LinkState[] = ["ok", "paused-key-changed", "unreachable", "refused"];
