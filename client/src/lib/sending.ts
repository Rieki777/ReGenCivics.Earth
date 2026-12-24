/** Sending words that must neither get lost nor go out twice. Pure, for the message box (pages/Messages.tsx). */

/** What stays in the box once `sent` has arrived: anything typed while it was on its way. */
export function leftToSend(now: string, sent: string): string {
  const text = now.trimStart();
  return text.startsWith(sent) ? text.slice(sent.length).trimStart() : now;
}

/** What to say when a message got no good answer. Without `code` no answer came at all, and the message may have arrived. */
export function sendTrouble(code: string | undefined, message: string): string {
  if (!code) return "The connection dropped before we heard back. If your message isn't above in a moment, send it again.";
  // Written for them: a mute, a ban, a pause between messages.
  if (code === "TOO_MANY_REQUESTS" || code === "FORBIDDEN" || code === "BAD_REQUEST") return message;
  return "That didn't send. Your words are still here, so you can try again.";
}
