/**
 * Words that read as a promise about money (gate G5). The gate in CI scans the
 * code, and words an editor or a curator saves live in the database where it
 * can't see them, so the server asks the same rules before it stores any.
 *
 * It is a tripwire for a sentence written without thinking. Someone set on it
 * can still say the same thing in other words.
 */
import { G5_RULES } from "../../scripts/fund-claim-rules.mjs";
import { asPageShows } from "@shared/upPageWords";
import { getUpWordField } from "@shared/upWordFields";

/**
 * What only prose says. The gate leaves out the singular "return", because in
 * code it is a keyword.
 */
const PROSE_RULES: readonly RegExp[] = [
  /\d[\d.,]{0,20}\s*(?:%|percent|per cent)[^.]{0,40}?\b(?:returns?|profits?|interest|payouts?)\b/i,
  /\b(?:returns?|profits?|interest|payouts?)\b[^.]{0,40}?\d[\d.,]{0,20}\s*(?:%|percent|per cent)/i,
  /\b(?:guaranteed|promised|projected|expected|financial)\s+(?:return|profit|payout)s?\b/i,
];

/** The words as a reader sees them: no invisible characters, one kind of dash, one kind of space. */
function asRead(words: string): string {
  return words
    .normalize("NFKC")
    .replace(/\p{Default_Ignorable_Code_Point}/gu, "")
    .replace(/\p{Dash_Punctuation}/gu, "-")
    .replace(/\s+/g, " ");
}

/** The first phrase that promises or prices upside, or null. */
export function moneyClaimIn(words: string): string | null {
  const read = asRead(words);
  for (const rule of G5_RULES) {
    // The rules are global regexes, so one keeps its place between uses.
    rule.re.lastIndex = 0;
    const found = rule.re.exec(read);
    rule.re.lastIndex = 0;
    if (found?.[0]) return found[0];
  }
  for (const rule of PROSE_RULES) {
    const found = rule.exec(read);
    if (found?.[0]) return found[0];
  }
  return null;
}

/**
 * Subjects that only an admin writes about on a page. The pieces that are
 * about them are marked `admin` already, and this keeps any other piece from
 * saying the opposite: "Stars can be cashed in" went into the home page's
 * description, which search engines and llms.txt repeat (security review,
 * 2027-01-01).
 */
const ADMIN_SUBJECTS = /\b(?:stars?|cash\w*|currenc(?:y|ies)|treasur(?:y|ies)|money|citizenship)\b/i;

export type HeldWords = { claim: string; subject?: true };

/**
 * Why these words wait for an admin, or null. They are read as the page will
 * show them, with what the site fills in. The subjects count only on a page's
 * own wording, and only for someone who isn't an admin: a Quest's or an
 * Upgrade's words are stories, and may speak of money.
 */
export function heldWords(key: string, words: string, isAdmin: boolean): HeldWords | null {
  const shown = asPageShows(key, words);
  const claim = moneyClaimIn(shown);
  if (claim !== null) return { claim };
  const subject = !isAdmin && getUpWordField(key)?.page ? ADMIN_SUBJECTS.exec(asRead(shown))?.[0] : undefined;
  return subject ? { claim: subject, subject: true } : null;
}
