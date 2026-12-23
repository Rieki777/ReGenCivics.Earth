/**
 * The hub's server-drawn first view (ADR-86).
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
  if (onServer) return true;
  return servedPath !== null && typeof window !== "undefined" && window.location.pathname === servedPath;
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

/** The page has painted its own copy: take the server's away, in the same frame. */
export function removeHubFirstPaint(): void {
  if (typeof document === "undefined") return;
  document.getElementById(HUB_FIRST_PAINT_ID)?.remove();
  document.documentElement.classList.remove("fp-wait");
  markGone();
}

// Taps on the drawn page before the app had loaded. The block's inline script
// (server/_core/hub-first-paint.tsx) stores the name of each button tapped,
// and the component that owns the button takes it when it mounts, so the tap
// still does what it said: opens the menu, the search, a card's details.
const TAPS_KEY = "hub-fp-taps";

/** Was this button tapped before the app loaded? Answers true once. */
export function takeFirstPaintTap(name: string | ((tap: string) => boolean)): string | null {
  if (typeof window === "undefined") return null;
  try {
    const taps: string[] = JSON.parse(sessionStorage.getItem(TAPS_KEY) || "[]");
    const i = taps.findIndex((t) => (typeof name === "string" ? t === name : name(t)));
    if (i === -1) return null;
    const [tap] = taps.splice(i, 1);
    sessionStorage.setItem(TAPS_KEY, JSON.stringify(taps));
    return tap;
  } catch {
    return null;
  }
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
