/** Where a personal invitation code waits until its visitor signs in (ADR-81). */
export const UP_JOIN_KEY = "up:join-code";

/**
 * Where an invitation token waits while its visitor signs in. Sign-in then
 * returns to /passport and the app accepts it there, so the token never rides
 * in the OAuth state or the email-link row (security review, 2026-12-16).
 */
export const UP_INVITE_KEY = "up:invite-token";
