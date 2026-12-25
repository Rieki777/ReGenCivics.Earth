/**
 * A reload of our own keeps the reader's place.
 *
 * After every release open tabs take the new version by themselves
 * (ServiceWorkerRegister). A tab that had been put away in the middle of a page
 * came back at its top. The place is written down right before such a reload,
 * and the page goes back to it as it is put in.
 *
 * Only for a reload that we ask for. Somebody who presses reload gets the page
 * from its top, as before.
 */
const KEY = "regen-kept-place";
/**
 * How long the page is brought back to its place while its height still
 * changes, and how long we wait for it to be tall enough. Both count only while
 * the tab is on screen: put away, it draws nothing, and a phone freezes it.
 */
const HOLD_MS = 5_000;
const LATEST_MS = 15_000;

const onScreen = () => document.visibilityState === "visible";
/** How far down the page somebody is, in screens. */
const screensDown = () => window.scrollY / Math.max(1, window.innerHeight);

/** Reading, and not only just arrived: on screen, and most of a screen or more down the page. */
export const isReading = (): boolean => onScreen() && screensDown() > 0.8;

/** Right before our own reload. */
export function keepPlace(): void {
  try {
    if (screensDown() > 0.3) sessionStorage.setItem(KEY, JSON.stringify({ path: window.location.pathname, y: Math.round(window.scrollY) }));
  } catch { /* storage is blocked: the page opens at its top */ }
}

/** The place kept for this page by the reload that has just happened, once. */
function takePlace(): number | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { path: string; y: number } | null;
    sessionStorage.removeItem(KEY);
    return kept?.path === window.location.pathname && typeof kept.y === "number" ? kept.y : null;
  } catch { return null; }
}

/**
 * Goes back to the kept place as soon as the page is tall enough, and stays
 * with it while pictures and fonts come in, until the person moves. Gives back
 * how to stop it, or null when no place was kept.
 */
export function goBackToPlace(): (() => void) | null {
  const y = takePlace();
  if (y === null || typeof ResizeObserver === "undefined") return null;
  let there = false;
  let timer = 0;
  const go = () => {
    if (document.documentElement.scrollHeight - window.innerHeight >= y - 1) {
      window.scrollTo({ top: y, behavior: "instant" });
      if (!there) { there = true; count(); }
    }
  };
  /** From when it is on screen: a while to get there, and then a while to stay. */
  const count = () => {
    window.clearTimeout(timer);
    if (onScreen()) timer = window.setTimeout(stop, there ? HOLD_MS : LATEST_MS);
  };
  const seen = () => { go(); count(); };
  const theirs = ["wheel", "touchmove", "keydown", "pointerdown"] as const;
  const grows = new ResizeObserver(go);
  function stop() {
    grows.disconnect();
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", seen);
    for (const type of theirs) window.removeEventListener(type, stop);
  }
  for (const type of theirs) window.addEventListener(type, stop, { passive: true });
  document.addEventListener("visibilitychange", seen);
  grows.observe(document.body);
  count();
  go();
  return stop;
}
