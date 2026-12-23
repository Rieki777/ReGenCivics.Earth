/**
 * Whether reloading the page now would throw away words someone typed.
 *
 * A field counts once the person has typed in it since the page loaded: the
 * browser marks real typing as trusted, so a value the app puts there does
 * not count. It stops counting when it is empty again or leaves the page,
 * which is what sending does on every form here. A contenteditable editor
 * (the forum's rich editor) counts like a field.
 *
 * Words a page keeps only in its memory, out of any field, register a check
 * (the week board's stage drafts, session-board/week3/drafts.ts).
 *
 * The service worker's reload (ServiceWorkerRegister) and the stale-chunk
 * reload (main.tsx) ask before reloading.
 */

const typed = new Set<HTMLElement>();
const checks = new Set<() => boolean>();
let watching = false;

/** Text-entry inputs. A search box is left out: its words are a query, not writing. */
const WRITING_INPUTS = new Set(["", "text", "email", "url", "tel", "number", "password"]);

/** The field or editor an event happened in, if it is one people write in. */
export function writingFieldOf(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof HTMLElement)) return null;
  if (target instanceof HTMLTextAreaElement) return target;
  if (target instanceof HTMLInputElement) return WRITING_INPUTS.has(target.getAttribute("type")?.toLowerCase() ?? "") ? target : null;
  if (target.isContentEditable) {
    // The editing host: the outermost element that is editable.
    let host: HTMLElement = target;
    while (host.parentElement?.isContentEditable) host = host.parentElement;
    return host;
  }
  return null;
}

function wordsIn(el: HTMLElement): string {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el.value;
  return el.textContent ?? "";
}

function onInput(e: Event) {
  if (e.isTrusted) noteTyping(e.target);
}

/** Marks the field a person typed in. Exported for tests: jsdom cannot make a trusted event. */
export function noteTyping(target: EventTarget | null): void {
  const field = writingFieldOf(target);
  if (field) typed.add(field);
}

/** Starts listening for typing. Call once, as early as the page starts. */
export function watchTypedWords(): void {
  if (watching || typeof document === "undefined") return;
  watching = true;
  document.addEventListener("input", onInput, true);
}

/** Lets a page say it holds words outside any field. Returns the undo. */
export function registerUnsentWords(check: () => boolean): () => void {
  checks.add(check);
  return () => checks.delete(check);
}

/** True while any field holds words typed since the page loaded and not sent. */
export function hasUnsentWords(): boolean {
  for (const field of [...typed]) {
    if (!field.isConnected) {
      typed.delete(field);
      continue;
    }
    if (wordsIn(field).trim()) return true;
  }
  for (const check of checks) {
    try {
      if (check()) return true;
    } catch {
      // A broken check must not stop the others; it holds nothing.
    }
  }
  return false;
}

/** The focused element is a field or editor someone types in, a search box included. */
export function writingFieldFocused(): boolean {
  if (typeof document === "undefined") return false;
  const el = document.activeElement;
  if (el instanceof HTMLInputElement && el.type === "search") return true;
  return writingFieldOf(el) !== null;
}

/** Dictation is listening somewhere on the page (DictationButton sets this). */
export function dictationListening(): boolean {
  return typeof document !== "undefined" && document.querySelector("[data-listening='true']") !== null;
}

/** For tests: forget every field and check. */
export function resetUnsentWordsForTests(): void {
  typed.clear();
  checks.clear();
  if (watching) document.removeEventListener("input", onInput, true);
  watching = false;
}
