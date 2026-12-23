/**
 * What /sign-in says when a sign-in didn't work.
 *
 * The server sends the person to /sign-in with a short code and the place they
 * were going (server/_core/oauth.ts). The page picks the sentence here. Codes
 * travel, words never do: anyone can write anything in an address, so nothing
 * read from it is ever shown, and a code this map doesn't know gets the general
 * sentence.
 *
 * The parameter is "problem". It can't be "error" or "auth_failed": App.tsx
 * takes both out of the address before any page reads them.
 */
import { TOO_MANY_REQUESTS } from "./const";
import { normalizeReturnTo } from "./oauthReturnTo";

export const SIGN_IN_PROBLEM_PARAM = "problem";

/** How long one sign-in stays good, for the Google and Apple round trip and for an emailed link. */
export const SIGN_IN_LASTS_MINUTES = 15;

/**
 * Sign-in tries from one connection are counted over ten minutes. A hall of
 * people on one Wi-Fi is one connection, and they all press the button at
 * once: a count by the minute stopped the eleventh person (Rye, 2026-12-23,
 * for Davos).
 */
export const SIGN_IN_TRIES_WINDOW_MS = 10 * 60 * 1000;
/** Links by email that one connection can ask for in that time. Each inbox still gets 3 in 15 minutes. */
export const EMAIL_LINKS_PER_CONNECTION = 100;
/** Google, or Apple, sign-ins that one connection can start in that time. */
export const SIGN_IN_STARTS_PER_CONNECTION = 200;

const TEXT = {
  /** They pressed Cancel. A choice, so it only shows the ways in again. */
  cancelled: "You're not signed in yet. Pick a way whenever you're ready.",
  /** The Google or Apple round trip outlived its state. */
  expired: `That sign-in ran out of time. Each one lasts ${SIGN_IN_LASTS_MINUTES} minutes, so please start again.`,
  /** An emailed link that was used, ran out, was replaced by a newer one, or arrived cut short. */
  link: `That sign-in link has stopped working. A link opens once, within ${SIGN_IN_LASTS_MINUTES} minutes, and a newer one replaces it. Enter your email for a fresh one, or use Google.`,
  /** More tries from one connection than ten minutes allow. The emailed link is counted apart. */
  busy: "There were a lot of sign-ins from your connection just now. Please try Google again in a few minutes, or get a link by email now.",
  /** Everything else, and any code this map doesn't know. */
  trouble: "Something went wrong on our side, and that sign-in didn't finish. Please try again, or pick the other way.",
} as const;

export type SignInProblemCode = keyof typeof TEXT;
export const SIGN_IN_PROBLEM_CODES = Object.keys(TEXT) as readonly SignInProblemCode[];

export type SignInProblem = {
  code: SignInProblemCode;
  text: string;
  /** True when nothing went wrong, so the page doesn't make anything of it. */
  calm: boolean;
};

/** The problem named in a page's query string, or null when there is none. */
export function readSignInProblem(search: string): SignInProblem | null {
  const raw = new URLSearchParams(search).get(SIGN_IN_PROBLEM_PARAM);
  if (!raw) return null;
  const code = SIGN_IN_PROBLEM_CODES.find((known) => known === raw) ?? "trouble";
  return { code, text: TEXT[code], calm: code === "cancelled" };
}

/**
 * The page a returnTo leads to: itself or, when the sign-in began on /sign-in
 * (in any letter case, as the router reads it), the page named under that. Null
 * when there is none, and then nobody is told that a place was kept for them.
 */
export function placeAfterSignIn(returnTo: string | null): string | null {
  let place = normalizeReturnTo(returnTo);
  // Each round is shorter than the last (MAX_RETURN_TO_LENGTH), so it ends.
  while (place) {
    const url = new URL(place, "https://sign-in.invalid");
    if (!/^\/sign-in\/?$/i.test(url.pathname)) return place;
    place = normalizeReturnTo(url.searchParams.get("returnTo"));
  }
  return null;
}

/** The address that shows a problem, with the place the person was going kept in it. */
export function signInProblemPath(code: SignInProblemCode, returnTo: string | null): string {
  const params = new URLSearchParams({ [SIGN_IN_PROBLEM_PARAM]: code });
  const place = placeAfterSignIn(returnTo);
  const path = `/sign-in?${params}`;
  return place ? `${path}&returnTo=${encodeURIComponent(place)}` : path;
}

/** A wait in words, from the seconds in a Retry-After header. */
function waitInWords(retryAfter: string | null): string {
  const seconds = Number(retryAfter);
  if (!(seconds > 0)) return "a few minutes";
  if (seconds <= 50) return `about ${Math.ceil(seconds / 10) * 10} seconds`;
  return seconds <= 60 ? "a minute" : `about ${Math.ceil(seconds / 60)} minutes`;
}

/**
 * What a sign-in dialog says when the emailed link wasn't sent. The server's
 * own sentence when it wrote one for the person (one inbox has had its links
 * for now). When it was the connection that asked too often: how long to wait,
 * and it offers Google where Google works. Null when the answer holds nothing to
 * say.
 */
export function emailLinkRefusal(
  answer: { status: number; retryAfter: string | null; error: unknown },
  google: boolean,
): string | null {
  if (typeof answer.error === "string" && answer.error && answer.error !== TOO_MANY_REQUESTS) return answer.error;
  if (answer.status !== 429) return null;
  const wait = `A lot of sign-in links were asked for from your connection just now. Please wait ${waitInWords(answer.retryAfter)} and try again`;
  return google ? `${wait}, or use Google now.` : `${wait}.`;
}
