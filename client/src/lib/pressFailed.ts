/**
 * What somebody reads when they press something, it fails, and the page has no
 * words of its own for that. About 150 presses had none: the button went back
 * to normal and that was all (the review of 2026-12-23). main.tsx gives this to
 * every mutation that brings no onError; one the person never asked for, such as
 * counting a view, brings `quietly`.
 */
import { toast } from "sonner";
import { CANT_WRITE_MSG, NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "@shared/const";

type Failure = { message?: string; data?: { code?: string; path?: string } | null } | null | undefined;

/** Nobody presses these either. Their own files are being worked on elsewhere, so they are named here. */
const UNASKED = new Set(["sessionBoard.markCourseWatched", "seasonSchedule.linkMyVote"]);

/** The sentence, or null when there is nobody to say it to (the page is on its way to signing in). */
export function pressFailedWords(failure: Failure): string | null {
  const { message = "", data } = failure ?? {};
  if (message === UNAUTHED_ERR_MSG || UNASKED.has(data?.path ?? "")) return null;
  if (message === NOT_ADMIN_ERR_MSG) return "Your account can't do that.";
  if (message === CANT_WRITE_MSG) return CANT_WRITE_MSG;
  if (!data) return "That didn't go through. Check your connection, then try again.";
  if (data.code === "TOO_MANY_REQUESTS") {
    const minutes = message.match(/(\d+) minute/)?.[1] ?? "a few";
    return `The garden needs a moment to breathe. Try again in about ${minutes} minute${minutes === "1" ? "" : "s"}.`;
  }
  // The server writes its errors for people (server/_core/error-words.ts).
  return message || "That didn't go through. Please try again.";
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

/** For what happens without a press. Its failure is nobody's to act on. */
export const quietly = { onError: () => {} };
