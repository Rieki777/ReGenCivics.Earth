/**
 * PageBackground Component v5
 * - Uses CSS background-image with background-size: cover for guaranteed full coverage
 * - Separate desktop/mobile images via responsive switching
 * - Smooth parallax scrolling via background-position
 * - Theme-specific particle animations
 * - Themed loading transitions
 * - No more "image shorter than content" issues
 */

import { useEffect, useLayoutEffect, useRef, useState, useMemo } from "react";
import { useFirstPaint, useServerFirstPaint } from "@/lib/firstPaint";
import { scatter } from "@/lib/scatter";

const particleScale = typeof window !== "undefined" && window.innerWidth < 768 ? 1 / 3 : 1;

/**
 * A phone gets the first third of a layer's pieces (particleScale). The server
 * can't see the screen and draws them all, so its copy hides the rest there.
 */
function useWideOnly(count: number): (id: number) => string {
  const serverDraw = useServerFirstPaint();
  return (id) => (serverDraw && id >= Math.round(count / 3) ? " pb-fp-wide" : "");
}

// ─── Theme Animation Types ───────────────────────────────────────────────
export type PageTheme =
  | "forest"
  | "ocean"
  | "garden"
  | "sky"
  | "magic"
  | "cosmos"
  | "cosmos-forest";

/** Per-section overlay config for fine-grained control */
export interface SectionOverlay {
  /** CSS selector or data-section value to identify this section */
  id: string;
  /** Overlay opacity for this section (0-1) */
  opacity: number;
}

interface PageBackgroundProps {
  backgroundImage: string;
  mobileBackgroundImage?: string;
  children: React.ReactNode;
  overlayOpacity?: number;
  parallax?: boolean;
  parallaxSpeed?: number;
  className?: string;
  overlayColor?: string;
  /** Bottom color of the background image for blending (RGB) */
  blendColor?: string;
  /** Theme for page-specific animations */
  theme?: PageTheme;
  /** Per-section overlay opacity values for fine-tuned control.
   *  Each entry maps a section (by order, top to bottom) to its overlay opacity.
   *  Gradient transitions are automatically applied between sections. */
  sectionOverlays?: SectionOverlay[];
  /** Low-res blur placeholder image URL for progressive loading */
  blurPlaceholder?: string;
  /** Mobile low-res blur placeholder */
  mobileBlurPlaceholder?: string;
  /**
   * The top of the full picture, cut from it at the same width, for a tall
   * painting that would otherwise show nothing until all of it arrived
   * (home-mobile.webp was 768 x 11,549 and 747 KB; its top cut is 64 KB). It
   * sits under the full picture at the same scale, so when the full one
   * lands on top nothing visibly changes. "tile-vertical" and
   * "contain-width" scale by width, so the cut needs nothing else. "cover"
   * scales by the box, so it also needs the cut's share of the painting's
   * height (rows cut / rows in the painting, the `TopShare` props).
   */
  topImage?: string;
  mobileTopImage?: string;
  /**
   * With "cover": the top cut sits in a layer holding this share of the box's
   * height, where cover scales it by exactly the factor it scales the full
   * painting (the box's height over the painting's, or its width over the
   * painting's, whichever is larger). Only for a picture placed at the top.
   */
  topImageShare?: number;
  mobileTopImageShare?: number;
  /** Vertical background position offset to hide creases (e.g., "-20%") */
  backgroundPositionY?: string;
  /** When true, background scrolls WITH page content instead of being viewport-fixed.
   *  Use this for pages with tall narrative backgrounds (e.g. Home) so the visual
   *  journey reveals top-to-bottom as the user scrolls. Default is false (fixed). */
  scrollWithPage?: boolean;
  /** How the background image fits inside the container.
   *  "cover" (default) scales the image to cover the entire container, cropping as needed.
   *  "tile-vertical" anchors image to 100% width, preserves aspect ratio, repeats vertically.
   *    Ideal for tall multi-panel illustrations on very tall pages (e.g. Home) where you
   *    want the image at native horizontal resolution (no upscaling or cropping) and the
   *    vertical composition loops back to the top naturally. */
  backgroundFit?: "cover" | "tile-vertical" | "contain-width";
  /** When set, renders a subtle dark "glassy" wash over the whole background
   *  image to improve text legibility without obscuring the art. Accepts
   *  either a boolean (true = default 0.22 opacity) or a number between 0
   *  and 1 for custom opacity. Rendered above the image and below the
   *  per-section overlays. */
  glassOverlay?: boolean | number;
}

// ─── Theme-Specific Animated Particles ───────────────────────────────────

function ForestParticles() {
  const [particles] = useState(() =>
    Array.from({ length: Math.round(30 * particleScale) }, (_, i) => ({
      id: i,
      type: i < 15 ? "firefly" : "leaf",
      left: Math.random() * 100,
      top: Math.random() * 100,
      delay: Math.random() * 15,
      duration: 8 + Math.random() * 20,
      size: i < 15 ? 3 + Math.random() * 4 : 8 + Math.random() * 12,
      opacity: 0.15 + Math.random() * 0.5,
      drift: -30 + Math.random() * 60,
    }))
  );

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-10">
      {particles.map((p) =>
        p.type === "firefly" ? (
          <div
            key={p.id}
            className="absolute rounded-full animate-firefly"
            style={{
              left: `${p.left}%`,
              top: `${p.top}%`,
              width: `${p.size}px`,
              height: `${p.size}px`,
              backgroundColor: "rgba(255, 230, 100, 0.7)",
              boxShadow: `0 0 ${p.size * 3}px rgba(255, 230, 100, 0.5), 0 0 ${p.size * 6}px rgba(255, 200, 50, 0.2)`,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.duration}s`,
            }}
          />
        ) : (
          <div
            key={p.id}
            className="absolute animate-falling-leaf"
            style={{
              left: `${p.left}%`,
              top: `-${p.size}px`,
              width: `${p.size}px`,
              height: `${p.size * 0.7}px`,
              backgroundColor: ["rgba(125, 216, 125, 0.4)", "rgba(180, 220, 100, 0.35)", "rgba(100, 180, 80, 0.3)"][p.id % 3],
              borderRadius: "0 50% 50% 50%",
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.duration}s`,
              opacity: p.opacity,
              ["--drift" as string]: `${p.drift}px`,
            }}
          />
        )
      )}
    </div>
  );
}

// Leaves-only variant used for the middle slice of the landing page (forest
// canopy through community + orchard). Same falling-leaf visual as the leaf
// half of ForestParticles, no fireflies.
function LeavesOnlyParticles() {
  const [particles] = useState(() => {
    const random = scatter(2);
    return Array.from({ length: 20 }, (_, i) => ({
      id: i,
      left: random() * 100,
      top: random() * 100,
      delay: random() * 15,
      duration: 10 + random() * 18,
      size: 8 + random() * 12,
      opacity: 0.2 + random() * 0.45,
      drift: -30 + random() * 60,
      colorIdx: i % 3,
    }));
  });

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-10">
      {particles.map((p) => (
        <div
          key={p.id}
          className="absolute animate-falling-leaf"
          style={{
            left: `${p.left}%`,
            top: `-${p.size}px`,
            width: `${p.size}px`,
            height: `${p.size * 0.7}px`,
            backgroundColor: [
              "rgba(125, 216, 125, 0.4)",
              "rgba(180, 220, 100, 0.35)",
              "rgba(100, 180, 80, 0.3)",
            ][p.colorIdx],
            borderRadius: "0 50% 50% 50%",
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            opacity: p.opacity,
            ["--drift" as string]: `${p.drift}px`,
          }}
        />
      ))}
    </div>
  );
}

function OceanParticles() {
  const [particles] = useState(() => {
    const random = scatter(3);
    return Array.from({ length: Math.round(25 * particleScale) }, (_, i) => ({
      id: i,
      type: i < 10 ? "lightray" : i < 18 ? "fish" : "bubble-tiny",
      left: random() * 100,
      top: random() * 100,
      delay: random() * 12,
      duration: 10 + random() * 20,
      size: i < 10 ? 2 + random() * 3 : i < 18 ? 6 + random() * 8 : 3 + random() * 5,
      opacity: 0.1 + random() * 0.3,
      // A light beam's width and lean. Picked while drawing, they changed every
      // time the page drew again.
      width: 40 + random() * 80,
      lean: -5 + random() * 10,
    }));
  });
  const wideOnly = useWideOnly(25);
  const lightrays = useMemo(() => particles.filter(p => p.type === "lightray"), [particles]);
  const fish = useMemo(() => particles.filter(p => p.type === "fish"), [particles]);
  const bubbles = useMemo(() => particles.filter(p => p.type === "bubble-tiny"), [particles]);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-10">
      {lightrays.map((p) => (
        <div
          key={p.id}
          className={`absolute animate-light-ray${wideOnly(p.id)}`}
          style={{
            left: `${p.left}%`,
            top: 0,
            width: `${p.width}px`,
            height: "40%",
            // Brightest at the top and in the middle, gone at every edge. A plain
            // top-to-bottom fade left two straight sides down the whole painting.
            background: `radial-gradient(ellipse 50% 100% at 50% 0%, rgba(200, 230, 255, ${p.opacity}) 0%, transparent 100%)`,
            transform: `rotate(${p.lean}deg)`,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
          }}
        />
      ))}
      {fish.map((p) => (
        <div
          key={p.id}
          className={`absolute animate-swimming-fish${wideOnly(p.id)}`}
          style={{
            left: `-${p.size * 2}px`,
            top: `${p.top}%`,
            width: `${p.size}px`,
            height: `${p.size * 0.5}px`,
            backgroundColor: ["rgba(100, 200, 255, 0.3)", "rgba(255, 180, 100, 0.25)", "rgba(200, 150, 255, 0.2)"][p.id % 3],
            borderRadius: "60% 40% 40% 60%",
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            opacity: p.opacity,
          }}
        />
      ))}
      {bubbles.map((p) => (
        <div
          key={p.id}
          className={`absolute rounded-full animate-tiny-rise${wideOnly(p.id)}`}
          style={{
            left: `${p.left}%`,
            bottom: 0,
            width: `${p.size}px`,
            height: `${p.size}px`,
            border: "1px solid rgba(200, 230, 255, 0.2)",
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            opacity: p.opacity,
          }}
        />
      ))}
    </div>
  );
}

function GardenParticles() {
  const [particles] = useState(() =>
    Array.from({ length: Math.round(25 * particleScale) }, (_, i) => ({
      id: i,
      type: i < 12 ? "butterfly" : "pollen",
      left: Math.random() * 100,
      top: Math.random() * 100,
      delay: Math.random() * 15,
      duration: 12 + Math.random() * 20,
      size: i < 12 ? 8 + Math.random() * 10 : 2 + Math.random() * 4,
      opacity: 0.15 + Math.random() * 0.4,
      drift: -40 + Math.random() * 80,
    }))
  );
  const butterflies = useMemo(() => particles.filter(p => p.type === "butterfly"), [particles]);
  const pollen = useMemo(() => particles.filter(p => p.type === "pollen"), [particles]);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-10">
      {butterflies.map((p) => (
        <div
          key={p.id}
          className="absolute animate-butterfly"
          style={{
            left: `${p.left}%`,
            top: `${p.top}%`,
            width: `${p.size}px`,
            height: `${p.size * 0.6}px`,
            background: ["rgba(255, 180, 200, 0.4)", "rgba(200, 150, 255, 0.35)", "rgba(255, 220, 100, 0.3)"][p.id % 3],
            borderRadius: "50% 50% 20% 20%",
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            opacity: p.opacity,
            ["--drift" as string]: `${p.drift}px`,
          }}
        />
      ))}
      {pollen.map((p) => (
        <div
          key={p.id}
          className="absolute rounded-full animate-pollen-drift"
          style={{
            left: `${p.left}%`,
            top: `${p.top}%`,
            width: `${p.size}px`,
            height: `${p.size}px`,
            backgroundColor: "rgba(255, 240, 180, 0.5)",
            boxShadow: `0 0 ${p.size * 2}px rgba(255, 240, 180, 0.3)`,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            opacity: p.opacity,
          }}
        />
      ))}
    </div>
  );
}

function SkyParticles() {
  const [particles] = useState(() =>
    Array.from({ length: Math.round(20 * particleScale) }, (_, i) => ({
      id: i,
      type: i < 10 ? "cloud" : "energy",
      left: Math.random() * 100,
      top: Math.random() * 100,
      delay: Math.random() * 15,
      duration: 15 + Math.random() * 25,
      size: i < 10 ? 40 + Math.random() * 80 : 4 + Math.random() * 6,
      opacity: 0.05 + Math.random() * 0.15,
    }))
  );

  const clouds = useMemo(() => particles.filter(p => p.type === "cloud"), [particles]);
  const energies = useMemo(() => particles.filter(p => p.type === "energy"), [particles]);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-10">
      {clouds.map((p) => (
        <div
          key={p.id}
          className="absolute animate-cloud-drift"
          style={{
            left: `-${p.size}px`,
            top: `${p.top}%`,
            width: `${p.size}px`,
            height: `${p.size * 0.4}px`,
            background: `radial-gradient(ellipse, rgba(200, 230, 255, ${p.opacity}) 0%, transparent 70%)`,
            borderRadius: "50%",
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
          }}
        />
      ))}
      {energies.map((p) => (
        <div
          key={p.id}
          className="absolute rounded-full animate-energy-pulse"
          style={{
            left: `${p.left}%`,
            top: `${p.top}%`,
            width: `${p.size}px`,
            height: `${p.size}px`,
            backgroundColor: "rgba(0, 220, 255, 0.4)",
            boxShadow: `0 0 ${p.size * 3}px rgba(0, 220, 255, 0.3)`,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            opacity: p.opacity * 2,
          }}
        />
      ))}
    </div>
  );
}

function MagicParticles() {
  const [particles] = useState(() =>
    Array.from({ length: Math.round(30 * particleScale) }, (_, i) => ({
      id: i,
      type: i < 15 ? "sparkle" : "magic-trail",
      left: Math.random() * 100,
      top: Math.random() * 100,
      delay: Math.random() * 12,
      duration: 6 + Math.random() * 15,
      size: i < 15 ? 3 + Math.random() * 5 : 2 + Math.random() * 3,
      opacity: 0.2 + Math.random() * 0.5,
      drift: -50 + Math.random() * 100,
    }))
  );
  const sparkles = useMemo(() => particles.filter(p => p.type === "sparkle"), [particles]);
  const trails = useMemo(() => particles.filter(p => p.type === "magic-trail"), [particles]);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-10">
      {sparkles.map((p) => (
        <div
          key={p.id}
          className="absolute animate-sparkle"
          style={{
            left: `${p.left}%`,
            top: `${p.top}%`,
            width: `${p.size}px`,
            height: `${p.size}px`,
            backgroundColor: ["rgba(255, 215, 0, 0.6)", "rgba(200, 150, 255, 0.5)", "rgba(100, 255, 200, 0.5)"][p.id % 3],
            boxShadow: `0 0 ${p.size * 2}px ${["rgba(255, 215, 0, 0.4)", "rgba(200, 150, 255, 0.3)", "rgba(100, 255, 200, 0.3)"][p.id % 3]}`,
            borderRadius: "50%",
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
          }}
        />
      ))}
      {trails.map((p) => (
        <div
          key={p.id}
          className="absolute animate-magic-trail"
          style={{
            left: `${p.left}%`,
            top: `${p.top}%`,
            width: `${p.size}px`,
            height: `${p.size * 8}px`,
            background: `linear-gradient(to bottom, rgba(200, 150, 255, ${p.opacity}) 0%, transparent 100%)`,
            borderRadius: "50%",
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            opacity: p.opacity,
            ["--drift" as string]: `${p.drift}px`,
          }}
        />
      ))}
    </div>
  );
}

// Cosmos: shooting stars streaking across a twinkling night sky.
// Mix of slow-drifting twinkles (ambient starlight) and fast diagonal
// shooting-star streaks (rare, bright moments).
function CosmosParticles() {
  const [particles] = useState(() => {
    const random = scatter(1);
    return Array.from({ length: Math.round(26 * particleScale) }, (_, i) => ({
      id: i,
      // 20 twinkles (ambient), 6 shooting stars (moments). Comet count cut
      // roughly in half so the sky mostly twinkles with occasional streaks.
      type: i < 20 ? "twinkle" : "shooting",
      left: random() * 100,
      // Shooting stars start in the upper ~27% of the cosmos container so
      // they visibly originate from the sky, not from the rooftops of the
      // village panel below. Twinkles can be anywhere.
      top: i < 20 ? random() * 100 : random() * 27,
      // Delay window widened so fewer comets are spread across more time,
      // which doubles the average gap between visible streaks.
      delay: random() * 30,
      // Shooters: 6-11s total animation so the brief visible portion
      // (~20% of the keyframe) maps to ~1.2-2.2s of on-screen comet,
      // with long dead time between flashes so the sky mostly twinkles.
      duration: i < 20 ? 3 + random() * 5 : 6 + random() * 5,
      size: i < 20 ? 1.5 + random() * 2.5 : 2 + random() * 2,
      opacity: i < 20 ? 0.3 + random() * 0.5 : 0.7 + random() * 0.3,
      // shooting-star angle: mostly top-left to bottom-right, with variation
      angle: 15 + random() * 25,
      // shooting-star travel distance, shorter so streaks feel like
      // brief flashes rather than full-screen sweeps
      travel: 22 + random() * 24,
      length: 90 + random() * 80,
    }));
  });
  const wideOnly = useWideOnly(26);
  const twinkles = useMemo(() => particles.filter(p => p.type === "twinkle"), [particles]);
  const shooters = useMemo(() => particles.filter(p => p.type === "shooting"), [particles]);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-10">
      {twinkles.map((p) => (
        <div
          key={p.id}
          className={`absolute rounded-full animate-star-twinkle${wideOnly(p.id)}`}
          style={{
            left: `${p.left}%`,
            top: `${p.top}%`,
            width: `${p.size}px`,
            height: `${p.size}px`,
            backgroundColor: "rgba(255, 255, 255, 0.9)",
            boxShadow: `0 0 ${p.size * 3}px rgba(200, 220, 255, 0.6), 0 0 ${p.size * 6}px rgba(180, 200, 255, 0.25)`,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            opacity: p.opacity,
          }}
        />
      ))}
      {shooters.map((p) => (
        <div
          key={p.id}
          className={`absolute animate-shooting-star${wideOnly(p.id)}`}
          style={{
            left: `${p.left}%`,
            top: `${p.top}%`,
            width: `${p.length}px`,
            height: `${p.size}px`,
            background: "linear-gradient(90deg, transparent 0%, rgba(200, 220, 255, 0.25) 30%, rgba(255, 255, 255, 0.95) 85%, rgba(255, 255, 255, 1) 100%)",
            borderRadius: "999px",
            boxShadow: `0 0 ${p.size * 4}px rgba(200, 220, 255, 0.7), 0 0 ${p.size * 8}px rgba(180, 200, 255, 0.3)`,
            opacity: 0,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            animationFillMode: "backwards",
            ["--angle" as string]: `${p.angle}deg`,
            ["--travel" as string]: `${p.travel}vw`,
          }}
        />
      ))}
    </div>
  );
}

// Cosmos + Forest: layered theme for the landing page. Animations are tied
// to the 10-panel vertical illustration of the background:
//   - Top ~12% (the starry village panel): cosmos particles (shooting stars,
//     twinkles)
//   - Next 50% of the page (12% to 62%: the forest canopy, deep forest,
//     community, and orchard panels): falling leaves only
//   - Below 62% (pollinator meadow, underground soil, mycelium, roots to
//     Earth): no particles. The underground and cosmic sections stay still.
// Each inner component renders with absolute inset-0 so it fills whichever
// container wraps it.
function CosmosForestParticles() {
  // Cosmos zone extends to 22% so shooting-star streaks finish their fade-out
  // within the container. Previously h-[12%] clipped comets mid-trajectory and
  // created a visible horizontal line. Leaves still start at 12% (canopy
  // panel), so 12-22% naturally overlaps comets fading + early leaves falling.
  return (
    <>
      <div className="absolute inset-x-0 top-0 h-[22%] overflow-hidden pointer-events-none z-10">
        <CosmosParticles />
      </div>
      <div className="absolute inset-x-0 top-[12%] h-[50%] overflow-hidden pointer-events-none z-10">
        <LeavesOnlyParticles />
      </div>
    </>
  );
}

// Theme particle selector
function ThemeParticles({ theme }: { theme: PageTheme }) {
  switch (theme) {
    case "forest": return <ForestParticles />;
    case "ocean": return <OceanParticles />;
    case "garden": return <GardenParticles />;
    case "sky": return <SkyParticles />;
    case "magic": return <MagicParticles />;
    case "cosmos": return <CosmosParticles />;
    case "cosmos-forest": return <CosmosForestParticles />;
    default: return <ForestParticles />;
  }
}

// ─── Themed Loading Shimmer ──────────────────────────────────────────────

function ThemedLoadingShimmer({ theme, overlayColor }: { theme: PageTheme; overlayColor: string }) {
  const shimmerConfig = useMemo(() => {
    switch (theme) {
      case "forest": return { accent: "rgba(125, 216, 125, 0.15)", icon: "🌿" };
      case "ocean": return { accent: "rgba(100, 200, 255, 0.15)", icon: "🌊" };
      case "garden": return { accent: "rgba(255, 180, 200, 0.15)", icon: "🌸" };
      case "sky": return { accent: "rgba(0, 220, 255, 0.15)", icon: "☁️" };
      case "magic": return { accent: "rgba(200, 150, 255, 0.15)", icon: "✨" };
      case "cosmos": return { accent: "rgba(200, 220, 255, 0.18)", icon: "✨" };
      case "cosmos-forest": return { accent: "rgba(200, 220, 255, 0.18)", icon: "✨" };
      default: return { accent: "rgba(125, 216, 125, 0.15)", icon: "🌿" };
    }
  }, [theme]);

  return (
    <div
      // tap-audit-ok: loading layer inside the page background, painted under the page content
      className="absolute inset-0 z-[1] flex items-center justify-center overflow-hidden"
      style={{ backgroundColor: `rgb(${overlayColor})` }}
    >
      {/* A double-width band that slides (index.css, .bg-loading-sweep):
          a transform runs on the compositor, where background-position
          repainted the whole page every frame until the image arrived. */}
      <div
        className="bg-loading-sweep"
        style={{
          background: `linear-gradient(
            110deg,
            rgba(${overlayColor}, 1) 0%,
            rgba(${overlayColor}, 1) 40%,
            ${shimmerConfig.accent} 50%,
            rgba(${overlayColor}, 1) 60%,
            rgba(${overlayColor}, 1) 100%
          )`,
        }}
      />
      <div className="relative z-10 text-4xl animate-pulse opacity-60">
        {shimmerConfig.icon}
      </div>
    </div>
  );
}

/** A URL safe inside url("...") in a <style> element. */
function cssUrl(url: string): string {
  return url.replace(/["\\<>]/g, encodeURIComponent);
}

// ─── Main Component ──────────────────────────────────────────────────────

// ─── Per-Section Overlay with Gradient Transitions ─────────────────────

/** Where a section sits on the page, in percent of its height, and how strong the veil is over it. */
type VeilSpan = { start: number; mid: number; end: number; opacity: number };

/** The veil over the painting: each section's strength at its middle, easing from one to the next. */
function veil(color: string, spans: VeilSpan[]): string {
  // A slightly lighter start at the very top
  const stops = [`rgba(${color}, ${spans[0].opacity * 0.85}) 0%`];
  spans.forEach((span, i) => {
    stops.push(`rgba(${color}, ${span.opacity}) ${span.mid.toFixed(1)}%`);
    // A smooth transition in the gap before the next section
    const next = spans[i + 1];
    if (next) stops.push(`rgba(${color}, ${(span.opacity + next.opacity) / 2}) ${((span.end + next.start) / 2).toFixed(1)}%`);
  });
  // A strong end, for blending into the footer
  stops.push(`rgba(${color}, ${Math.min(spans[spans.length - 1].opacity * 1.2, 0.92)}) 95%`);
  stops.push(`rgba(${color}, 0.92) 100%`);
  return `linear-gradient(to bottom, ${stops.join(", ")})`;
}

/**
 * The veil in the server's copy of a page (ADR-89). The server can't measure
 * sections, so each gets an equal share of the page. The first screen comes
 * out right, and the app puts in the measured one as it takes over.
 */
function unmeasuredVeil(color: string, sections: SectionOverlay[]): string {
  const share = 100 / sections.length;
  return veil(color, sections.map(({ opacity }, i) => ({ start: i * share, mid: (i + 0.5) * share, end: (i + 1) * share, opacity })));
}

function SectionOverlayLayer({
  overlayColor,
  overlayOpacity,
  sectionOverlays,
}: {
  overlayColor: string;
  overlayOpacity: number;
  sectionOverlays?: SectionOverlay[];
}) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const serverDraw = useServerFirstPaint();
  // A page the server drew already shows its veil, so the app's copy needs
  // its own in the frame that replaces it. Other pages fade in, and measure
  // themselves a moment later.
  const [drawnByServer] = useState(useFirstPaint());

  useLayoutEffect(() => {
    // On mobile: skip the per-scroll DOM query entirely, use a static gradient instead.
    // The getBoundingClientRect() loop on every scroll frame causes layout thrashing on mobile.
    const isMobileDevice = window.innerWidth < 768;
    if (!sectionOverlays || sectionOverlays.length === 0 || !overlayRef.current?.parentElement) return;
    if (isMobileDevice) return;

    let ticking = false;
    const updateOverlay = () => {
      // The layer sits straight inside the page's box, whose own ref is not
      // set yet when this first runs, in the frame the page is put in.
      const container = overlayRef.current?.parentElement;
      if (!container || !overlayRef.current) return;

      const containerHeight = container.scrollHeight;
      if (containerHeight === 0) return;

      // Find all <section> elements inside the content layer
      const sections = container.querySelectorAll(".page-bg-content > section, .page-bg-content > div > section, .page-bg-content > * > section");
      
      if (sections.length === 0 || sectionOverlays.length === 0) {
        // Fallback: use the default gradient
        overlayRef.current.style.background = `linear-gradient(to bottom, rgba(${overlayColor}, ${overlayOpacity * 0.7}) 0%, rgba(${overlayColor}, ${overlayOpacity * 0.55}) 15%, rgba(${overlayColor}, ${overlayOpacity * 0.6}) 50%, rgba(${overlayColor}, ${overlayOpacity * 0.75}) 85%, rgba(${overlayColor}, 0.9) 100%)`;
        return;
      }

      // Map each section to its position percentage and overlay value
      const containerRect = container.getBoundingClientRect();
      const spans = [...sections].map((section, i): VeilSpan => {
        const rect = section.getBoundingClientRect();
        const top = rect.top - containerRect.top;
        const pct = (y: number) => (y / containerHeight) * 100;
        // Use the matching sectionOverlay or fall back to default
        return { start: pct(top), mid: pct(top + rect.height / 2), end: pct(top + rect.height), opacity: sectionOverlays[i]?.opacity ?? overlayOpacity };
      });
      overlayRef.current.style.background = veil(overlayColor, spans);
    };

    const scheduleUpdate = () => {
      if (!ticking) {
        requestAnimationFrame(() => {
          updateOverlay();
          ticking = false;
        });
        ticking = true;
      }
    };

    // Section positions are measured against the container, so scrolling
    // never changes them; only the container's size does (sections loading,
    // a resize). Watch that instead of every scroll frame, which read every
    // section's position and rewrote the page-long gradient as people scrolled.
    if (drawnByServer) updateOverlay();
    const timer = setTimeout(updateOverlay, 100);
    const resizeObserver = new ResizeObserver(scheduleUpdate);
    resizeObserver.observe(overlayRef.current.parentElement);

    return () => {
      clearTimeout(timer);
      resizeObserver.disconnect();
    };
  }, [sectionOverlays, overlayColor, overlayOpacity, drawnByServer]);

  // If no per-section overlays, use the classic static gradient
  if (!sectionOverlays || sectionOverlays.length === 0) {
    return (
      <div
        className="absolute inset-0 z-[3]"
        style={{
          background: `linear-gradient(
            to bottom,
            rgba(${overlayColor}, ${overlayOpacity * 0.7}) 0%,
            rgba(${overlayColor}, ${overlayOpacity * 0.55}) 10%,
            rgba(${overlayColor}, ${overlayOpacity * 0.55}) 30%,
            rgba(${overlayColor}, ${overlayOpacity * 0.6}) 50%,
            rgba(${overlayColor}, ${overlayOpacity * 0.65}) 70%,
            rgba(${overlayColor}, ${overlayOpacity * 0.75}) 90%,
            rgba(${overlayColor}, 1) 100%
          )`,
        }}
      />
    );
  }

  return <div ref={overlayRef} className={`absolute inset-0 z-[3]${serverDraw ? " pb-fp-veil" : ""}`} />;
}

// ─── Main Component ──────────────────────────────────────────────────────

export default function PageBackground({
  backgroundImage,
  mobileBackgroundImage,
  children,
  overlayOpacity = 0.5,
  parallax = true,
  parallaxSpeed = 0.3,
  className = "",
  overlayColor = "26, 71, 42",
  blendColor,
  theme = "forest",
  sectionOverlays,
  blurPlaceholder,
  mobileBlurPlaceholder,
  backgroundPositionY = "top",
  scrollWithPage = false,
  backgroundFit = "cover",
  glassOverlay,
  topImage,
  mobileTopImage,
  topImageShare,
  mobileTopImageShare,
}: PageBackgroundProps) {
  const bgRef = useRef<HTMLDivElement>(null);
  // A page the server drew (ADR-89) shows its picture from the first frame,
  // as the drawn copy does: no shimmer and no fade, or the swap would flash.
  const firstPaint = useFirstPaint();
  const serverDraw = useServerFirstPaint();
  const [bgLoaded, setBgLoaded] = useState(firstPaint);
  const [mobileBgLoaded, setMobileBgLoaded] = useState(firstPaint);
  const [blurLoaded, setBlurLoaded] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);
  const [mobileBgFailed, setMobileBgFailed] = useState(false);
  // Read on the first render (not only in an effect), so the image effects
  // below already know which picture this screen shows.
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== "undefined" && window.innerWidth < 768,
  );

  const effectiveBlendColor = blendColor || overlayColor;

  // Detect mobile viewport
  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  // Preload blur placeholder first (tiny, loads fast). A page the server drew
  // already shows the full picture, so it needs no placeholder.
  const [skipPlaceholder] = useState(firstPaint);
  useEffect(() => {
    if (skipPlaceholder) return;
    const placeholderUrl = isMobile && mobileBlurPlaceholder ? mobileBlurPlaceholder : blurPlaceholder;
    if (placeholderUrl) {
      const img = new window.Image();
      img.onload = () => setBlurLoaded(true);
      img.src = placeholderUrl;
    }
  }, [blurPlaceholder, mobileBlurPlaceholder, isMobile, skipPlaceholder]);

  // Load only the picture this screen shows. Both always loaded before, so a
  // phone on the home page fetched the 1.7 MB desktop painting beside its own
  // 0.7 MB one (Lighthouse, 2026-12-17). Turning a phone to a wide screen
  // loads the other one then.
  const wantsMobileImage = isMobile && !!mobileBackgroundImage;
  useEffect(() => {
    if (wantsMobileImage) return;
    const img = new window.Image();
    img.onload = () => setBgLoaded(true);
    img.onerror = () => setBgFailed(true);
    img.src = backgroundImage;
  }, [backgroundImage, wantsMobileImage]);

  useEffect(() => {
    if (!wantsMobileImage || !mobileBackgroundImage) return;
    const img = new window.Image();
    img.onload = () => setMobileBgLoaded(true);
    img.onerror = () => setMobileBgFailed(true);
    img.src = mobileBackgroundImage;
  }, [mobileBackgroundImage, wantsMobileImage]);

  // JS parallax, translates background at parallaxSpeed so it moves slower than content.
  // Only runs on desktop when parallax=true and scrollWithPage=false.
  // Uses requestAnimationFrame + translateY for GPU-accelerated smooth scroll on all browsers
  // including iOS Safari (which breaks background-attachment: fixed).
  useEffect(() => {
    if (!parallax || scrollWithPage || isMobile) return;
    let ticking = false;
    const update = () => {
      if (!bgRef.current) return;
      bgRef.current.style.transform = `translateY(${window.scrollY * (1 - parallaxSpeed)}px)`;
      ticking = false;
    };
    const handler = () => {
      if (!ticking) {
        requestAnimationFrame(update);
        ticking = true;
      }
    };
    update();
    window.addEventListener("scroll", handler, { passive: true });
    return () => {
      window.removeEventListener("scroll", handler);
      if (bgRef.current) bgRef.current.style.transform = "";
    };
  }, [parallax, scrollWithPage, isMobile, parallaxSpeed]);

  const isLoaded = isMobile && mobileBackgroundImage ? mobileBgLoaded : bgLoaded;
  const isFailed = isMobile && mobileBackgroundImage ? mobileBgFailed : bgFailed;
  const activeImage = isMobile && mobileBackgroundImage ? mobileBackgroundImage : backgroundImage;
  const activePlaceholder = isMobile && mobileBlurPlaceholder ? mobileBlurPlaceholder : blurPlaceholder;
  const activeTop = isMobile && mobileTopImage ? mobileTopImage : topImage;
  const activeTopShare = isMobile && mobileTopImage ? mobileTopImageShare : topImageShare;
  // "cover" needs each cut's share and a picture placed at the top; without
  // them the cut could not land on the full painting's pixels, so it is left out.
  const coverTop = backgroundFit === "cover";
  const topShareCss = (share?: number) => (share ? `${+(share * 100).toFixed(4)}%` : "");
  const showTop =
    !!activeTop &&
    (!coverTop ||
      (backgroundPositionY === "top" &&
        !!topImageShare &&
        (!mobileTopImage || !!mobileTopImageShare)));

  return (
    <div
      className={`relative overflow-hidden ${className}`}
      style={{ backgroundColor: `rgb(${effectiveBlendColor})` }}
    >
      {/* Themed loading shimmer - only show if no blur placeholder and still loading */}
      {!isLoaded && !blurLoaded && !isFailed && <ThemedLoadingShimmer theme={theme} overlayColor={overlayColor} />}

      {/* Blur placeholder layer - shows while full image loads.
          When full image fails, remove blur so placeholder shows at native resolution. */}
      {activePlaceholder && !isLoaded && blurLoaded && (
        <div
          className="absolute inset-0 z-[1] transition-all duration-500 opacity-100"
          style={{
            backgroundImage: `url(${activePlaceholder})`,
            backgroundSize: "cover",
            backgroundPosition: `center ${backgroundPositionY || "top"}`,
            backgroundRepeat: "no-repeat",
            backgroundAttachment: "scroll",
            filter: isFailed ? "none" : "blur(20px)",
            transform: isFailed ? "none" : "scale(1.1)",
          }}
        />
      )}

      {/* Fallback: if no blur placeholder either, show solid color bg */}
      {!activePlaceholder && !isLoaded && isFailed && (
        <div
          className="absolute inset-0 z-[1]"
          style={{ backgroundColor: `rgb(${effectiveBlendColor})` }}
        />
      )}

      {/* Full-res background image layer */}
      {/* scrollWithPage=true: image scrolls 1:1 with content */}
      {/* scrollWithPage=false + parallax=true (default): JS translateY creates smooth depth parallax */}
      {/* The server cannot see the screen, so its copy picks the picture
          with a media query (the same 768px line as isMobile). */}
      {serverDraw && (
        <style
          // Raw text: escaped, the quotes around each /img address break the url().
          dangerouslySetInnerHTML={{
            __html: `.pb-fp-bg{background-image:url("${cssUrl(backgroundImage)}")}${
              mobileBackgroundImage
                ? `@media (max-width:767px){.pb-fp-bg{background-image:url("${cssUrl(mobileBackgroundImage)}")}}`
                : ""
            }${
              showTop && topImage
                ? `.pb-fp-top{background-image:url("${cssUrl(topImage)}")${
                    coverTop ? `;height:${topShareCss(topImageShare)}` : ""
                  }}`
                : ""
            }${
              showTop && mobileTopImage
                ? `@media (max-width:767px){.pb-fp-top{background-image:url("${cssUrl(mobileTopImage)}")${
                    coverTop ? `;height:${topShareCss(mobileTopImageShare)}` : ""
                  }}}`
                : ""
            }${
              // As the app does it: the veil by section from 768px up, none on phones.
              sectionOverlays?.length ? `@media (min-width:768px){.pb-fp-veil{background:${unmeasuredVeil(overlayColor, sectionOverlays)}}}` : ""
            }@media (max-width:767px){.pb-fp-wide{display:none}}`,
          }}
        />
      )}
      {showTop && (
        <div
          aria-hidden="true"
          // tap-audit-ok: decorative background layer behind all content (z-2)
          className={`absolute z-[2] pointer-events-none${serverDraw ? " pb-fp-top" : ""}`}
          style={{
            ...(coverTop
              ? { top: 0, left: 0, right: 0, height: serverDraw ? undefined : topShareCss(activeTopShare) }
              : { inset: "0" }),
            backgroundImage: serverDraw ? undefined : `url(${activeTop})`,
            backgroundSize: coverTop ? "cover" : "100% auto",
            backgroundPosition: "center top",
            backgroundRepeat: "no-repeat",
            backgroundAttachment: "scroll",
          }}
        />
      )}
      <div
        ref={bgRef}
        // tap-audit-ok: decorative background layer behind all content (z-2)
        className={`absolute z-[2] transition-opacity duration-1000 ${
          isLoaded ? "opacity-100" : "opacity-0"
        }${serverDraw ? " pb-fp-bg" : ""}`}
        style={{
          inset: "0",
          backgroundImage: serverDraw ? undefined : `url(${activeImage})`,
          backgroundSize:
            backgroundFit === "tile-vertical" || backgroundFit === "contain-width"
              ? "100% auto"
              : "cover",
          backgroundPosition:
            backgroundFit === "tile-vertical" || backgroundFit === "contain-width"
              ? `center top`
              : `center ${backgroundPositionY || "top"}`,
          backgroundRepeat:
            backgroundFit === "tile-vertical" ? "repeat-y" : "no-repeat",
          backgroundAttachment: "scroll",
          willChange: parallax && !scrollWithPage && !isMobile ? "transform" : "auto",
        }}
      />

      {/* Glassy wash over the whole background. Combines a real backdrop
          blur (so the image feels like it lives BEHIND a glass window)
          with a cool-tinted radial wash and a soft highlight band across
          the top. The blur is intentionally small so content stays
          recognizable while feeling pushed behind glass, and the cool
          tint unifies the whole page without the old dark vignette look.
          Stays above the image and below per-section overlays and
          particles so authored overlays and animated elements remain
          crisp. */}
      {glassOverlay && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-[2] pointer-events-none"
          style={{
            // Minimal blur + slight desaturation = "glass window" feel
            // without destroying the art. Values kept small for mobile
            // GPU performance; browsers without backdrop-filter support
            // just see the cool tint gradient below.
            backdropFilter: "blur(2px) saturate(0.92)",
            WebkitBackdropFilter: "blur(2px) saturate(0.92)",
            background: (() => {
              const base =
                typeof glassOverlay === "number" ? glassOverlay : 0.22;
              const center = Math.max(0, base - 0.08);
              const edge = Math.min(1, base + 0.04);
              // Cool dark blueish radial wash (center lighter so text
              // sits in the calm middle, edges slightly heavier for
              // vignette) + a soft highlight band at the very top to
              // read as a glass reflection.
              return [
                `linear-gradient(180deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0) 18%)`,
                `radial-gradient(ellipse at center, rgba(18, 32, 42, ${center}) 0%, rgba(14, 26, 36, ${base}) 55%, rgba(8, 18, 28, ${edge}) 100%)`,
              ].join(", ");
            })(),
          }}
        />
      )}

      {/* Per-section overlay with gradient transitions */}
      <SectionOverlayLayer
        overlayColor={overlayColor}
        overlayOpacity={overlayOpacity}
        sectionOverlays={sectionOverlays}
      />

      {/* Theme-specific particles. Previously disabled on mobile to avoid
          scroll jank, but every effect (comets, leaves, fireflies, sparkles)
          is CSS-driven so there's no per-frame JS work. Enabling them on
          mobile per Rye's 2026-04-27 ask. The prefers-reduced-motion check
          inside AmbientParticles still suppresses motion for users who
          explicitly opted out. */}
      {/* decor-layer: the particles hold still while someone types
          (lib/stillWhileTyping.ts). display: contents keeps layout as it was. */}
      <div className="decor-layer contents">
        <ThemeParticles theme={theme} />
      </div>

      {/* Content layer */}
      <div className="relative z-20 page-bg-content">
        {children}
      </div>
    </div>
  );
}

export { ForestParticles, OceanParticles, GardenParticles, SkyParticles, MagicParticles, ThemeParticles };
export type { PageBackgroundProps };
