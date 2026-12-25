/**
 * What somebody reads when they press something and it fails, or has to wait
 * for a signal, and the page has no words of its own for that. About 150
 * presses had none: the button went back to normal and that was all (the
 * review of 2026-12-23). main.tsx gives pressFailed to every mutation that
 * brings no onError. Two kinds bring one of these: `quietly` for a press whose
 * page answers for a failure in words of its own, or the same thing would be
 * said twice, and `unpressed` for what nobody pressed, such as counting a view.
 */
import { onlineManager, type MutationCache } from "@tanstack/react-query";
import { toast } from "sonner";
import { CANT_WRITE_MSG, NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "@shared/const";

export const NO_SIGNAL_MSG = "No signal. Keep this page open, and it goes when you're back online.";

type Failure = { message?: string; data?: { code?: string } | null } | null | undefined;

/** The sentence, or null when there is nobody to say it to (the page is on its way to signing in). */
export function pressFailedWords(failure: Failure): string | null {
  const { message = "", data } = failure ?? {};
  if (message === UNAUTHED_ERR_MSG) return null;
  if (message === NOT_ADMIN_ERR_MSG) return "Your account can't do that.";
  if (message === CANT_WRITE_MSG) return CANT_WRITE_MSG;
  if (!data) return "That didn't go through. Check your connection, then try again.";
  // Only when it says how long. A limit of another kind ("one thank-you for
  // each contribution") has its own reason, and waiting won't help.
  const minutes = data.code === "TOO_MANY_REQUESTS" ? message.match(/(\d+) minute/)?.[1] : undefined;
  if (minutes) return `The garden needs a moment to breathe. Try again in about ${minutes} minute${minutes === "1" ? "" : "s"}.`;
  // The server writes its errors for people (server/_core/error-words.ts).
  return message || "That didn't go through. Please try again.";
}

/** The page's own first words, with the reason behind them: "Your picks aren't saved yet. No answer came back. …" */
export function withReason(first: string, failure: Failure): string {
  return `${first} ${(failure?.data ? pressFailedWords(failure) : failure?.message) ?? ""}`.trim();
}

/**
 * Says it, unless the page has just said something itself: code that awaits a
 * press and catches its failure usually shows words, and gets to run first.
 */
export function pressFailed(failure: Failure): void {
  const words = pressFailedWords(failure);
  if (!words) return;
  const before = new Set(toast.getHistory().map((said) => said.id));
  setTimeout(() => {
    if (toast.getHistory().some((said) => !before.has(said.id))) return;
    toast.error(words, { id: "press-failed", duration: 8000 });
  }, 60);
}

/** For a press whose page says it itself when it fails. */
export const quietly = { onError: () => {} };
/** For a press whose page also says that it is waiting for a signal. */
export const saysItWaits = { meta: { saysItWaits: true } };
/** For what happens without a press: neither a failure nor a wait is anybody's news. */
export const unpressed = { ...quietly, ...saysItWaits };

/**
 * Without a signal a press isn't sent and doesn't fail. It is held until the
 * phone is back online, and nothing said so: the button turned for as long as
 * somebody cared to look (2026-12-23). One rule for the whole site.
 */
export function sayWhenHeld(presses: MutationCache): () => void {
  return presses.subscribe((event) => {
    if (event.type !== "updated") return;
    const { action, mutation } = event;
    if (action.type === "continue") toast.dismiss("no-signal");
    const held = action.type === "pause" || (action.type === "pending" && action.isPaused);
    // Online and held means it waits its turn behind another press.
    if (!held || onlineManager.isOnline() || mutation.meta?.saysItWaits) return;
    toast(NO_SIGNAL_MSG, { id: "no-signal", duration: 10_000 });
  });
}
