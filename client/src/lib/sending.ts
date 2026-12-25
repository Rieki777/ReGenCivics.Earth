/** Sending words that must neither get lost nor go out twice, for the message box (pages/Messages.tsx). */
import { registerUnsentWords } from "@/lib/unsentWords";

/** What stays in the box once `sent` has arrived: anything typed while it was on its way. */
export function leftToSend(now: string, sent: string): string {
  const text = now.trimStart(), said = sent.trim();
  return text.startsWith(said) ? text.slice(said.length).trimStart() : now;
}

/** What to say when a message got no good answer. Without `code` no answer came at all, and the message may have arrived. */
export function sendTrouble(code: string | undefined, message: string): string {
  if (!code) return "The connection dropped before we heard back. If your message isn't above in a moment, send it again.";
  // Written for them: a mute, a ban, a pause between messages.
  if (code === "TOO_MANY_REQUESTS" || code === "FORBIDDEN" || code === "BAD_REQUEST") return message;
  return "That didn't send. Your words are still here, so you can try again.";
}

/** One conversation's box: its words, whether a message is on its way, and how the last one fared. */
export type Draft = { text: string; onItsWay: boolean; outcome: { words: string; failed: boolean } | null };
const NOTHING: Draft = { text: "", onItsWay: false, outcome: null };
const kept = new Map<string, Draft>();
const listening = new Map<string, Set<() => void>>();

/**
 * What somebody is writing, by member and conversation. It outlives the box:
 * stepping back to the inbox, looking at somebody else or turning the phone
 * takes the box off the page, and took half a letter with it (2026-12-23).
 */
export const drafts = {
  of: (key: string): Draft => kept.get(key) ?? NOTHING,
  set(key: string, change: Partial<Draft>) {
    const next = { ...drafts.of(key), ...change };
    if (next.text || next.onItsWay || next.outcome) kept.set(key, next);
    else kept.delete(key);
    listening.get(key)?.forEach((tell) => tell());
  },
  subscribe(key: string, tell: () => void) {
    const tells = listening.get(key) ?? new Set();
    listening.set(key, tells.add(tell));
    return () => {
      tells.delete(tell);
      if (!tells.size) listening.delete(key);
    };
  },
  /** Whether that conversation's box is on the page, to say how a message fared. */
  isOpen: (key: string) => listening.has(key),
};
// A new version of the site waits for them, like for any other unsent words.
registerUnsentWords(() => [...kept.values()].some((draft) => draft.text.trim() !== "" || draft.onItsWay));
