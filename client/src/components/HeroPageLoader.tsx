/**
 * HeroPageLoader - Shows TaoSpinner with quotes while hero page loads.
 * Preloads background image(s) and waits for initial data before revealing content.
 * Used on the 5 hero pages: Home, Fund, Land, Ally, Play.
 *
 * The quote moment greets the first hero page someone opens in a visit. After
 * that, going back to Home or moving between Fund, Land, Ally and Play shows
 * the page at once: the 800ms minimum and the fade made every return trip wait
 * well over a second (STEERING.md section 13).
 */
import { useState, useEffect, useCallback, ReactNode } from "react";
import { TaoSpinner, quoteShownFor } from "./TaoSpinner";
import { useFirstPaint } from "@/lib/firstPaint";

const QUOTE_SEEN_KEY = "hero-quote-seen";

function quoteSeenThisVisit(): boolean {
  try {
    return sessionStorage.getItem(QUOTE_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function markQuoteSeen() {
  try {
    sessionStorage.setItem(QUOTE_SEEN_KEY, "1");
  } catch {
    /* storage blocked: the quote shows again next time, nothing else changes */
  }
}

export function HeroPageLoader(props: HeroPageLoaderProps) {
  // Read once per mount: a page that started with the quote keeps it until it reveals.
  // A page the server drew (ADR-89) is already showing its words, so the
  // quote would cover them; it greets the next hero page instead.
  const firstPaint = useFirstPaint();
  const [skipQuote] = useState(() => firstPaint || quoteSeenThisVisit());
  if (skipQuote) return <>{props.children}</>;
  return <HeroQuoteLoader {...props} />;
}

interface HeroPageLoaderProps {
  children: ReactNode;
  /** Background image URL(s) to preload before showing content */
  images: string[];
  /** Additional loading flag (e.g. from tRPC query) */
  dataLoading?: boolean;
  /** Minimum time to show the loader in ms (prevents flash) */
  minDisplayTime?: number;
}

function HeroQuoteLoader({
  children,
  images,
  dataLoading = false,
  minDisplayTime = 800,
}: HeroPageLoaderProps) {
  const [imagesReady, setImagesReady] = useState(false);
  const [minTimeElapsed, setMinTimeElapsed] = useState(false);
  const [revealed, setRevealed] = useState(false);

  // Preload all images with mounted guard to prevent React error #185
  useEffect(() => {
    if (images.length === 0) {
      setImagesReady(true);
      return;
    }

    let mounted = true;
    // Pick only the image that matches the current viewport so phones do not
    // download the full-resolution desktop hero. Callers pass [desktop, mobile]
    // in that order; we pick the last entry on narrow screens.
    const isMobile = window.matchMedia("(max-width: 767px)").matches;
    const toPreload = images.length > 1 ? (isMobile ? [images[images.length - 1]] : [images[0]]) : images;
    let loaded = 0;
    const total = toPreload.length;
    const onDone = () => {
      loaded++;
      if (loaded >= total && mounted) setImagesReady(true);
    };

    toPreload.forEach((src) => {
      const img = new window.Image();
      img.onload = onDone;
      img.onerror = onDone;
      img.src = src;
    });

    // Don't hold the quote loader hostage to slow hero images on cellular.
    // After 2.5s, consider images "ready" and let the page reveal; the hero
    // background fades in progressively underneath via PageBackground.
    const safety = setTimeout(() => { if (mounted) setImagesReady(true); }, 2500);
    return () => { mounted = false; clearTimeout(safety); };
  }, [images]);

  // Minimum display time so the spinner doesn't flash. The quote may have been
  // up already while the page's own code was on its way; that time counts.
  useEffect(() => {
    const timer = setTimeout(() => setMinTimeElapsed(true), Math.max(0, minDisplayTime - quoteShownFor()));
    return () => clearTimeout(timer);
  }, [minDisplayTime]);

  // Once this page has revealed, later hero pages in this visit skip the quote.
  useEffect(() => {
    if (revealed) markQuoteSeen();
  }, [revealed]);

  // Reveal when everything is ready
  useEffect(() => {
    if (imagesReady && minTimeElapsed && !dataLoading) {
      // Small delay for the fade transition to feel smooth
      const timer = setTimeout(() => setRevealed(true), 50);
      return () => clearTimeout(timer);
    }
  }, [imagesReady, minTimeElapsed, dataLoading]);

  // Absolute cap: the quote loader never holds longer than 3s, even if a
  // tRPC query or a hero image is still pending. Keeps the loved quote moment
  // while guaranteeing fast time-to-content on slow connections.
  useEffect(() => {
    const cap = setTimeout(() => setRevealed(true), 3000);
    return () => clearTimeout(cap);
  }, []);

  // Once revealed and fade-out complete, remove the loader from the DOM entirely
  // to free up the compositing layer on mobile Safari
  const [loaderDismissed, setLoaderDismissed] = useState(false);

  return (
    <>
      {/* Loading screen - removed from DOM after fade to free GPU layers.
          It looks like App.tsx's PageLoader, which it follows, and stands in
          the same place: the quote half a screen below the header, or, on a
          phone held sideways, between the header and the bar at the foot. Both
          stay in reach over it. */}
      {!loaderDismissed && (
        <div
          className={`fixed inset-x-0 top-0 h-screen pt-[calc(8rem+2px+2*env(safe-area-inset-top,0px))] [@media(max-height:460px)]:pt-[calc(4rem+1px+env(safe-area-inset-top,0px))] [@media(max-height:460px)]:pb-16 z-40 bg-gradient-to-b from-[#0d2818] to-[#1a472a] flex items-center justify-center transition-opacity duration-700 ${
            revealed ? "opacity-0 pointer-events-none" : "opacity-100"
          }`}
          onTransitionEnd={() => {
            if (revealed) setLoaderDismissed(true);
          }}
        >
          <TaoSpinner size={72} showQuote fullPage={false} />
        </div>
      )}

      {/* Page content */}
      <div
        // tap-audit-ok: page-reveal wrapper; its hit-box IS the page content
        className={`transition-opacity duration-500 ${
          revealed ? "opacity-100" : "opacity-0"
        }`}
      >
        {children}
      </div>
    </>
  );
}
