import { useEffect, useState } from "react";
import { useLocation } from "wouter";

/**
 * True while someone reads down a page, past its first screen (pass 0 to step
 * aside as soon as they start). A control that
 * floats over the page (the phone's shortcuts button) steps aside then, and
 * comes back at the top of the page and as soon as they scroll back up: the
 * back-to-top button's rule (ScrollToTop.tsx), the other way round.
 *
 * Which way someone is going is read once as a scroll starts (in a frame) and
 * once when it ends, never per scroll event (STEERING.md section 13), and
 * React renders only when the answer changes. A new page starts at the top.
 */
export function useReadingDown(firstScreen = 400): boolean {
  const [location] = useLocation();
  const [readingDown, setReadingDown] = useState(false);
  useEffect(() => {
    // Not read from the page: asking where it stands while it is being put in
    // makes the browser lay it out then and there (a quarter of a second on a
    // phone). The first scroll is compared with the top, and its end sets it right.
    let last = 0;
    let moving = false;
    let timer = 0;
    // The page's own scroller: the window, or a box that fills most of the
    // screen. Miss that taught this: the admin scrolls inside such a box, the
    // window never moves there, and its speed dial never stepped aside over
    // five admin tabs on phones (signed-in walk, 2026-12-25). Scroll events
    // don't bubble, so they are caught on their way down to the box; nothing
    // is read from the page until somebody scrolls.
    let scroller: Element | null = null;
    const follow = (target: EventTarget | null) => {
      const el =
        target === document || target === window ? document.scrollingElement ?? document.documentElement
        : target instanceof Element && target.clientHeight >= window.innerHeight * 0.6 ? target
        : null;
      if (el && el !== scroller) {
        scroller = el;
        last = 0;
      }
      return el;
    };
    const judge = () => {
      if (!scroller) return;
      const y = scroller.scrollTop;
      if (y <= firstScreen) setReadingDown(false);
      else if (y > last + 2) setReadingDown(true);
      else if (y < last - 2) setReadingDown(false);
      last = y;
    };
    const settle = () => {
      window.clearTimeout(timer);
      moving = false;
      judge();
    };
    const onScroll = (e: Event) => {
      if (!follow(e.target)) return;
      // A fallback for browsers without scrollend, and for a scroll that never
      // sends one: settle 200ms after the last scroll event.
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, 200);
      if (moving) return;
      moving = true;
      requestAnimationFrame(judge);
    };
    const onScrollEnd = (e: Event) => {
      if (follow(e.target)) settle();
    };
    const options = { capture: true, passive: true } as const;
    document.addEventListener("scroll", onScroll, options);
    document.addEventListener("scrollend", onScrollEnd, options);
    return () => {
      document.removeEventListener("scroll", onScroll, options);
      document.removeEventListener("scrollend", onScrollEnd, options);
      window.clearTimeout(timer);
    };
  }, [firstScreen]);
  useEffect(() => setReadingDown(false), [location]);
  return readingDown;
}
