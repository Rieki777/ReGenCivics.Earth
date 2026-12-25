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
