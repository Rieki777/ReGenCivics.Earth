import { isSessionBoardRoute } from "@shared/bareRoutes";

/**
 * The site's header asks for the site's letters while a page is still on its
 * way. A session board has no header, and the waiting screen is set in letters
 * every device has, so the board asked only as it was drawn: its words stood
 * there in one shape and changed to another under the reader's eyes, up to
 * half a second later (a reader's find of 2026-12-25). It asks at the start.
 */
export function askForLetters(path: string): void {
  if (!isSessionBoardRoute(path)) return;
  for (const letters of ["1rem Nunito", "1rem Righteous"]) document.fonts?.load(letters).catch(() => {});
}
