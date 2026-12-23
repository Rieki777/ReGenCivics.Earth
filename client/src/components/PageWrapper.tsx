/**
 * PageWrapper. Wraps page content with a mount-fade transition to prevent
 * flash-of-unstyled-content (FOUC) during hydration.
 * Also serves as a natural slot for per-page Suspense boundaries.
 */
import { useState, useEffect, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ReadingProgressBar } from "./ReadingProgressBar";
import { Breadcrumbs } from "./Breadcrumbs";
import { useLocation } from "wouter";
import { shouldShowConfetti, currentSeasonFromDate } from "@/lib/seasonalConfetti";
import { useFirstPaint } from "@/lib/firstPaint";

const SEASON_COLORS: Record<string, string[]> = {
  spring: ["#7dd87d", "#4a7c59", "#9de89d"],
  summer: ["#ffd700", "#d4a574", "#7dd87d"],
  autumn: ["#d4a574", "#8b6914", "#ffd700"],
  winter: ["#f0ebe3", "#4a7c59", "#7dd87d"],
};

function SeasonalConfettiOverlay() {
  const season = currentSeasonFromDate();
  const colors = SEASON_COLORS[season] ?? SEASON_COLORS.spring;
  const particles = Array.from({ length: 20 }, (_, i) => ({
    id: i,
    x: Math.random() * 100,
    color: colors[i % colors.length],
    delay: Math.random() * 0.8,
    size: 4 + Math.random() * 4,
  }));
  return (
    <div className="fixed inset-0 pointer-events-none z-[200]" aria-hidden="true">
      {particles.map((p) => (
        <div
          key={p.id}
          className="absolute rounded-full"
          style={{
            left: `${p.x}%`,
            top: "-5%",
            width: p.size,
            height: p.size,
            backgroundColor: p.color,
            animation: `confetti-fall 2.5s ease-in ${p.delay}s forwards`,
          }}
        />
      ))}
    </div>
  );
}

interface PageWrapperProps {
  children: ReactNode;
  className?: string;
}

// Segments whose URL outlived the page's name. /fund kept its address when the
// fund became the cooperative (ADR-62), so its crumb reads the page
// name, matching the SEO breadcrumbs in Fund.tsx. Village OS keeps its
// capitals (ADR-69), and /village-os/host reads as what it is.
const SEGMENT_LABELS: Record<string, string> = {
  fund: "The Cooperative",
  "village-os": "Village OS",
  host: "Ask to host",
};

export function PageWrapper({ children, className }: PageWrapperProps) {
  // A page the server drew (ADR-89) starts visible, as it was drawn.
  const firstPaint = useFirstPaint();
  const [mounted, setMounted] = useState(firstPaint);
  const [location] = useLocation();
  const crumbs = location === "/" ? [] : location.split("/").filter(Boolean).map((seg, i, arr) => ({
    label: SEGMENT_LABELS[seg] ?? seg.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()),
    href: i < arr.length - 1 ? "/" + arr.slice(0, i + 1).join("/") : undefined,
  }));

  const [confetti, setConfetti] = useState(false);

  useEffect(() => {
    setMounted(true);
    // Restore high-contrast mode from localStorage
    try {
      if (localStorage.getItem("rc-contrast-mode") === "high") document.documentElement.dataset.contrast = "high";
    } catch {
      /* storage blocked: the page draws in the usual contrast */
    }
    // Seasonal confetti on transition days
    if (shouldShowConfetti()) {
      setConfetti(true);
      setTimeout(() => setConfetti(false), 3000);
    }
  }, []);

  return (
    <>
      <ReadingProgressBar />
      {crumbs.length > 0 && (
        <div className="container px-4 pt-4">
          <Breadcrumbs crumbs={crumbs} />
        </div>
      )}
      <div id="live-announcer" aria-live="polite" role="status" className="sr-only" />
      {confetti && <SeasonalConfettiOverlay />}
      <div
        // tap-audit-ok: whole-page fade-in wrapper; its hit-box IS the page content
        className={cn(
          "transition-opacity duration-150",
          mounted ? "opacity-100" : "opacity-0",
          className
        )}
      >
        {children}
      </div>
    </>
  );
}
