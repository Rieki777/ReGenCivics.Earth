/**
 * RegenIntroGate
 * First-visit overlay that gives newcomers a path into the site:
 * watch a short intro to regeneration, or skip if they already know.
 * Gated by localStorage so it shows once per browser.
 *
 * It covers the page, so the keyboard belongs in it: focus goes to the window
 * itself (a ring on its close button would greet everybody on a phone), Tab
 * stays inside and Escape closes it. Until 2026-12-25 the keyboard was left on
 * the page behind, 97 Tabs away from "Close intro" on /team.
 */

import { useEffect, useLayoutEffect, useState } from "react";
import { Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlayerFrame } from "@/components/PlayerFrame";
import { usePanel } from "@/hooks/usePanel";
import { introSeen, tappedEarly, useFirstPaint, useServerFirstPaint } from "@/lib/firstPaint";
import { onYouTube, youtubePlayerUrl, youtubeStill } from "@/lib/youtube";

const STORAGE_KEY = "regen-intro-seen";
const VIDEO_ID = "GMLyhJw4Bps";

export function RegenIntroGate() {
  // On a page the server drew (ADR-89) the dialog is already on screen for a
  // first visit, so it opens on the first render, not in an effect a frame
  // later. The server draws it open, and its inline script hides it from
  // anyone who has seen it (data-fp-intro on <html>).
  const firstPaint = useFirstPaint();
  const serverDraw = useServerFirstPaint();
  const [open, setOpen] = useState(() => serverDraw || (firstPaint && !introSeen()));
  // "What is Regeneration?" tapped on the drawn copy before the app loaded.
  const [showVideo, setShowVideo] = useState(() => !serverDraw && open && tappedEarly("intro-video"));

  useEffect(() => {
    if (typeof window === "undefined" || open) return;
    try {
      const seen = localStorage.getItem(STORAGE_KEY);
      if (!seen) setOpen(true);
    } catch {
      // localStorage blocked, show once per session instead of failing closed
      setOpen(true);
    }
    // Runs once, on mount; `open` is only its starting value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dismiss = () => {
    try {
      localStorage.setItem(STORAGE_KEY, "true");
    } catch {
      /* ignore */
    }
    // The server's copy of the page draws the same dialog under this one (ADR-89).
    document.documentElement.removeAttribute("data-fp-intro");
    setOpen(false);
    setShowVideo(false);
  };

  const panel = usePanel(open, dismiss);
  // Before usePanel looks for a first button to go to.
  useLayoutEffect(() => {
    if (open) panel.current?.focus({ preventScroll: true });
  }, [open, panel]);

  if (!open) return null;

  return (
    <div
      ref={panel}
      tabIndex={-1}
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-[#0d2818]/95 backdrop-blur-md p-4 outline-none"
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to ReGen Civics"
      data-fp-intro-dialog={serverDraw ? "" : undefined}
    >
      <div className="relative w-full max-w-2xl bg-[#1a472a] border border-[#7dd87d]/30 rounded-2xl shadow-2xl overflow-hidden">
        <button
          onClick={dismiss}
          data-fp-tap="intro-close"
          aria-label="Close intro"
          // no-touch-extend: the hub's touch rule makes buttons position:
          // relative on phones, which dropped this one into the flow above
          // the photo (welcome-gate story, 2026-12-17).
          className="no-touch-extend absolute top-3 left-3 z-10 w-9 h-9 rounded-full bg-white/10 border border-white/15 text-white/80 hover:text-white hover:bg-white/20 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7dd87d]"
        >
          <X className="w-[18px] h-[18px]" />
        </button>

        {showVideo ? (
          <div className="p-4 md:p-6">
            <div className="aspect-video w-full rounded-xl overflow-hidden bg-black mb-4">
              <PlayerFrame
                src={youtubePlayerUrl(VIDEO_ID)}
                title="What is Regeneration?"
                picture={youtubeStill(VIDEO_ID)}
                elsewhere={onYouTube(VIDEO_ID)}
              />
            </div>
            <div className="flex justify-end">
              <Button
                onClick={dismiss}
                className="bg-[#7dd87d] text-[#0d2818] hover:bg-[#9de89d] font-bold"
              >
                Enter the site
              </Button>
            </div>
          </div>
        ) : (
          <div>
            <div className="relative h-52 sm:h-64 md:h-72 w-full overflow-hidden">
              <picture>
                <source
                  media="(max-width: 640px)"
                  srcSet="/images/backgrounds/community-hero-mobile.webp"
                />
                {/* The largest thing on a first visit's first screen (Lighthouse's
                    LCP on most hub pages). index.html preloads it too. */}
                <img
                  src="/images/backgrounds/community-hero.webp"
                  alt="A sunlit path opening into a living, tree-grown gathering circle"
                  className="absolute inset-0 w-full h-full object-cover"
                  fetchPriority="high"
                  // The server's copy is hidden from returning visitors; lazy
                  // keeps a hidden image from downloading (ADR-89).
                  loading={serverDraw ? "lazy" : undefined}
                />
              </picture>
              {/* top scrim so the close button stays legible over bright sky */}
              <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-[#0d2818]/70 to-transparent" />
              {/* bottom fade merges the photo into the card surface */}
              <div className="absolute inset-0 bg-gradient-to-t from-[#1a472a] via-[#1a472a]/5 to-transparent" />
            </div>

            <div className="relative -mt-12 sm:-mt-14 flex justify-center">
              <div className="relative w-24 h-24 sm:w-28 sm:h-28">
                <div className="absolute inset-0 rounded-full bg-[#1a472a] blur-md opacity-90" />
                {/* 288px covers the 112px circle on 2.5x screens; the 512px original is 351 KB. */}
                <img
                  src="/images/logos/regen-civics-emblem-288.webp"
                  width={288}
                  height={288}
                  alt="ReGen Civics"
                  className="relative w-full h-full object-contain drop-shadow-xl"
                  loading={serverDraw ? "lazy" : undefined}
                />
              </div>
            </div>

            <div className="px-6 md:px-10 pb-6 md:pb-10 pt-3 text-center">
              <h2
                className="text-2xl md:text-3xl font-bold text-white mb-2"
                style={{ fontFamily: "var(--font-display, system-ui)" }}
              >
                Welcome to ReGen Civics
              </h2>
              <p className="text-[#7dd87d] text-[11px] md:text-xs font-bold uppercase tracking-[0.2em] mb-3">
                ReGen is short for Regeneration
              </p>
              <p className="text-white/75 text-sm md:text-base max-w-md mx-auto mb-2">
                We're an in-real-life game for healing land and community.
              </p>
              <p className="text-white/70 text-sm max-w-md mx-auto mb-8">
                Here's a short video that was shared with us. We think they did a beautiful job sharing what the word "regeneration" means. Or jump right on in if you already know the word.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <Button
                  onClick={dismiss}
                  data-fp-tap="intro-close"
                  className="bg-[#7dd87d] text-[#0d2818] hover:bg-[#9de89d] font-bold"
                >
                  Skip, I'm ready
                </Button>
                <Button
                  onClick={() => setShowVideo(true)}
                  data-fp-tap="intro-video"
                  variant="outline"
                  className="border-[#7dd87d] text-[#7dd87d] hover:bg-[#7dd87d]/10 hover:text-[#7dd87d]"
                >
                  <Play className="w-4 h-4 mr-2" />
                  What is Regeneration?
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
