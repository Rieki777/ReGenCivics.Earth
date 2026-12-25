/**
 * When a new service worker may reload the page (ServiceWorkerRegister).
 *
 * The generated worker calls skipWaiting() and clientsClaim(), so the first
 * install of a brand-new visit fires `controllerchange` too. That visit has
 * no previous controller and must not reload. A later activate, while a
 * controller was already running, is a real update.
 *
 * An update never reloads under someone's words: not while a field has the
 * focus, dictation is listening, or a field holds words they typed and haven't
 * sent (client/src/lib/unsentWords.ts). Then the page offers a refresh button
 * and reloads by itself at the next moment that costs nothing: the person
 * goes to another page on the site, or hides the tab, with nothing unsent.
 * A hidden tab with unsent words waits: people leave to copy a link.
 *
 * Nor under someone's eyes or ears: a page they have read into, a film they
 * started and a song that plays wait for the same two moments, without a button,
 * since they have nothing to finish first. A song plays on with the tab in the
 * background and from page to page, so it holds until it stops. The page used
 * to reload in the middle of a sentence and open at its top, after every
 * release (2026-12-25). A page that is loaded again opens at the words they had
 * left (lib/keepPlace.ts).
 */
export function shouldReloadOnControllerChange(hadController: boolean, refreshing: boolean): boolean {
  return hadController && !refreshing;
}

/** What the page holds that a reload would cost. */
export interface Holding {
  fieldFocused: boolean;
  dictationListening: boolean;
  unsentWords: boolean;
  /** Unsent work no draft keeps: a reload would lose it. */
  losableWork: boolean;
  /** A film or the site's music (lib/playing.ts). */
  playing: boolean;
}

/** A reload now would lose words or cut someone off mid-sentence. */
export function reloadWouldCost(h: Holding): boolean {
  return h.fieldFocused || h.dictationListening || h.unsentWords;
}

/** "later": hold it, and say nothing. */
export type ControllerReload = "skip" | "reload" | "hold" | "later";

/** One decision for the controllerchange event. */
export function controllerReloadAction(input: Holding & { reading: boolean; hadController: boolean; refreshing: boolean }): ControllerReload {
  if (!shouldReloadOnControllerChange(input.hadController, input.refreshing)) return "skip";
  if (reloadWouldCost(input)) return "hold";
  return input.reading || input.playing ? "later" : "reload";
}

/**
 * While an update is held: reload when the person moves to another page of
 * the site, or hides the tab, and nothing is unsent. Focus does not hold a
 * hidden tab (nobody is typing in it); unsent words and live dictation do.
 */
export function quietMomentReload(moment: "page" | "hidden", h: Holding): boolean {
  if (h.playing) return false;
  if (moment === "hidden") return !h.unsentWords && !h.dictationListening;
  return !reloadWouldCost(h);
}

/**
 * Whether the offer has to warn. Focus alone loses nothing, and nor does
 * work a draft keeps (the campaign builder); unsent work and a live
 * microphone do, so the offer then takes two steps.
 */
export function offerCanLoseWork(h: Holding): boolean {
  return h.losableWork || h.dictationListening;
}

export const SW_REFRESH_LABEL = "New version ready, refresh";
export const SW_UNSENT_LINE = "A new version is ready. Finish and send first, and it updates when you leave this page.";
export const SW_LATER_LABEL = "Later";
export const SW_LOSE_LABEL = "Refresh now and lose my words";

/**
 * Dispatched on window to show the refresh button without reloading: main.tsx
 * sends it when a piece of the page fails to load after a deploy and a reload
 * would cost someone their words.
 */
export const UPDATE_READY_EVENT = "regen:update-ready";

/**
 * Dispatched on window when the page itself was replaced by the error screen
 * because its file is gone since a deploy (ErrorBoundary). The page reloads
 * as soon as nothing is held: opening an unread notification marks it read,
 * and that save was under way when the old file answered 404, so main.tsx
 * held the reload and nothing looked again.
 */
export const PAGE_GONE_EVENT = "regen:page-gone";

let waitsForSignal = false;
/**
 * A file that was missed because there was no signal. The piece it belongs to
 * stays dead for the rest of the visit, because React.lazy keeps the failure:
 * the Home menu's button did nothing any more (2026-12-24). Back online, the
 * page offers the refresh and takes it at the next quiet moment.
 */
export function refreshWhenOnline(): void {
  if (waitsForSignal) return;
  waitsForSignal = true;
  window.addEventListener("online", () => {
    waitsForSignal = false;
    window.dispatchEvent(new Event(UPDATE_READY_EVENT));
  }, { once: true });
}

/**
 * Whether the page may reload for a file that is gone: once per page in half a
 * minute. A file that stays missing (a copy of the page that names old files)
 * then ends on the error screen, and the page doesn't reload over and over.
 *
 * Never with no signal: that swapped a page that was mostly there for the
 * browser's own "no internet" (the member walk, 2026-12-23). ServiceWorkerRegister
 * asks again every second, so a page that is gone comes back with the signal.
 */
export function mayReloadForMissingFile(path: string, now = Date.now()): boolean {
  if (!navigator.onLine) return false;
  const key = "regen-missing-file-reload";
  try {
    const [lastPath, at] = (sessionStorage.getItem(key) ?? "").split("|");
    if (lastPath === path && now - Number(at) < 30_000) return false;
    sessionStorage.setItem(key, `${path}|${now}`);
  } catch {
    // Storage blocked: reload anyway; the page can't keep a count.
  }
  return true;
}
