/**
 * What the server never sends to Sentry (security review 2026-12-22).
 *
 * Sentry's Node SDK attaches the request body to an error, and Drizzle puts a
 * failed query's values in the error's own message. Both can hold a bearer
 * credential or someone's private words:
 * - a session board's guest key (claimGuest, answer, checkIn, whoami, ...);
 * - a private link's token (offer status, United Planet's Council invitations
 *   and Partner pages), which stays valid after the error;
 * - notes, emails and game transcripts written to the database.
 */

const SECRET_IN_BODY = /voterKey|\btoken\b/i;
/** Routers whose bodies are private words even without a token. */
const PRIVATE_ROUTES = /\b(?:up(?:Council|Archive)|messages|moderation)\./;

type ServerEvent = {
  request?: { data?: unknown; url?: string };
  exception?: { values?: { value?: string }[] };
};

export function scrubServerEvent<E extends ServerEvent>(event: E): E {
  const data = event.request?.data;
  if (data != null && event.request) {
    let text = "token"; // can't read it, so don't send it
    try {
      text = typeof data === "string" ? data : (JSON.stringify(data) ?? "");
    } catch {
      /* keep the refusal */
    }
    if (SECRET_IN_BODY.test(text) || PRIVATE_ROUTES.test(event.request.url ?? "")) event.request.data = "[removed: private]";
  }
  for (const e of event.exception?.values ?? []) {
    // "Failed query: update ... where id = ?\nparams: <every value>"
    if (typeof e.value === "string") e.value = e.value.replace(/\nparams:[\s\S]*$/, "\nparams: [removed]");
  }
  return event;
}
