/**
 * useReferralCapture - Notices a personal invite link, ?ref=MTI&src=..&ctx=..
 *
 * Reports the visit once per tab, remembers whose link it was until the visitor
 * signs in, and takes the code out of the address bar. A visit the server
 * turned away stays in the browser and is sent again, from this page or from
 * the next one the visitor opens.
 *
 * Only a real invite code gets any of that. ?ref= also carries a handle on
 * /ship/book and a game id on network credit links, and the page they open
 * reads them itself. This hook runs before a lazy page loads, so taking those
 * out of the address lost the credit on every ship link.
 */
import { useEffect } from "react";
import { unpressed } from "@/lib/pressFailed";
import { askAgainLater } from "@/lib/requestErrors";
import { trpc } from "@/lib/trpc";
import { decodeInviteCode } from "@shared/inviteCode";

/**
 * Kept in localStorage because the sign-in email opens a new tab, and a new tab
 * starts with an empty sessionStorage: nobody who joined by email was counted.
 * It holds the code and the time, nothing about the visitor.
 */
const INVITE_KEY = "regen-invite";
/** The visits the server turned away: each link's labels, the page and the time. */
const VISITS_KEY = "regen-invite-visits";
/** The same 30 days server/routes/sharing.ts gives a visit. */
const INVITE_LASTS_MS = 30 * 24 * 60 * 60 * 1000;

type Visit = { ref: string; source?: string; context?: string; landingUrl?: string };
type Waiting = Visit & { at: number };

/** Null when nothing is kept, or the browser blocks storage. */
function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

/** False when the browser blocks storage. The visit still counts. */
function write(key: string, value: unknown): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const fresh = (kept: { ref?: unknown; at?: unknown } | null) =>
  typeof kept?.ref === "string" && typeof kept.at === "number" && Date.now() - kept.at <= INVITE_LASTS_MS;

/** The code from the last invite link opened in this browser, or null. */
export function recallInvite(): string | null {
  const invite = read(INVITE_KEY) as Waiting | null;
  if (invite && fresh(invite)) return invite.ref;
  write(INVITE_KEY, null);
  return null;
}

export function forgetInvite() {
  write(INVITE_KEY, null);
}

/** One visit for each link, the newest 30 days of them. */
function waitingVisits(): Waiting[] {
  const kept = read(VISITS_KEY);
  return Array.isArray(kept) ? (kept as Waiting[]).filter(fresh) : [];
}

const keepWaiting = (visits: Waiting[]) => write(VISITS_KEY, visits.length ? visits : null);

/** Nothing more to send for this link. A visit through another one stays. */
const forgetVisit = (ref: string) => { keepWaiting(waitingVisits().filter((v) => v.ref !== ref)); };

/** Kept for the next page, from the day it was made: turned away again, it gets no more time. */
const keepVisit = (visit: Visit): boolean => {
  const others = waitingVisits();
  const at = others.find((v) => v.ref === visit.ref)?.at ?? Date.now();
  return keepWaiting([...others.filter((v) => v.ref !== visit.ref), { ...visit, at }]);
};

const seenKey = (ref: string) => `regen_ref_${ref}`;

/** True once a visit from this tab is written. */
function seenInThisTab(ref: string): boolean {
  try {
    return sessionStorage.getItem(seenKey(ref)) !== null;
  } catch {
    return false; // can't tell, so count it
  }
}

function markSeen(ref: string) {
  try {
    sessionStorage.setItem(seenKey(ref), "1");
  } catch { /* storage is blocked */ }
}

export function useReferralCapture() {
  // Unpressed, so main.tsx never shows a visitor a "slow down" toast
  // about a count they know nothing of.
  const { mutateAsync: record } = trpc.sharing.recordReferral.useMutation(unpressed);

  useEffect(() => {
    /**
     * Sends a visit. Asked to wait, it goes again after 1 minute, then 2, then
     * 4, while the page is open: a sign-up only counts when its visit was
     * written first. Any other error waits for the next page.
     */
    const report = async (visit: Visit) => {
      for (let refusals = 0; ; refusals++) {
        try {
          await record(visit);
          markSeen(visit.ref);
          return forgetVisit(visit.ref);
        } catch (failure) {
          const code = (failure as { data?: { code?: string } | null }).data?.code;
          // No answer came back, so it may be written. Sent again, it could count twice.
          if (!code) return forgetVisit(visit.ref);
          const kept = keepVisit(visit);
          if (code !== "TOO_MANY_REQUESTS") return;
          await new Promise((resolve) => setTimeout(resolve, askAgainLater.retryDelay(refusals)));
          // Another tab got it through in the meantime.
          if (kept && !waitingVisits().some((v) => v.ref === visit.ref)) return;
        }
      }
    };

    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref");
    const invited = ref !== null && decodeInviteCode(ref) !== null;
    if (invited) write(INVITE_KEY, { ref, at: Date.now() });

    const isNew = invited && !seenInThisTab(ref);
    // Anything past its 30 days goes here, with no visit left to send for it.
    const waiting = waitingVisits();
    keepWaiting(waiting);
    for (const { at: _at, ...visit } of waiting) if (!isNew || visit.ref !== ref) void report(visit);
    if (isNew) {
      void report({
        ref,
        source: params.get("src")?.slice(0, 50),
        context: params.get("ctx")?.slice(0, 100),
        landingUrl: window.location.pathname.slice(0, 500),
      });
    }
    if (!invited) return;

    // Clean ref params from URL without reload. The #anchor stays: an old
    // /campaign/:id?ref=x#need-12 link lands on the project page and still
    // has to scroll to the need.
    params.delete("ref");
    params.delete("src");
    params.delete("ctx");
    const clean = params.toString();
    const newUrl = window.location.pathname + (clean ? `?${clean}` : "") + window.location.hash;
    window.history.replaceState({}, "", newUrl);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}
