/**
 * A page opens where it was left, as any page of the web does: loaded again,
 * come back to from another site, and on Back and Forward between our own
 * pages. The browser tries, but before our page is there to go back to:
 * Chrome went as far down as the loading screen (145px), and the app then sent
 * it to its top. So the place is written down as a page is left, and the page
 * goes back to it as it is put in.
 *
 * The place is the first words on the screen and where they stood. A number
 * alone misses them in a blog post, whose pictures further up haven't loaded
 * again yet, and on a slow line, where the site's letters may come after
 * somebody has left: then every line above breaks differently, and Back to
 * /season2 stood 466px off (2026-12-25). The number is there for a page that
 * has changed since.
 *
 * After every release open tabs load again by themselves
 * (ServiceWorkerRegister), and readers lost their place each time.
 */
const KEY = "regen-kept-places";
/** How many pages back we remember. */
const MOST = 20;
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

/**
 * The browser's own name for a step in its history, the same after a reload.
 * One page can be there twice, read to different places. A browser without
 * such names gets the address, whose last visit counts.
 */
const stepNow = (): string =>
  (window as { navigation?: { currentEntry?: { key?: string } | null } }).navigation?.currentEntry?.key || window.location.pathname;

/** Where each page was left, by its step. */
let places = new Map<string, Place>();
/** The page on screen, and its step: the address moves on before the page does. */
let shown = { step: "", path: "" };
let backOrForward = false;

const passages = () => document.querySelectorAll<HTMLElement>("main :is(p, li, h2, h3)");
const start = (el: Element) => (el.textContent ?? "").trim().slice(0, 60);
/** A number to know the words by. Not the words: they can be somebody's message. */
const markOf = (el: Element) => [...start(el)].reduce((sum, letter) => (sum * 33 + letter.codePointAt(0)!) >>> 0, 5381);
/**
 * How far down the page something stands once it has come to rest. A section
 * that fades in starts 40px lower and rises, and as a page comes back, all of
 * them do: measured where it is drawn, the page was 40px off. What is pinned
 * to the screen has no place on the page, and gets one above it.
 */
function placeOf(el: HTMLElement): number {
  let y = 0;
  for (let at: HTMLElement | null = el; at; at = at.offsetParent as HTMLElement | null) y += at.offsetTop + (at === el ? 0 : at.clientTop);
  return y;
}
/** The first passage that begins on the screen. */
function firstWords(): Place["words"] {
  const all = passages();
  for (let n = 0; n < all.length; n++) {
    const top = Math.round(placeOf(all[n]!) - window.scrollY);
    if (all[n]!.offsetHeight > 0 && top >= 0 && top < window.innerHeight && start(all[n]!).length > 12) return { n, mark: markOf(all[n]!), top };
  }
  return undefined;
}

/** Writes down where the page on screen is left. Near its top there is no place to keep. */
function keepPlace(): void {
  places.delete(shown.step);
  if (screensDown() > 0.3) places.set(shown.step, { path: shown.path, y: Math.round(window.scrollY), words: firstWords() });
}

/** A page has been put in (App.tsx, before it is drawn). */
export function pageIsShown(): void {
  shown = { step: stepNow(), path: window.location.pathname };
}

/** The last move was Back or Forward, and not a link. */
export const cameBack = (): boolean => backOrForward;

/**
 * Listens for people leaving a page: by a link or Back (the router's own
 * events, heard before it changes the page), or by leaving the site. Called as
 * the app starts, and again only by tests.
 */
export function watchPlaces(): () => void {
  try {
    places = new Map(JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as [string, Place][]);
  } catch { places = new Map(); }
  pageIsShown();
  const moved = (event: Event) => {
    backOrForward = event.type === "popstate";
    // Another tab or section of the same page: the page stays, under a new step.
    if (window.location.pathname === shown.path) pageIsShown();
    else keepPlace();
  };
  const left = () => {
    keepPlace();
    try {
      sessionStorage.setItem(KEY, JSON.stringify([...places].slice(-MOST)));
    } catch { /* storage is blocked: a page that is loaded again opens at its top */ }
  };
  window.addEventListener("pushState", moved);
  window.addEventListener("popstate", moved, { capture: true });
  window.addEventListener("pagehide", left);
  return () => {
    window.removeEventListener("pushState", moved);
    window.removeEventListener("popstate", moved, { capture: true });
    window.removeEventListener("pagehide", left);
  };
}
if (typeof window !== "undefined") watchPlaces();

/** The place this page was left at, once. */
function takePlace(): Place | null {
  const step = stepNow();
  const kept = places.get(step);
  places.delete(step);
  return kept?.path === window.location.pathname && typeof kept.y === "number" ? kept : null;
}

/**
 * The kept words, where they were or near there: a notice more or fewer
 * further up moves every passage below it by one or two.
 */
function findWords({ n, mark }: NonNullable<Place["words"]>): HTMLElement | undefined {
  const all = passages();
  for (let away = 0; away <= 40; away++) {
    for (const i of away ? [n - away, n + away] : [n]) {
      const el = all[i];
      if (el && markOf(el) === mark) return el;
    }
  }
  return undefined;
}

/** How far down the page the kept words want it now. */
function wantedAt({ y, words }: Place): number {
  const el = words && findWords(words);
  return el && el.offsetHeight > 0 ? Math.round(placeOf(el) - words.top) : y;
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
  let stopped = false;
  let timer = 0;
  const go = () => {
    if (stopped) return;
    const y = wantedAt(place);
    const furthest = document.documentElement.scrollHeight - window.innerHeight;
    // A page may come back a little shorter (a banner fewer). Its foot is near
    // enough then, but not the foot of a waiting screen.
    const near = furthest >= y - window.innerHeight / 2 && !document.querySelector(".loading-placeholder, [data-loading]");
    if (furthest >= y - 1 || near) {
      const to = Math.max(0, Math.min(y, furthest));
      const off = Math.abs(window.scrollY - to) > 1;
      if (off) window.scrollTo({ top: to, behavior: "instant" });
      // The browser goes back as well, by pixels, as late as the next frame.
      if (off || !there) requestAnimationFrame(go);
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
  // The browser steers as well: it holds the page still when something above
  // grows, and on Back it goes to the old place by pixels, in Firefox gliding
  // there, because our stylesheet asks for smooth scrolling. Both came after us
  // and took the page past the words, by 160px and more. We steer alone here.
  const { style } = document.documentElement;
  style.overflowAnchor = "none";
  style.scrollBehavior = "auto";
  function stop() {
    stopped = true;
    style.overflowAnchor = "";
    style.scrollBehavior = "";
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
