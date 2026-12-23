/**
 * How linking a GitHub account went, on the way back to the profile's tasks.
 *
 * The server sends a short code (server/_core/oauth.ts) and the tab picks the
 * words here (ProfileCallTasksTab). Codes travel, words never do, as in
 * signInProblem.ts: nothing read from an address is shown.
 *
 * The parameter is "github". Until 2026-12-23 every answer but "linked" came in
 * "error", which App.tsx takes out of the address before the tab has loaded.
 */
export const GITHUB_LINK_PARAM = "github";

/**
 * Whether the profile offers to link GitHub. Linking can finish since
 * 2026-12-23 (/api/oauth/github/callback). It stays off until somebody has done
 * it once for real, because a linked account is paid for merged work: sign in
 * and open /api/oauth/github/link. Then turn this on, and the button is back.
 */
export const GITHUB_LINKING_WORKS: boolean = false;

/** Linked, stopped by the person themselves, or something to put right. */
type Mood = "linked" | "stopped" | "problem";

/**
 * Each says how it went and stops there: while the profile shows no button,
 * another try starts from an address and not from here.
 */
const ANSWERS = {
  linked: { mood: "linked", text: "GitHub linked." },
  /** GitHub sent them back without a code: they pressed Cancel. */
  no_code: { mood: "stopped", text: "GitHub isn't linked. Nothing on your profile changed." },
  busy: { mood: "problem", text: "There were a lot of tries from your connection just now, so GitHub isn't linked." },
  not_configured: { mood: "problem", text: "Linking GitHub isn't set up yet." },
  bad_state: { mood: "problem", text: "Linking GitHub ran out of time, so it isn't linked." },
  /** The profile's tasks only show to someone signed in, so it can't just say to sign in. */
  auth_required: {
    mood: "problem",
    text: "GitHub isn't linked, because we couldn't see that you were signed in. Nothing on your profile changed.",
  },
  already_linked: { mood: "problem", text: "That GitHub account is already linked to another profile." },
  no_profile: { mood: "problem", text: "GitHub isn't linked, because there was no player profile to link it to. Please try again." },
  other_account: { mood: "problem", text: "GitHub isn't linked, because you came back signed in to a different account than the one you started from." },
  /** Everything else, and any code this map doesn't know. */
  failed: { mood: "problem", text: "Something went wrong on our side, and GitHub isn't linked." },
} as const satisfies Record<string, { mood: Mood; text: string }>;

export type GithubLinkCode = keyof typeof ANSWERS;
export const GITHUB_LINK_CODES = Object.keys(ANSWERS) as readonly GithubLinkCode[];

/** The address that says how it went. */
export function githubLinkPath(code: GithubLinkCode): string {
  return `/profile?tab=tasks&${GITHUB_LINK_PARAM}=${code}`;
}

/** What to say, from a page's query string, or null when it isn't about GitHub. */
export function readGithubLink(search: string): { mood: Mood; text: string } | null {
  const params = new URLSearchParams(search);
  // error=github_<code> is how these addresses were written before.
  const raw = params.get(GITHUB_LINK_PARAM) || /^github_(.*)$/.exec(params.get("error") ?? "")?.[1];
  if (!raw) return null;
  return ANSWERS[GITHUB_LINK_CODES.find((known) => known === raw) ?? "failed"];
}
