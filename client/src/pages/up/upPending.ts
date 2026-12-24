/**
 * What the sign-in now under way is for: a mission or a Quest someone picked,
 * or an invitation they pressed to accept. It waits in this browser while they sign
 * in, and usePendingAfterSignIn.ts does it once they are in.
 *
 * It began with missions: pressing one while signed out forgot which it was, so
 * a new Gaian signed in and found nothing signalled (2026-12-23). Invitations
 * already waited here, with no end: on a shared tablet, whoever signed in next
 * accepted the invitation meant for the person before them, and used it up.
 * Both follow one set of rules now:
 *
 * - Kept only when someone really goes to sign in (Google pressed, or the email
 *   sent). Closing the dialog leaves nothing behind.
 * - Tied to that one sign-in. A random ticket is stored with it and rides in the
 *   return path, and nothing happens unless the two match. So the next person
 *   on a shared device doesn't get it, wherever they start their own sign-in
 *   (the hub's shares the session and knows nothing of this store). Only
 *   someone who carries on that same sign-in does.
 * - Read once, within the hour.
 * - What waits is never in the return path itself. A path that signalled by
 *   itself would let anyone hand out a link that signals for whoever opens it,
 *   and an invitation's token stays out of Google's address and the email-link
 *   row (security review, 2026-12-16). The ticket alone does nothing.
 */
export type UpPending =
  /** `quest`: the Quest whose page it was picked on, which it joins too. */
  | { kind: "mission"; slug: string; quest?: string }
  | { kind: "quest"; slug: string }
  | { kind: "invitation"; token: string };

export const UP_PENDING_KEY = "up:pending";
/** The ticket's name in the return path: /up/passport?for=... */
export const UP_TICKET_PARAM = "for";
/** Where invitations waited before 2026-12-23, with no end. Cleared on sight, never read. */
const OLD_INVITE_KEY = "up:invite-token";
const KEEP_MS = 60 * 60 * 1000;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

function asPending(value: unknown): UpPending | null {
  if (typeof value !== "object" || value === null) return null;
  const { kind, slug, quest, token } = value as Record<string, unknown>;
  const isSlug = (s: unknown): s is string => typeof s === "string" && s.length <= 120 && SLUG_RE.test(s);
  if (kind === "mission" && isSlug(slug)) return { kind, slug, ...(isSlug(quest) ? { quest } : {}) };
  if (kind === "quest" && isSlug(slug)) return { kind, slug };
  if (kind === "invitation" && typeof token === "string" && TOKEN_RE.test(token)) return { kind, token };
  return null;
}

/** A new ticket for one sign-in. */
export function newTicket(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Call this for every sign-in that starts, with what it is for and its ticket, or with nothing. */
export function rememberPending(pending?: UpPending, ticket?: string, now: number = Date.now()): void {
  try {
    localStorage.removeItem(UP_PENDING_KEY);
    localStorage.removeItem(OLD_INVITE_KEY);
    const ok = asPending(pending);
    if (ok && ticket) localStorage.setItem(UP_PENDING_KEY, JSON.stringify({ ...ok, ticket, at: now }));
  } catch {
    /* storage blocked: they can press the button again once they are in */
  }
}

/**
 * What was waiting for the sign-in that carries this ticket. Reading takes it
 * out of storage either way: someone has signed in, so nobody is coming back
 * for it.
 */
export function takePending(ticket: string | null, now: number = Date.now()): UpPending | null {
  try {
    localStorage.removeItem(OLD_INVITE_KEY);
    const raw = localStorage.getItem(UP_PENDING_KEY);
    if (!raw) return null;
    localStorage.removeItem(UP_PENDING_KEY);
    const value = JSON.parse(raw) as { at?: unknown; ticket?: unknown } | null;
    if (!ticket || value?.ticket !== ticket) return null;
    const at = value.at;
    return typeof at === "number" && now - at >= 0 && now - at <= KEEP_MS ? asPending(value) : null;
  } catch {
    return null;
  }
}
