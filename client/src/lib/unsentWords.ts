/**
 * Whether reloading the page now would throw away work someone did on it.
 *
 * A field counts once the person has worked in it since the page loaded:
 * typed, pasted or dropped into it, or changed a choice (a select, a box, a
 * date, a file). The browser marks those events as trusted, so a value the
 * app puts there does not count. A text field stops counting when it is
 * empty again, which is what sending does on most forms here. A field that
 * leaves the page with words in it is left out of the count while it is
 * gone, and counts again if it comes back (a tab, a step, a preview). A
 * contenteditable editor counts like a field, a picture in it included.
 *
 * Work a page holds out of any field (a step form's earlier steps, an
 * editor's own document, the week board's drafts, a dictation) registers a
 * check: registerUnsentWords, or the useUnsentWork hook.
 *
 * The service worker's update (ServiceWorkerRegister) and the stale-piece
 * reload (main.tsx) ask before reloading.
 */

let typed = new Set<WeakRef<HTMLElement>>();
let known = new WeakSet<HTMLElement>();
const checks = new Set<() => boolean>();
let watching = false;
/** A file picker is open: on a phone it hides the tab while it is up. */
let pickerOpenUntil = 0;

/** Text-entry inputs. A search box is left out: its words are a query, not writing. */
const WRITING_INPUTS = new Set(["", "text", "email", "url", "tel", "number", "password"]);
/** Inputs whose work is a choice rather than words. */
const CHOICE_INPUTS = new Set(["checkbox", "radio", "date", "datetime-local", "month", "week", "time", "range", "color", "file"]);

const typeOf = (el: HTMLInputElement) => el.getAttribute("type")?.toLowerCase() ?? "";

/** The field or editor an event happened in, if it is one people write in. */
export function writingFieldOf(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof HTMLElement)) return null;
  if (target instanceof HTMLTextAreaElement) return target;
  if (target instanceof HTMLInputElement) return WRITING_INPUTS.has(typeOf(target)) ? target : null;
  if (target.isContentEditable) {
    // The editing host: the outermost element that is editable.
    let host: HTMLElement = target;
    while (host.parentElement?.isContentEditable) host = host.parentElement;
    return host;
  }
  return null;
}

/** A field whose work is a choice: a select, a box, a date, a file. */
function choiceFieldOf(target: EventTarget | null): HTMLElement | null {
  if (target instanceof HTMLSelectElement) return target;
  if (target instanceof HTMLInputElement && CHOICE_INPUTS.has(typeOf(target))) return target;
  return null;
}

function holdsWork(el: HTMLElement): boolean {
  if (el instanceof HTMLInputElement) {
    if (typeOf(el) === "file") return (el.files?.length ?? 0) > 0;
    if (CHOICE_INPUTS.has(typeOf(el))) return true;
    return el.value.trim() !== "";
  }
  if (el instanceof HTMLTextAreaElement) return el.value.trim() !== "";
  if (el instanceof HTMLSelectElement) return true;
  return (el.textContent ?? "").trim() !== "" || el.querySelector("img, video, iframe") !== null;
}

/** Marks the field a person worked in. Exported for tests: jsdom cannot make a trusted event. */
export function noteTyping(target: EventTarget | null): void {
  const field = writingFieldOf(target) ?? choiceFieldOf(target);
  if (!field || known.has(field)) return;
  known.add(field);
  typed.add(new WeakRef(field));
}

function onTrusted(e: Event) {
  if (e.isTrusted) noteTyping(e.target);
}

function onClick(e: Event) {
  // Opening a file picker needs the person's gesture, even when the page
  // clicks a hidden input for them, so any click on one counts.
  if (e.target instanceof HTMLInputElement && typeOf(e.target) === "file") pickerOpenUntil = Date.now() + 5 * 60_000;
}

function pickerClosed(e?: Event) {
  if (!e || (e.target instanceof HTMLInputElement && typeOf(e.target) === "file")) pickerOpenUntil = 0;
}

/** Starts listening for the person's work. Call once, as early as the page starts. */
export function watchTypedWords(): void {
  if (watching || typeof document === "undefined") return;
  watching = true;
  for (const type of ["input", "paste", "drop", "change"]) document.addEventListener(type, onTrusted, true);
  document.addEventListener("click", onClick, true);
  document.addEventListener("change", pickerClosed, true);
  document.addEventListener("cancel", pickerClosed, true);
  // The picker gives the focus back to the page when it closes.
  window.addEventListener("focus", () => window.setTimeout(() => pickerClosed(), 1000));
}

/** Lets a page say it holds work outside any field. Returns the undo. */
export function registerUnsentWords(check: () => boolean): () => void {
  checks.add(check);
  return () => checks.delete(check);
}

/** True while the page holds work the person did and hasn't sent. */
export function hasUnsentWords(): boolean {
  if (pickerOpenUntil > Date.now()) return true;
  for (const ref of [...typed]) {
    const field = ref.deref();
    if (!field) {
      typed.delete(ref);
      continue;
    }
    if (field.isConnected && holdsWork(field)) return true;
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

/** The focused element is a field or editor someone types in, a search box or a select included. */
export function writingFieldFocused(): boolean {
  if (typeof document === "undefined") return false;
  const el = document.activeElement;
  if (el instanceof HTMLSelectElement) return true;
  if (el instanceof HTMLInputElement && typeOf(el) === "search") return true;
  return writingFieldOf(el) !== null;
}

/** Dictation is listening somewhere on the page (DictationButton sets this). */
export function dictationListening(): boolean {
  return typeof document !== "undefined" && document.querySelector("[data-listening='true']") !== null;
}

/** For tests: forget every field, check and open picker. */
export function resetUnsentWordsForTests(): void {
  typed = new Set();
  known = new WeakSet();
  checks.clear();
  pickerOpenUntil = 0;
  if (watching) {
    for (const type of ["input", "paste", "drop", "change"]) document.removeEventListener(type, onTrusted, true);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("change", pickerClosed, true);
    document.removeEventListener("cancel", pickerClosed, true);
  }
  watching = false;
}
