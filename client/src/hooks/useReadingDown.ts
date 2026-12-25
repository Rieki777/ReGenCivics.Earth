import { useEffect, useState } from "react";
import { useLocation } from "wouter";

/**
 * True while someone reads down a page, past its first screen (or the first
 * third of a page too short to have one). A control that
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
    // The page's own scroller: the window, or a box that fills most of the
    // screen. Miss that taught this: the admin scrolls inside such a box, the
    // window never moved, and the shortcuts button never stepped aside over
    // seven admin tabs on phones (signed-in walk, 2026-12-25). Scroll events
    // don't bubble, so they are caught on their way down to the box.
    const windowScroller = () => document.scrollingElement ?? document.documentElement;
    const pageScroller = (target: EventTarget | null): Element | null => {
      if (target === document || target === window) return windowScroller();
      if (target instanceof Element && target.clientHeight >= window.innerHeight * 0.6) return target;
      return null;
    };
    let scroller: Element = windowScroller();
    let last = scroller.scrollTop;
    let moving = false;
    let timer = 0;
    const follow = (target: EventTarget | null) => {
      const el = pageScroller(target);
      if (el && el !== scroller) {
        scroller = el;
        last = el.scrollTop;
      }
      return el;
    };
    const judge = () => {
      const y = scroller.scrollTop;
      // On a short page the top is the first third of what it scrolls. Miss
      // that taught this: a short admin tab never scrolled past 400px, so the
      // shortcuts button sat over its last rows' buttons on phones.
      const top = Math.min(firstScreen, (scroller.scrollHeight - scroller.clientHeight) / 3);
      if (y <= top) setReadingDown(false);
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
