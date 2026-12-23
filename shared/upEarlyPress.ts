/**
 * A button pressed on the server's drawing of a page, before the app is there
 * to answer (ADR-85). On a slow phone "Join this Quest" shows after 0.8 seconds
 * and works after 6 to 9 (measured 2026-12-23), so the press waits here and the
 * app acts on it as soon as it knows who is looking.
 *
 * It names what was pressed ("join:nutritious-food"), because someone can move to
 * another page while the app is still finding out who they are.
 *
 * This is a press on the page itself, never an address: a link that joined by
 * itself would join whoever opened it (upPending.ts).
 */
const KEY = "__upEarlyPress";

/** Runs inside the drawing: notes the press, and dims the button so it is seen. */
export const UP_EARLY_PRESS_JS =
  `document.getElementById("up-first-paint").addEventListener("click",function(e){` +
  `var b=e.target.closest("[data-up-early]");` +
  `if(b){window.${KEY}=b.getAttribute("data-up-early");b.setAttribute("aria-busy","true")}})`;

type Holder = { [KEY]?: unknown };

export function hasEarlyPress(name: string): boolean {
  return typeof window !== "undefined" && (window as unknown as Holder)[KEY] === name;
}

export function clearEarlyPress(): void {
  delete (window as unknown as Holder)[KEY];
}
