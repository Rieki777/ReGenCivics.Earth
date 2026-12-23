/**
 * Pages whose first screen must reach the visitor uncovered (HUB-4, ADR-87).
 *
 * A village's shared campaign (/campaigns/village/:id) is opened from a link
 * someone was sent, and its first screen is the ask: what the village needs and
 * where it stands. On a 390x844 phone the first-visit welcome covered all of it
 * and the cookie banner covered the bottom third (the research lane's
 * screenshots of the hub, 2026-12-12). So on these pages:
 *
 *  - the first-visit welcome stays closed (App.tsx, `skipsIntroGate`);
 *  - the cookie banner waits until the visitor scrolls or a few seconds pass
 *    after they first touch the page, so it never sits over the numbers on
 *    arrival (CookieConsent.tsx). Nothing optional loads before a choice:
 *    AnalyticsLoader waits for consent either way, so waiting costs nothing.
 */
export function holdsFirstScreen(path: string): boolean {
  return /^\/campaigns\/village\/[^/]+\/?$/.test(path);
}
