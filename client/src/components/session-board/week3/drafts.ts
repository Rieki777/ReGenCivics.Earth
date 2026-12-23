/**
 * Words typed on a stage and not saved yet, kept in this page's memory only:
 * no request, no localStorage or sessionStorage, nothing in the URL. When the
 * room moves on and a stage unmounts, its fields read them back, so the
 * private card and a half-written line survive a stage change. A reload or a
 * closed tab forgets them, which keeps the private card's promise that its
 * words stay on this screen. So a new version of the site never reloads the
 * board while one is kept: they count as unsent words (lib/unsentWords.ts).
 * Only on a week board: the private card's words are never sent, so counted
 * on every page they would keep the tab from ever updating again.
 */
import { registerUnsentWords } from "@/lib/unsentWords";

const drafts = new Map<string, string>();
registerUnsentWords(() => drafts.size > 0 && window.location.pathname.startsWith("/season2/week/"));

export function readDraft(key: string): string | undefined {
  return drafts.get(key);
}

export function writeDraft(key: string, text: string): void {
  if (text) drafts.set(key, text);
  else drafts.delete(key);
}

export function dropDraft(key: string): void {
  drafts.delete(key);
}
