/**
 * The hub's server-drawn first view (ADR-89).
 *
 * For a visitor without a session, the server draws "/" and "/fund" as HTML
 * before #root (server/_core/hub-first-paint.tsx), rendered from the app's
 * own components, so the words and the hero are on screen before the app's
 * JavaScript arrives. The page removes that copy in its first layout effect,
 * in the same frame it paints its own.
 *
 * For that swap to be invisible, the components the copy was drawn from must
 * first render exactly as it shows them: no fade-ins, no quote screen, the
 * welcome dialog already open. `useFirstPaint()` tells them so. It is true in
 * the server's render, and in the browser while the drawn page is the one on
 * screen; the first client-side navigation ends it, so later pages animate
 * as before. Components read it once, when they mount.
 */
import { createContext, useContext } from "react";

export const HUB_FIRST_PAINT_ID = "hub-first-paint";

/** True inside the server's render of the first view. */
export const FirstPaintContext = createContext(false);

declare global {
  interface Window {
    /** Buttons tapped on the drawn page before the app had loaded, in order. */
    __hubFpTaps?: string[];
  }
}

// The path the server drew, read once when this module first runs.
let servedPath: string | null =
  typeof document !== "undefined"
    ? (document.getElementById(HUB_FIRST_PAINT_ID)?.getAttribute("data-path") ?? null)
    : null;

/** The first client-side navigation ends first-paint mode for good. */
export function endFirstPaintMode(): void {
  servedPath = null;
}

/** Render the way the server drew this page? Read it when a component mounts. */
export function useFirstPaint(): boolean {
  const onServer = useContext(FirstPaintContext);
  return onServer || onDrawnPage();
}

/** Still on the page the server drew. It draws /fund/ as /fund, so they are one page here too. */
function onDrawnPage(): boolean {
  if (servedPath === null || typeof window === "undefined") return false;
  return (window.location.pathname.replace(/\/+$/, "") || "/") === servedPath;
}

/** True only in the server's render (for markup the browser never needs). */
export function useServerFirstPaint(): boolean {
  return useContext(FirstPaintContext);
}

let markGone: () => void = () => {};
const gone: Promise<void> =
  typeof document !== "undefined" && document.getElementById(HUB_FIRST_PAINT_ID)
    ? new Promise((resolve) => {
        markGone = resolve;
      })
    : Promise.resolve();

/**
 * Resolves once the server's copy is gone (at once where there was none).
 * Chrome that loads after the page (AfterPageIdle) waits for it: mounted
 * under the copy, the footer showed below it and the stars moved.
 */
export function firstPaintGone(): Promise<void> {
  return gone;
}

/**
 * The page has painted its own copy: take the server's away, in the same
 * frame. Someone who had tabbed to a link on it carries on from the same link.
 */
export function removeHubFirstPaint(): void {
  if (typeof document === "undefined") return;
  const block = document.getElementById(HUB_FIRST_PAINT_ID);
  const held = document.activeElement;
  if (block && held instanceof HTMLElement && block.contains(held)) {
    appCopyOf(held, block)?.focus({ preventScroll: true });
  }
  block?.remove();
  document.documentElement.classList.remove("fp-wait");
  markGone();
}

/** The app's copy of a link or button on the drawn page: the same kind, address and words, and the same one of several. */
function appCopyOf(held: HTMLElement, block: HTMLElement): HTMLElement | undefined {
  const root = document.getElementById("root");
  if (!root) return undefined;
  // Where "Skip to main content" leads.
  if (held.id === "main-content") return root.querySelector<HTMLElement>("#main-content") ?? undefined;
  const says = (el: Element) => [el.getAttribute("href"), el.getAttribute("aria-label") ?? el.textContent].join("|");
  const alike = (within: HTMLElement) =>
    [...within.querySelectorAll<HTMLElement>(held.tagName)].filter((el) => says(el) === says(held));
  return alike(root)[alike(block).indexOf(held)];
}

// Taps on the drawn page before the app had loaded. The head script
// (server/_core/hub-first-paint.tsx) keeps the name of each button tapped, and
// the component that owns the button reads it as it first draws, so the tap
// still does what it said: opens the menu, the search, a card's details.
//
// They are kept on window, so they end with the page: kept in storage, a tap
// on the menu opened the menu of the next page someone went to. And reading
// takes nothing away, because React can throw out a half-ready first draw and
// draw it again, and the second has to get the same answer. They stop counting
// with first-paint mode, at the first move to another page.

/** Buttons with this kind of name tapped before the app loaded, in order: earlyTaps("more:") gives ["fund"]. */
export function earlyTaps(kind: string): string[] {
  if (!onDrawnPage()) return [];
  return (window.__hubFpTaps ?? []).filter((t) => t.startsWith(kind)).map((t) => t.slice(kind.length));
}

/** Was this button tapped before the app loaded? */
export function tappedEarly(name: string): boolean {
  return earlyTaps(name).includes("");
}

/**
 * Seen the welcome dialog? The same test as RegenIntroGate and the block's
 * inline script; storage that throws counts as not seen.
 */
export function introSeen(): boolean {
  try {
    return !!localStorage.getItem("regen-intro-seen");
  } catch {
    return false;
  }
}
