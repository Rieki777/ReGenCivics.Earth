/**
 * The first page of a visit is the browser's: it opens it at its top or at its
 * #section, with the keyboard in front of everything. From the first move on
 * the app looks after both (ScrollToTop, useFocusOnNavigation).
 *
 * Kept here and not in those two, because the frame they sit in goes away on a
 * session board and in admin. Whoever came out of one was on a "first page"
 * again, with the keyboard nowhere (2026-12-25).
 */
let first = true;

export const onFirstPage = (): boolean => first;

/** As the second page is put in, before either of the two looks (App.tsx). */
export function leaveFirstPage(): void {
  first = false;
}

/**
 * Opened by a link or an address, a page is at its top, and asking it to go
 * there lays it out while it is still being put in. Reloaded, or come back to
 * from another site, it may not be: Chrome puts it back where it was, as far
 * down as the loading screen goes. Left alone it opened 145px down, with its
 * menu out of sight (37 of 43 reloads, a reader's find of 2026-12-25).
 */
export const openedAtItsTop = (): boolean =>
  (performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "navigate";

let cameBack = false;
// Added as the app loads, so it hears of a Back or Forward before the router does.
if (typeof window !== "undefined") window.addEventListener("popstate", () => { cameBack = true; }, { capture: true });

/** Has Back or Forward just brought this page? Answers yes once. */
export function justCameBack(): boolean {
  const yes = cameBack;
  cameBack = false;
  return yes;
}
