/**
 * Words that read as a promise about money (gate G5). The gate in CI scans the
 * code, and words an editor or a curator saves live in the database where it
 * can't see them, so the server asks the same rules before it stores any.
 *
 * It is a tripwire for a sentence written without thinking. Someone set on it
 * can still say the same thing in other words.
 */
import { G5_RULES } from "../../scripts/fund-claim-rules.mjs";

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
