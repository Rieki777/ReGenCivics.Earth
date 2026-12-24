/**
 * AnimationLayer
 *
 * Mounts the page-wide pieces of the complex animation layer:
 *   - sets <html data-season="..."> for the seasonal backdrop
 *   - kicks off the blur-up image loader
 *   - renders the ambient leaf drift layer
 *
 * All of these are no-ops when prefers-reduced-motion is set.
 * The component renders only minimal DOM and never blocks layout.
 */

import { useEffect } from "react";
import {
  useSeasonalTheme,
  useBlurUp,
  useGlobalMagnetic,
  useGlobalRipple,
  useStillWhileTyping,
} from "@/hooks/useAnimationLayer";

export function AnimationLayer() {
  useSeasonalTheme();
  useBlurUp();
  useGlobalMagnetic();
  useGlobalRipple();
  useStillWhileTyping();

  // Re-run blur-up on route changes.
  useEffect(() => {
    const onRouteChange = () => {
      window.setTimeout(() => {
        // Re-flip blur-up images that have loaded
        const imgs = document.querySelectorAll<HTMLImageElement>("img.blur-up:not(.blur-up-loaded)");
        imgs.forEach((img) => {
          if (img.complete && img.naturalWidth > 0) img.classList.add("blur-up-loaded");
        });
      }, 120);
    };
    // Catch both back/forward and React Router pushState navigations
    const origPush = history.pushState.bind(history);
    const origReplace = history.replaceState.bind(history);
    history.pushState = function (...args: Parameters<typeof history.pushState>) {
      origPush(...args);
      onRouteChange();
    };
    history.replaceState = function (...args: Parameters<typeof history.replaceState>) {
      origReplace(...args);
      onRouteChange();
    };
    window.addEventListener("popstate", onRouteChange);
    return () => {
      window.removeEventListener("popstate", onRouteChange);
      history.pushState = origPush;
      history.replaceState = origReplace;
    };
  }, []);

  // The scroll progress ring that lived here is drawn around the back-to-top
  // button now (ScrollToTop): on phones it sat over the words at the right.
  return null;
}
