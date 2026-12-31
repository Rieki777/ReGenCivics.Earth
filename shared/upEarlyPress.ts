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
 *
 * The phone menu needs nobody to answer: its links are plain links. So the
 * drawing opens and closes it by itself, and the app's own nav starts out the
 * way the drawing's was left (UpNav.tsx).
 */
const KEY = "__upEarlyPress";

/** What "Sign in" in the nav is called when it is pressed early. */
export const UP_EARLY_SIGN_IN = "signin";

/** Runs inside the drawing: notes the press, and dims the button so it is seen. Opens and closes the phone menu. */
export const UP_EARLY_PRESS_JS =
  `document.getElementById("up-first-paint").addEventListener("click",function(e){` +
  `var b=e.target.closest("[data-up-early]"),m=e.target.closest(".up-nav-toggle"),l=this.querySelector(".up-nav-links");` +
  `if(b){window.${KEY}=b.getAttribute("data-up-early");b.setAttribute("aria-busy","true")}` +
  `if(m&&l){var o=l.classList.toggle("up-open");m.setAttribute("aria-expanded",String(o));m.textContent=o?"Close":"Menu"}})`;

/** Whether the phone menu is open in the drawing, while the drawing is still there. */
export function menuLeftOpen(): boolean {
  return typeof document !== "undefined" && document.querySelector("#up-first-paint .up-nav-links.up-open") !== null;
}

type Holder = { [KEY]?: unknown };

export function hasEarlyPress(name: string): boolean {
  return typeof window !== "undefined" && (window as unknown as Holder)[KEY] === name;
}

export function clearEarlyPress(): void {
  delete (window as unknown as Holder)[KEY];
}
