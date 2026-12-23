/**
 * United Planet's private links on the client: a Council invitation
 * (/council-invitation#<token>) and a Quest Partner's page (/partner#<token>).
 *
 * The same handling as the offer status link (offerStatusToken.ts): the token
 * rides in the fragment, which no server or Referer ever sees, and
 * captureUpPrivateLink() runs at the top of App.tsx to take it out of the
 * address bar before Sentry or analytics load.
 *
 * Both stay in this tab. Accepting a Council invitation needs a sign-in, and
 * the email sign-in link opens a new tab, so carryUpPrivateLink() leaves one
 * copy in localStorage when someone goes to sign in. The next tab to open the
 * page takes that copy, and it lapses after an hour, so a shared device never
 * shows one person's invitation to the next (found on the personal
 * invitations, 2026-12-22).
 */

import { UP_PATH_BASE } from "@shared/upRoutes";

export type UpPrivatePage = "council" | "partner";

const PAGES: Record<UpPrivatePage, { path: string; key: string }> = {
  council: { path: "/council-invitation", key: "up-council-link" },
  partner: { path: "/partner", key: "up-partner-link" },
};

/** Long enough to find the sign-in email, short enough for a borrowed tablet. */
const CARRY_MS = 60 * 60 * 1000;

/** Anything longer than this is not a token; it is dropped, never stored. */
const MAX_TOKEN_CHARS = 100;

const memory: Partial<Record<UpPrivatePage, string>> = {};

/** The copy left for a sign-in, taken once. Anything stale or unreadable is dropped. */
function takeCarried(page: UpPrivatePage): string | null {
  const raw = window.localStorage.getItem(PAGES[page].key);
  if (!raw) return null;
  window.localStorage.removeItem(PAGES[page].key);
  try {
    const { token, at } = JSON.parse(raw) as { token?: unknown; at?: unknown };
    const age = typeof at === "number" ? Date.now() - at : -1;
    return typeof token === "string" && age >= 0 && age < CARRY_MS ? token : null;
  } catch {
    return null;
  }
}

export function readUpPrivateLink(page: UpPrivatePage): string | null {
  if (memory[page]) return memory[page]!;
  try {
    const own = window.sessionStorage.getItem(PAGES[page].key);
    const found = own ?? takeCarried(page);
    if (found) {
      memory[page] = found;
      if (!own) window.sessionStorage.setItem(PAGES[page].key, found);
    }
    return found;
  } catch {
    return memory[page] ?? null;
  }
}

/** Call as someone goes to sign in: the email link comes back in another tab. */
export function carryUpPrivateLink(page: UpPrivatePage): void {
  const token = memory[page];
  if (!token) return;
  try {
    window.localStorage.setItem(PAGES[page].key, JSON.stringify({ token, at: Date.now() }));
  } catch {
    /* the link they were sent still works */
  }
}

export function forgetUpPrivateLink(page: UpPrivatePage): void {
  delete memory[page];
  for (const store of ["sessionStorage", "localStorage"] as const) {
    try {
      window[store].removeItem(PAGES[page].key);
    } catch {
      /* nothing to clear */
    }
  }
}

/**
 * A second link opened in a tab already on the page changes only the
 * fragment, which loads nothing: take it, then start the page again with it.
 */
export function watchUpPrivateLinks(): void {
  window.addEventListener("hashchange", () => {
    if (captureUpPrivateLink()) window.location.reload();
  });
}

/** On either page with a fragment: keep it as this page's token and clear it from the address. */
export function captureUpPrivateLink(loc: Location | undefined = typeof window !== "undefined" ? window.location : undefined): UpPrivatePage | null {
  if (!loc) return null;
  const path = (loc.pathname.startsWith(`${UP_PATH_BASE}/`) ? loc.pathname.slice(UP_PATH_BASE.length) : loc.pathname).replace(/\/$/, "");
  const page = (Object.keys(PAGES) as UpPrivatePage[]).find((p) => PAGES[p].path === path);
  if (!page) return null;
  const raw = (loc.hash || "").replace(/^#/, "").trim();
  if (!raw) return null;
  try {
    window.history.replaceState(null, "", loc.pathname);
  } catch {
    /* an old browser keeps the fragment; the page still works */
  }
  if (raw.length > MAX_TOKEN_CHARS) return null;
  forgetUpPrivateLink(page);
  memory[page] = raw;
  try {
    window.sessionStorage.setItem(PAGES[page].key, raw);
  } catch {
    /* memory is enough for this visit */
  }
  return page;
}
