/**
 * Tells a section once when it is on screen, for the pages that fade their
 * sections in.
 *
 * One observer for all of them, and nobody measures. Each section used to ask
 * where it was (getBoundingClientRect) as its page was put in, and then change
 * its own look, so the browser laid the whole page out again for the next one:
 * two of the seven seconds before /team showed its picture on a phone with a
 * slow line (2026-12-25). The browser answers for every section at once,
 * after the one layout the page needs anyway.
 */

/** A section counts from 30px into the screen, so people see it come in. */
const EDGE = 30;

const waiting = new Map<Element, () => void>();
let observer: IntersectionObserver | null = null;

/**
 * On screen, for the reveal. The first answer comes for every section, seen or
 * not, and there the last 30px count as well: on a page too short to scroll,
 * what stands at its very foot would never come further in.
 */
function onScreen(entry: IntersectionObserverEntry): boolean {
  if (entry.isIntersecting) return true;
  const { rootBounds: screen, boundingClientRect: box } = entry;
  return !!screen && box.top < screen.bottom + EDGE && box.bottom > screen.top;
}

function stopWaiting(element: Element): void {
  if (!waiting.delete(element)) return;
  observer?.unobserve(element);
  if (waiting.size > 0) return;
  observer?.disconnect();
  observer = null;
}

/** Calls `seen` once, when `element` is on screen. The answer stops the waiting. */
export function whenSeen(element: Element, seen: () => void): () => void {
  if (typeof IntersectionObserver === "undefined") {
    seen();
    return () => {};
  }
  observer ??= new IntersectionObserver(
    (entries) => {
      // Every answer, not the last or the first. A link to a section jumps down
      // right after the page draws, and on a slow phone "not in view" and "in
      // view" arrive together, oldest first (2026-12-23: 8 of 8 visits).
      for (const entry of entries) {
        const tell = waiting.get(entry.target);
        if (!tell || !onScreen(entry)) continue;
        stopWaiting(entry.target);
        tell();
      }
    },
    { rootMargin: `0px 0px -${EDGE}px 0px` },
  );
  waiting.set(element, seen);
  observer.observe(element);
  return () => stopWaiting(element);
}
