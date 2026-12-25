/**
 * ScrollToTop - Scrolls to top of page on route change
 * Also provides a floating "back to top" button on long pages, with how far
 * down the page you are drawn as a ring around it.
 *
 * The button shows only once someone has scrolled past 500px and is scrolling
 * back up, and hides again when they read on, so nothing floats over the
 * words of someone reading down. It replaces two things that did: the arrow,
 * shown whenever the page was past 500px, and a separate progress ring at the
 * right edge (AnimationLayer). On phones the ring covered words at the right
 * and the arrow covered filters and card text at the left (/ally, /tools,
 * 2026-12-23).
 */
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useLocation } from "wouter";
import { ArrowUp } from "lucide-react";
import { useFirstPaint } from "@/lib/firstPaint";

/** How long a page opened at a section goes back to it when its height changes. */
const HOLD_MS = 5_000;

/**
 * Opened by a link or an address, a page is at its top, and asking it to go
 * there lays it out while it is still being put in. Reloaded, or come back to
 * from another site, it may not be: Chrome puts it back where it was, as far
 * down as the loading screen goes. Left alone it opened 145px down, with its
 * menu out of sight (37 of 43 reloads, a reader's find of 2026-12-25).
 */
const openedAtItsTop = () =>
  (performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "navigate";

export function ScrollToTop() {
  const [location] = useLocation();
  // Past 500px (the marker below), and scrolling up rather than reading on.
  const [beyond, setBeyond] = useState(false);
  const [goingUp, setGoingUp] = useState(false);
  const showButton = beyond && goingUp;
  const ringRef = useRef<HTMLSpanElement>(null);

  // A page the server drew (ADR-89) is on screen before the app starts, and
  // someone may be reading further down it by then. The page hasn't changed, so
  // the app's own start doesn't scroll. The browser has already been to a hash
  // that the drawn page has.
  const alreadyThere = useRef(useFirstPaint());
  /** The app's own start. */
  const starting = useRef(true);

  // Scroll to top on route change, UNLESS the URL carries a hash fragment.
  // When there's a hash (e.g. /bionomics#local-food-economies), scroll to that
  // section instead of clobbering the anchor with a jump to the top. Long pages
  // mount sections asynchronously, and a lazy page (/season2) can take more
  // than two seconds to arrive on a slow phone, so retry for up to ten seconds,
  // and stop as soon as the person scrolls on their own.
  //
  // Then hold the place while the page settles. On a first visit the site's
  // fonts and the last answers come in after the jump, and what is above the
  // section grows: the letter about new dates opened /season-schedule#weeks
  // 380px short of them on a phone (UI audit, 2026-12-23).
  //
  // A tap counts as moving only from then on. Before the section is there it is
  // a first visitor closing the welcome, and letting go at that left them at
  // the top of the page (9 of 9 on a slow phone, same day).
  useEffect(() => {
    const hash = typeof window !== "undefined" ? window.location.hash : "";
    const atStart = starting.current;
    starting.current = false;
    if (alreadyThere.current) {
      alreadyThere.current = false;
      if (hash.length < 2 || document.getElementById(decodeURIComponent(hash.slice(1)))) return;
    }
    if (hash && hash.length > 1) {
      const id = decodeURIComponent(hash.slice(1));
      /** Where our own jump left the page, and the section on it. */
      let y = 0;
      let top = 0;
      const scrollToHash = () => {
        const el = document.getElementById(id);
        if (el) {
          el.scrollIntoView({ behavior: "instant", block: "start" });
          y = window.scrollY;
          top = el.getBoundingClientRect().top;
          return true;
        }
        return false;
      };
      const theirs = ["wheel", "touchmove", "keydown"] as const;
      let attempts = 0;
      let timer = 0;
      let settled = 0;
      let grows: ResizeObserver | null = null;
      const stop = () => {
        window.clearInterval(timer);
        window.clearTimeout(settled);
        grows?.disconnect();
        for (const type of [...theirs, "pointerdown"]) window.removeEventListener(type, stop);
      };
      const hold = () => {
        window.clearInterval(timer);
        if (typeof ResizeObserver === "undefined") return stop();
        window.addEventListener("pointerdown", stop, { passive: true });
        grows = new ResizeObserver(() => {
          const now = document.getElementById(id)?.getBoundingClientRect().top;
          if (Math.abs(window.scrollY - y) > 2) {
            // The browser moved the page to keep the section where it is, or a
            // screen reader or a search in the page moved it with no input event.
            if (now === undefined || Math.abs(now - top) > 2) return stop();
            y = window.scrollY;
            return;
          }
          scrollToHash();
        });
        grows.observe(document.body);
        settled = window.setTimeout(stop, HOLD_MS);
      };
      for (const type of theirs) window.addEventListener(type, stop, { passive: true });
      if (scrollToHash()) hold();
      else {
        timer = window.setInterval(() => {
          attempts += 1;
          if (scrollToHash()) hold();
          else if (attempts >= 100) stop();
        }, 100);
      }
      return stop;
    }
    if (!atStart || !openedAtItsTop()) window.scrollTo({ top: 0, behavior: "instant" });
  }, [location]);

  // Show the button once the page has scrolled past 500px. A marker covering
  // the top 500px of the page tells us through an IntersectionObserver, so
  // scrolling runs no handler at all; reading window.scrollY in a scroll
  // handler made the browser finish its layout work inside every scroll event.
  // The marker spans the whole distance, so a jump across it (a link to an
  // anchor, the scroll to top on a new page) always flips it, even on a
  // screen shorter than 500px.
  const markerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const marker = markerRef.current;
    if (!marker || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => {
      setBeyond(!entry.isIntersecting);
    });
    io.observe(marker);
    return () => io.disconnect();
  }, []);

  // Which way someone is going: read once as a scroll starts (in a frame)
  // and once when it ends, never per scroll event (STEERING.md section 13).
  // React renders only when the direction changes. The ring's fill is written
  // straight to the element when a scroll ends.
  useEffect(() => {
    // Not read from the page: that lays it out while it is still being put in.
    // The first scroll is compared with the top, and its end sets it right.
    let last = 0;
    let moving = false;
    let timer = 0;
    const settle = () => {
      window.clearTimeout(timer);
      moving = false;
      const y = window.scrollY;
      const room = document.documentElement.scrollHeight - document.documentElement.clientHeight;
      ringRef.current?.style.setProperty("--progress", String(room > 0 ? Math.min(1, Math.max(0, y / room)) : 0));
      if (y < last - 2) setGoingUp(true);
      else if (y > last + 2) setGoingUp(false);
      last = y;
    };
    const onScroll = () => {
      // A fallback for browsers without scrollend, and for a scroll that
      // never sends one: settle 200ms after the last scroll event.
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, 200);
      if (moving) return;
      moving = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        if (y > last + 2) setGoingUp(false);
        else if (y < last - 2) setGoingUp(true);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scrollend", settle, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("scrollend", settle);
      window.clearTimeout(timer);
    };
  }, []);
  // A new page starts reading down.
  useEffect(() => setGoingUp(false), [location]);

  const scrollToTop = (e: MouseEvent<HTMLButtonElement>) => {
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: still ? "instant" : "smooth" });
    // Pressed from the keyboard (a click with no pointer has detail 0): the
    // button hides at the top, so focus goes to the start of the page's main
    // part, where the skip link leads, not to a button that is gone.
    if (e.detail === 0) {
      const main = document.getElementById("main-content");
      if (main) {
        if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
        main.focus({ preventScroll: true });
      }
    }
  };

  return (
    <>
    <div ref={markerRef} aria-hidden="true" className="pointer-events-none absolute left-0 top-0 h-[500px] w-px" />
    <button
      onClick={scrollToTop}
      style={{ left: "calc(env(safe-area-inset-left, 0px) + 1rem)" }}
      className={`tap-44 no-touch-extend fixed bottom-[calc(9.5rem+env(safe-area-inset-bottom,0px))] md:bottom-20 left-4 z-40 w-11 h-11 rounded-full bg-[#1a472a]/90 backdrop-blur-sm text-[#7dd87d] shadow-lg hover:bg-[#1a472a] transition-[opacity,translate,background-color] duration-200 motion-reduce:transition-none flex items-center justify-center ${
        showButton
          ? "opacity-100 translate-y-0"
          : "opacity-0 translate-y-5 pointer-events-none"
      }`}
      // Hidden, it is out of the Tab order and out of the screen reader's way.
      tabIndex={showButton ? 0 : -1}
      aria-hidden={!showButton}
      aria-label="Scroll to top"
      title="Back to top"
    >
      <span ref={ringRef} aria-hidden="true" className="scroll-top-ring" />
      <ArrowUp className="w-5 h-5" />
    </button>
    </>
  );
}
