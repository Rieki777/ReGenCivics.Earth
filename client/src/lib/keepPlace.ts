/**
 * A page that is loaded again opens where it was left, as any page of the web
 * does. The browser tries, but before our page is there to go back to: Chrome
 * went as far down as the loading screen (145px), and the app then sent it to
 * its top. So the place is written down as a page is left, and the page goes
 * back to it as it is put in.
 *
 * The place is the first words on the screen and where they stood. A number
 * alone misses them in a blog post, whose pictures further up haven't loaded
 * again yet. The number is there for a page that has changed since.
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

interface Place { path: string; y: number; words?: { n: number; mark: number; top: number } }

const passages = () => document.querySelectorAll<HTMLElement>("main :is(p, li, h2, h3)");
const start = (el: Element) => (el.textContent ?? "").trim().slice(0, 60);
/** A number to know the words by. Not the words: they can be somebody's message. */
const markOf = (el: Element) => [...start(el)].reduce((sum, letter) => (sum * 33 + letter.codePointAt(0)!) >>> 0, 5381);
/** The first passage that begins on the screen. */
function firstWords(): Place["words"] {
  const all = passages();
  for (let n = 0; n < all.length; n++) {
    const { top, height } = all[n]!.getBoundingClientRect();
    if (height > 0 && top >= 0 && top < window.innerHeight && start(all[n]!).length > 12) return { n, mark: markOf(all[n]!), top: Math.round(top) };
  }
  return undefined;
}

/** As the page is left ("pagehide"). Near its top there is no place to keep. */
export function keepPlace(): void {
  try {
    if (screensDown() > 0.3) sessionStorage.setItem(KEY, JSON.stringify({ path: window.location.pathname, y: Math.round(window.scrollY), words: firstWords() } satisfies Place));
    else sessionStorage.removeItem(KEY);
  } catch { /* storage is blocked: the page opens at its top */ }
}

/** The place this page was left at, once. */
function takePlace(): Place | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Place | null;
    sessionStorage.removeItem(KEY);
    return kept?.path === window.location.pathname && typeof kept.y === "number" ? kept : null;
  } catch { return null; }
}

/** How far down the page the kept words want it now. */
function wantedAt({ y, words }: Place): number {
  const el = words && passages()[words.n];
  if (!el || markOf(el) !== words.mark) return y;
  const { top, height } = el.getBoundingClientRect();
  return height > 0 ? Math.round(window.scrollY + top - words.top) : y;
}

/**
 * Goes back to the kept place as soon as the page is tall enough, and stays
 * with it until the person moves. Gives back how to stop it, or null when no
 * place was kept.
 */
export function goBackToPlace(): (() => void) | null {
  const place = takePlace();
  if (!place || typeof ResizeObserver === "undefined") return null;
  let there = false;
  let timer = 0;
  const go = () => {
    const y = wantedAt(place);
    const furthest = document.documentElement.scrollHeight - window.innerHeight;
    // A page may come back a little shorter (a banner fewer). Its foot is near
    // enough then, but not the foot of a waiting screen.
    const near = furthest >= y - window.innerHeight / 2 && !document.querySelector(".loading-placeholder, [data-loading]");
    if (furthest >= y - 1 || near) {
      window.scrollTo({ top: Math.min(y, furthest), behavior: "instant" });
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
