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
    let last = window.scrollY;
    let moving = false;
    let timer = 0;
    const judge = () => {
      const y = window.scrollY;
      // On a short page the top is the first third of what it scrolls. Miss
      // that taught this: a short admin tab never scrolled past 400px, so the
      // shortcuts button never stepped aside and sat over its last rows'
      // buttons on phones (signed-in walk, 2026-12-25).
      const top = Math.min(firstScreen, (document.documentElement.scrollHeight - window.innerHeight) / 3);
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
    const onScroll = () => {
      // A fallback for browsers without scrollend, and for a scroll that never
      // sends one: settle 200ms after the last scroll event.
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, 200);
      if (moving) return;
      moving = true;
      requestAnimationFrame(judge);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scrollend", settle, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("scrollend", settle);
      window.clearTimeout(timer);
    };
  }, [firstScreen]);
  useEffect(() => setReadingDown(false), [location]);
  return readingDown;
}
