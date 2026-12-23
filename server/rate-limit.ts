/**
 * Rate limits that run inside a procedure: forms, conversations, offers and
 * sign-in links. Every one counts through checkKeyedLimit below. Redis holds
 * the counts when it is connected, this process when it is not.
 */
import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import type { TrpcContext } from "./_core/context";
import { redisKeyedLimit, isCacheAvailable } from "./cache";
import { clientIp } from "./_core/client-ip";
import { OFFER_LIMIT } from "../shared/crowdpoolCopy";

// Configuration
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15-minute sliding window
const MAX_SUBMISSIONS_PER_WINDOW = 7;

/**
 * Per-action limits. The default of 7 per 15 minutes fits one-shot form
 * submissions, but a conversation is many small turns: the Gardener's land
 * application runs 15 to 30 turns, the First Mate's intake about 10, and a
 * talk with an Elder has no fixed length. Without these overrides every
 * conversational character died mid-sentence at turn 8. Caps stay tight
 * enough to stop scripted abuse (a human turn takes 10+ seconds anyway).
 */
const ACTION_LIMITS: Record<string, number> = {
  companion_turn: 60,        // one full application conversation, with room to wander
  companion_transcribe: 60,  // one STT call per spoken answer tracks turn volume
  companion_tts: 120,        // one hosted synthesis per spoken reply; capped text + server cache bound the spend
  design_companion: 60,      // crowdpool campaign design coaching is many small turns

  elder_chat: 40,
  ship_concierge_chat: 40,
  ship_shipwright: 20,
  // The Galley remixer is high-frequency: a market haul is many items logged in a
  // row, and remixing, rolling, and asking the Cook are the whole point. The
  // one-shot default of 7 would block a crew mid-haul. Caps stay tight enough to
  // stop scripted abuse.
  ship_galley_item: 60,   // logging a full market haul, one item at a time
  ship_galley_remix: 60,  // remix + Roll the Tide, tapped repeatedly
  ship_galley_cook: 30,   // LLM-backed, so a touch tighter
  ship_galley_haul: 15,
  ship_galley_publish: 15,

  // Funding application engine. Each run is one complex-tier LLM call, so the
  // cap bounds spend and stops an accidental regenerate loop. Admin-only and
  // deliberate work, so 10 per 15 minutes is well above a real working session.
  funding_generate: 10,

  // Cooperative interest form (public, no account). One submission per
  // person is the norm; a few retries cover typos without letting a script
  // fill the table.
  coop_interest: 5,
  // Letter of intent to the cooperative treasury (ADR-78). Same shape as the
  // interest form: one letter per person, a few retries for typos.
  letter_of_intent: 5,

  // Offer status links (build spec 2026-09-27, section 10.2). Anyone holding
  // a link can open it, so reads get room for a few reloads across devices
  // and writes (withdraw, a note to the stewards) stay tight. A note is also
  // capped at 5 per offer per 24 hours, counted in the database.
  offer_status_view: 60,
  offer_status_write: 10,

  // A steward adding a campaign's ways to give: up to two for each partner,
  // usually in one sitting, with a wrong link or two along the way. Seven was
  // the form number, and ran out half way through.
  campaign_money_route: 30,
};

function maxForAction(action: string): number {
  return ACTION_LIMITS[action] ?? MAX_SUBMISSIONS_PER_WINDOW;
}

// ── Counting in this process, when Redis is not connected ────────────────────
interface RateLimitEntry {
  timestamps: number[];
  /** The window this entry counts over, so the sweep keeps longer windows whole. */
  windowMs: number;
}
const memoryStore = new Map<string, RateLimitEntry>();

// Clean up every 10 minutes
const sweep = setInterval(() => {
  const now = Date.now();
  Array.from(memoryStore.entries()).forEach(([key, entry]) => {
    entry.timestamps = entry.timestamps.filter(
      (ts: number) => now - ts < entry.windowMs
    );
    if (entry.timestamps.length === 0) {
      memoryStore.delete(key);
    }
  });
}, 10 * 60 * 1000);
sweep.unref?.();

function memoryRateLimit(
  key: string,
  max: number,
  windowMs: number
): { allowed: boolean; count: number; resetAt: number } {
  const now = Date.now();
  let entry = memoryStore.get(key);
  if (!entry) {
    entry = { timestamps: [], windowMs };
    memoryStore.set(key, entry);
  }
  entry.windowMs = windowMs;

  entry.timestamps = entry.timestamps.filter(
    (ts) => now - ts < windowMs
  );

  const count = entry.timestamps.length;
  const allowed = count < max;
  const oldestTs = entry.timestamps[0] ?? now;
  const resetAt = oldestTs + windowMs;

  if (allowed) {
    entry.timestamps.push(now);
  }

  return { allowed, count: allowed ? count + 1 : count, resetAt };
}

// ── IP extraction ─────────────────────────────────────────────────────────────
/**
 * The caller's address as Railway reports it (server/_core/client-ip.ts
 * explains why req.ip is a shared proxy address in production). Every limiter
 * and failure blocker reads the same helper.
 */
export function getClientIp(req: TrpcContext["req"]): string {
  return clientIp(req);
}

// ── What the person reads ─────────────────────────────────────────────────────
/** Whole minutes until one more would pass, never less than 1. */
function minutesUntil(retryAfterMs: number): number {
  return Math.max(1, Math.ceil(retryAfterMs / 60_000));
}

/**
 * The sentence for someone who is asked to wait: by checkRateLimit below, by
 * the table in server/_core/procedure-limits.ts and by rateLimited in
 * server/_core/trpc.ts. "N minutes" stays in it: the site's toast takes the
 * wait from it (client/src/main.tsx). Signed out, the count belongs to a
 * connection that others may share, so the words name the connection.
 */
export function waitMessage(signedIn: boolean, retryAfterMs: number): string {
  const minutes = minutesUntil(retryAfterMs);
  const wait = `Please try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`;
  return signedIn
    ? `That was a lot in a short time. ${wait}`
    : `We've had a lot of these from your connection just now. ${wait}`;
}

// ── Public API ────────────────────────────────────────────────────────────────
/**
 * Count one try at `action`, and throw TOO_MANY_REQUESTS when it is over its
 * number for 15 minutes.
 *
 * Signed in, it counts for the account, so people who share a Wi-Fi never
 * share a count. Signed out, it counts for the connection. A refused try does
 * not count, so trying again never makes the wait longer.
 */
export async function checkRateLimit(
  ctx: TrpcContext,
  action: string = "form_submission"
): Promise<void> {
  const accountId = ctx.user?.id;
  const signedIn = accountId != null;
  const who = signedIn ? `u:${accountId}` : `ip:${getClientIp(ctx.req)}`;
  const { allowed, retryAfterMs } = await checkKeyedLimit(`ratelimit:${who}:${action}`, maxForAction(action), RATE_LIMIT_WINDOW_MS);

  if (!allowed) {
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: waitMessage(signedIn, retryAfterMs) });
  }
}

/**
 * A sliding-window limit on any key (Redis when connected, else this process).
 *
 * The key says who or what is counted: an account, a connection, or the inbox
 * a sign-in link goes to (server/_core/oauth.ts, 3 per 15 minutes). It lands
 * in Redis, so an email address goes in as a SHA-256, never as itself.
 *
 * Only requests it lets through are counted, on both paths. Anyone can ask
 * for someone else's address, so a refused request must never push the
 * window forward, or a stranger could keep an address locked out of sign-in
 * for good.
 *
 * retryAfterMs is how long until one more request would pass: until the
 * oldest counted request leaves the window. Never throws.
 */
export async function checkKeyedLimit(
  key: string,
  max: number,
  windowMs: number
): Promise<{ allowed: boolean; retryAfterMs: number }> {
  const { allowed, resetAt } = isCacheAvailable()
    ? await redisKeyedLimit(key, max, windowMs)
    : memoryRateLimit(key, max, windowMs);
  return { allowed, retryAfterMs: allowed ? 0 : Math.max(0, resetAt - Date.now()) };
}

/**
 * Offer limits (C6): a household or a market stall shares one connection.
 *
 * Offers used to share the one-shot form limit, 7 per 15 minutes per
 * connection, so the eighth person at a market stall was told to contact us
 * directly. Now a signed-in person counts on their own account, and on a
 * shared connection each email gets 7 inside a roomier 40 for the whole
 * connection (build spec 2026-10-01, section 8.2).
 */
export const OFFER_LIMITS = {
  windowMs: 15 * 60 * 1000,
  perAccount: 20,              // signed in: counted per account
  perConnection: 40,           // signed out: everyone on one connection together
  perConnectionAndEmail: 7,    // signed out: one person on that connection
} as const;

/**
 * The inbox an address lands in, for counting offers only: trimmed and
 * lowercased, a "+tag" dropped, and the dots in a Gmail address dropped
 * (googlemail.com is the same inbox). Without it, name+1@, name+2@ and
 * n.ame@gmail.com each got a fresh 7 on one connection.
 *
 * The same rule as canonicalInboxForLimit in server/_core/oauth.ts, which
 * counts sign-in links (OWASP-TOP10.md A07, review 2026-09-28). oauth.ts
 * imports this module, so importing it back here would make a cycle through
 * the database layer; server/offer-limit.test.ts checks the two agree.
 */
export function offerInboxForLimit(email: string): string {
  const lower = email.trim().toLowerCase();
  const at = lower.lastIndexOf("@");
  if (at <= 0 || at === lower.length - 1) return lower;
  let local = lower.slice(0, at);
  let domain = lower.slice(at + 1);
  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") local = local.replace(/\./g, "") || local;
  return `${local}@${domain}`;
}

/**
 * Throws TOO_MANY_REQUESTS with OFFER_LIMIT copy. Keys hold an account id,
 * an IP and a SHA-256 of the email's inbox (offerInboxForLimit), never the
 * email itself. checkKeyedLimit counts only what it lets through and fails
 * open on a Redis error, as the email-link limit does.
 *
 * Signed out, the person's own key is checked before the connection's. An
 * offer the person's 7 refuses stops there, so it never uses up the 40 that
 * everyone on the connection shares: one person tapping Send again and
 * again, or one script, cannot lock a household out. The other way round,
 * an offer refused because the connection is full has already counted on
 * that person's own key, which only that person on that connection pays.
 */
export async function checkOfferLimit(ctx: TrpcContext, email: string): Promise<void> {
  const { windowMs } = OFFER_LIMITS;
  const refuse = (retryAfterMs: number, copy: (m: number) => string) =>
    new TRPCError({ code: "TOO_MANY_REQUESTS", message: copy(minutesUntil(retryAfterMs)) });

  const accountId = ctx.user?.id;
  if (accountId != null) {
    const account = await checkKeyedLimit(`offer:acct:${accountId}`, OFFER_LIMITS.perAccount, windowMs);
    if (!account.allowed) throw refuse(account.retryAfterMs, OFFER_LIMIT.account);
    return;
  }

  const ip = getClientIp(ctx.req);
  const emailHash = createHash("sha256").update(offerInboxForLimit(email)).digest("hex").slice(0, 32);
  const person = await checkKeyedLimit(`offer:ipmail:${ip}:${emailHash}`, OFFER_LIMITS.perConnectionAndEmail, windowMs);
  if (!person.allowed) throw refuse(person.retryAfterMs, OFFER_LIMIT.connection);
  const connection = await checkKeyedLimit(`offer:ip:${ip}`, OFFER_LIMITS.perConnection, windowMs);
  if (!connection.allowed) throw refuse(connection.retryAfterMs, OFFER_LIMIT.connection);
}

/** Tests only: forget every count kept in this process. */
export function __resetKeyedLimitsForTests(): void {
  memoryStore.clear();
}

/**
 * Get rate limit stats for monitoring (admin use).
 * Returns in-memory stats only. Redis stats should be read from Redis directly.
 */
export function getRateLimitStats(): {
  backend: "redis" | "memory";
  totalTrackedIPs: number;
  entries: Array<{ key: string; count: number; oldestSubmission: Date }>;
} {
  const now = Date.now();
  const entries: Array<{
    key: string;
    count: number;
    oldestSubmission: Date;
  }> = [];

  for (const [key, entry] of Array.from(memoryStore.entries())) {
    const active = entry.timestamps.filter(
      (ts: number) => now - ts < entry.windowMs
    );
    if (active.length > 0) {
      entries.push({
        key,
        count: active.length,
        oldestSubmission: new Date(active[0]),
      });
    }
  }

  return {
    backend: isCacheAvailable() ? "redis" : "memory",
    totalTrackedIPs: entries.length,
    entries,
  };
}
