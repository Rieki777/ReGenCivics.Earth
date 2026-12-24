/**
 * What somebody answered in the cookie box (CookieConsent.tsx), for everything
 * that has to follow it: "accepted", "declined" (the button says Essential
 * Only), or null while there is no answer, or it is a year old.
 */
export const COOKIE_CHOICE_KEY = "rc_cookie_consent";
const LASTS_MS = 365 * 24 * 60 * 60 * 1000;

export type CookieChoice = "accepted" | "declined" | null;

export function readCookieChoice(now = Date.now()): CookieChoice {
  try {
    const [at, answer] = (localStorage.getItem(COOKIE_CHOICE_KEY) ?? "").split(":");
    const when = parseInt(at ?? "", 10);
    if (!when || now - when > LASTS_MS) return null;
    return answer === "accepted" || answer === "declined" ? answer : null;
  } catch {
    return null;
  }
}
