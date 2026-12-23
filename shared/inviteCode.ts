/**
 * The code on a personal invite link, ?ref=MTI: the inviter's account id in
 * base64 without its padding.
 *
 * It is not a secret. Anyone can work out anyone's code. That is fine while an
 * invite only adds to a count; sign the code before an invite ever pays.
 *
 * ?ref= carries other things too: a handle on /ship/book?ref=willow, a network
 * game's id on ?ref=amora (shared/foundationCredit.ts). They decode to null, so
 * nothing mistakes them for an invite. A real code always starts with M, N or O,
 * and handles and game ids are lowercase, so the two can't collide.
 */

/** users.id is a signed INT. */
const MAX_USER_ID = 2_147_483_647;

export function encodeInviteCode(userId: number): string {
  return btoa(String(userId)).replace(/=+$/, "");
}

/** The inviter's account id, or null for anything encodeInviteCode would not have made. */
export function decodeInviteCode(code: string | null | undefined): number | null {
  if (!code) return null;
  let text: string;
  try {
    text = atob(code);
  } catch {
    return null;
  }
  if (!/^[1-9]\d{0,9}$/.test(text)) return null;
  const id = Number(text);
  return id <= MAX_USER_ID && encodeInviteCode(id) === code ? id : null;
}
