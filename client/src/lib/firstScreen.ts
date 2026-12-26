/**
 * The first screen first, when a visit begins on a page many screens long.
 *
 * Give a section that begins below the second screen of a phone and a laptop the
 * class `below-first-screen`. While its page opens the browser leaves the
 * inside of it for later (index.css). Right after the first screen has been
 * shown, this hands the sections back, one in each frame, so a tap gets in
 * between. /team is 41 phone screens long, and laying all of them out first
 * took a second and a half of a mid-range phone's visit (2026-12-25).
 *
 * Only sections that far down. Tried on every section of a page, /blog and
 * /quest jumped while they opened: what stands near the top has to have its
 * real height from the first frame. And only on a visit's first page (App.tsx):
 * a browser that goes Back to a page needs all of its heights at once.
 */
const LATER = ".below-first-screen";
const LATEST_MS = 3_000;

let turn = 0;
let latest = 0;

const root = () => document.documentElement;

/** Everything back at once: the page is open, or somebody is about to go somewhere on it. */
function handAllBack(): void {
  turn += 1;
  window.clearTimeout(latest);
  window.removeEventListener("pointerdown", handAllBack, { capture: true });
  window.removeEventListener("keydown", handAllBack, { capture: true });
  delete root().dataset.opening;
  for (const section of document.querySelectorAll<HTMLElement>(LATER)) section.style.contentVisibility = "";
}

/** As the first page of a visit is put in, before it is drawn. */
export function firstScreenFirst(): void {
  handAllBack();
  // On the way to a section (/quest#rites-of-passage) everything above it counts.
  if (window.location.hash.length > 1) return;
  root().dataset.opening = "";
  // A tap or a key may be a jump down the page, which needs to know where things are.
  window.addEventListener("pointerdown", handAllBack, { capture: true, passive: true });
  window.addEventListener("keydown", handAllBack, { capture: true });
  latest = window.setTimeout(handAllBack, LATEST_MS);
}

/** Once the page's own code has arrived and it is on screen. */
export function thenTheRest(): void {
  if (root().dataset.opening === undefined) return;
  turn += 1;
  const mine = turn;
  const later = [...document.querySelectorAll<HTMLElement>(LATER)];
  const next = () => {
    if (mine !== turn) return;
    const section = later.shift();
    if (!section) return handAllBack();
    section.style.contentVisibility = "visible";
    afterThisFrame(next);
  };
  afterThisFrame(next);
}

function afterThisFrame(then: () => void): void {
  requestAnimationFrame(() => window.setTimeout(then));
}
