/**
 * What the SEEDS claim page, the claims router and the admin review tab have to
 * agree on: how long claims are open, how much evidence a claim can carry, what
 * counts as a link, and where a SEEDS account can be looked up on Telos.
 */

/**
 * The last day to send a claim (Rye, 2026-12-23). scripts/prerender-blog.mjs
 * can't import TypeScript and holds its own copy; seedsClaims.test.ts keeps the
 * two the same.
 */
export const SEEDS_CLAIMS_LAST_DAY = "December 31, 2028";
/** When that day has ended everywhere on Earth. */
export const SEEDS_CLAIMS_CLOSE_AT = new Date("2029-01-01T12:00:00Z");

export function seedsClaimsClosed(now: Date = new Date()): boolean {
  return now.getTime() >= SEEDS_CLAIMS_CLOSE_AT.getTime();
}

/** The sentence the claim page and the article show about it. */
export function seedsClaimsWindowText(now: Date = new Date()): string {
  return seedsClaimsClosed(now)
    ? `Claims closed on ${SEEDS_CLAIMS_LAST_DAY}.`
    : `Claims are open until ${SEEDS_CLAIMS_LAST_DAY}.`;
}

export const SEEDS_EVIDENCE_MAX_FILES = 6;
export const SEEDS_EVIDENCE_MAX_FILE_MB = 10;
export const SEEDS_EVIDENCE_MAX_LINKS = 10;
/** The formats server/storage.ts accepts, as a file input's `accept`. */
export const SEEDS_EVIDENCE_ACCEPT = ".jpg,.jpeg,.png,.webp,.gif,.pdf";

/** Far above every purchase on record together ($845,427). Catches a slipped digit. */
export const SEEDS_CLAIM_MAX_USD = 1_000_000;

export const SEEDS_ACCOUNT_PATTERN = /^[a-z0-9.]{1,12}$/;

/** The public page for one SEEDS (Telos) account: balances and every transfer. */
export function telosAccountUrl(account: string): string {
  return `https://explorer.telos.net/account/${encodeURIComponent(account.trim())}`;
}

/** An http(s) link. Anything else must never become an href in the admin tab. */
export function isEvidenceLink(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/** Pull the links out of what somebody typed or pasted, one per line or in a sentence. */
export function extractEvidenceLinks(text: string): string[] {
  const found = (text.match(/https?:\/\/[^\s<>"']+/gi) ?? [])
    .map((link) => link.replace(/[.,;:!?)\]]+$/, ""))
    .filter(isEvidenceLink);
  return [...new Set(found)];
}

/**
 * `evidenceUrls` is stored as a JSON array of URL strings. Older rows and
 * failed writes may hold a bare URL or an array of `{ url }` objects. Only
 * http(s) links and site paths come back.
 */
export function parseEvidenceUrls(raw: string | null | undefined): string[] {
  if (raw == null) return [];
  const trimmed = String(raw).trim();
  if (!trimmed) return [];

  const usable = (s: string) => isEvidenceLink(s) || /^\/(?!\/)/.test(s);
  const fromValue = (value: unknown): string[] => {
    if (typeof value === "string") {
      const s = value.trim();
      return usable(s) ? [s] : [];
    }
    if (Array.isArray(value)) return value.flatMap((item) => fromValue(item));
    if (value && typeof value === "object" && "url" in value) {
      return fromValue((value as { url: unknown }).url);
    }
    return [];
  };

  try {
    return fromValue(JSON.parse(trimmed));
  } catch {
    return fromValue(trimmed);
  }
}
