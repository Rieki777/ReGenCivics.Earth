/**
 * A page that is loaded again opens where it was left, as any page of the web
 * does. The browser tries, but before our page is there to go back to: Chrome
 * went as far down as the loading screen (145px), and the app then sent it to
 * its top. So the place is written down as a page is left, and the page goes
 * back to it as it is put in.
 *
 * It counts for a reload and for coming back from another site, whoever asked.
 * After every release open tabs load again by themselves
 * (ServiceWorkerRegister), and readers lost their place each time (2026-12-25).
 */
const KEY = "regen-kept-place";
/**
 * How long we wait for the page to be tall enough, and how long it is brought
 * back to its place while pictures and fonts still change its height. Both
 * count only while the tab is on screen: put away, it draws nothing, and a
 * phone freezes it.
 */
const LATEST_MS = 6_000;
const HOLD_MS = 5_000;

const onScreen = () => document.visibilityState === "visible";
/** How far down the page somebody is, in screens. */
const screensDown = () => window.scrollY / Math.max(1, window.innerHeight);

/** Reading, and not only just arrived: on screen, and most of a screen or more down the page. */
export const isReading = (): boolean => onScreen() && screensDown() > 0.8;

/** As the page is left ("pagehide"). Near its top there is no place to keep. */
export function keepPlace(): void {
  try {
    if (screensDown() > 0.3) sessionStorage.setItem(KEY, JSON.stringify({ path: window.location.pathname, y: Math.round(window.scrollY) }));
    else sessionStorage.removeItem(KEY);
  } catch { /* storage is blocked: the page opens at its top */ }
}

/** The place this page was left at, once. */
function takePlace(): number | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { path: string; y: number } | null;
    sessionStorage.removeItem(KEY);
    return kept?.path === window.location.pathname && typeof kept.y === "number" ? kept.y : null;
  } catch { return null; }
}

/**
 * Goes back to the kept place as soon as the page is tall enough, and stays
 * with it until the person moves. Gives back how to stop it, or null when no
 * place was kept.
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
