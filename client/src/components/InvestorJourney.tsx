/**
 * TakePartJourney: "How to take part" in the cooperative, as a short quest.
 * Shows each step as a checkable milestone; progress stays in this browser
 * (localStorage) and nowhere else.
 *
 * The file keeps its old name so imports do not churn during the Phase 0 copy
 * rewrite. Until 2026-09-27 it was the "Investor Quest": explore the
 * portfolio, submit investor information, "track your portfolio". The
 * cooperative accepts no money and has no portfolio, so the steps now lead to
 * the design, an open session, the interest form and the community forum.
 * It uses a fresh storage key, so old investor-journey progress never shows up
 * against the new steps.
 */
import { useState, useEffect } from "react";
import {
  BookOpen, MessageSquare, PenLine, Users,
  CheckCircle2, Circle, ArrowRight, Sparkles
} from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { AnimatedSection } from "@/components/AnimatedSection";
import { SHADE_TO_EDGES, WordShade } from "@/components/WordShade";
import { earlyTaps } from "@/lib/firstPaint";

type JourneyStep = {
  id: string;
  title: string;
  description: string;
  action: string;
  href: string;
  icon: typeof BookOpen;
  color: string;
};

const journeySteps: JourneyStep[] = [
  {
    id: "read",
    title: "Read the full picture",
    description: "See how land projects pool resources in the treasury and co-own each other.",
    action: "Read it",
    href: "/opportunity",
    icon: BookOpen,
    color: "#7dd87d",
  },
  {
    id: "session",
    title: "Meet the team",
    description: "Come to an open session when one is on the calendar, or watch a recording.",
    action: "See the sessions",
    href: "/schedule",
    icon: MessageSquare,
    color: "#7dd87d",
  },
  {
    id: "interest",
    title: "Sign a letter of intent",
    description: "Name an amount. It's not binding and no money moves.",
    action: "Open the letter",
    href: "/loi",
    icon: PenLine,
    color: "#d4a574",
  },
  {
    id: "hello",
    title: "Say hello",
    description: "Introduce yourself in the community forum.",
    action: "Open the forum",
    href: "/community",
    icon: Users,
    color: "#f97316",
  },
];

const STORAGE_KEY = "regen-coop-take-part";

function getCompletedSteps(): Set<string> {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return new Set(JSON.parse(stored));
  } catch {}
  return new Set();
}

function saveCompletedSteps(steps: Set<string>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(steps)));
  } catch {}
}

/**
 * shadeRgb: the page's blend colour, for the shade behind the heading when it
 * sits straight on a painting (/fund: "Check off each step" read 1.18:1 on a
 * phone without it, UI audit 2026-12-23).
 */
export default function TakePartJourney({ shadeRgb }: { shadeRgb?: string } = {}) {
  const [completed, setCompleted] = useState<Set<string>>(() => {
    const steps = getCompletedSteps();
    // Ticked on the server's copy of the page before the app loaded (ADR-89).
    for (const id of earlyTaps("tick:")) if (!steps.delete(id)) steps.add(id);
    return steps;
  });

  useEffect(() => {
    saveCompletedSteps(completed);
  }, [completed]);

  const toggleStep = (id: string) => {
    setCompleted((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const progress = Math.round((completed.size / journeySteps.length) * 100);

  return (
    <section className="relative py-12 md:py-16 px-4">
      <div className="container max-w-3xl">
        <div className="relative isolate mb-8">
          {shadeRgb && <WordShade rgb={shadeRgb} className={SHADE_TO_EDGES} />}
          <AnimatedSection animation="fade-in" className="text-center">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full glass-panel-light text-[#7dd87d] text-sm font-semibold mb-4">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              Your quest
            </div>
            <h2
              className="text-2xl md:text-3xl font-bold text-white mb-2 text-shadow-strong"
              style={{ fontFamily: "var(--font-display)" }}
            >
              How to take part
            </h2>
            <p className="text-white/90 text-sm md:text-base">
              Check off each step as you go. Your progress stays in this browser.
            </p>
          </AnimatedSection>
        </div>

        {/* Progress Bar */}
        <AnimatedSection animation="fade-in" delay={100}>
          <div className="glass-panel p-4 mb-6 border-[#7dd87d]/20">
            <div className="flex items-center justify-between mb-2">
              <span className="text-white/60 text-xs font-semibold uppercase tracking-wider">
                Progress
              </span>
              <span className="text-[#7dd87d] text-sm font-bold">{progress}%</span>
            </div>
            <div
              className="w-full h-2 bg-white/10 rounded-full overflow-hidden"
              role="progressbar"
              aria-label="Steps checked off"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
            >
              <div
                className="h-full bg-gradient-to-r from-[#7dd87d] to-[#d4a574] rounded-full transition-all duration-700 ease-out"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        </AnimatedSection>

        {/* Steps */}
        <div className="space-y-3">
          {journeySteps.map((step, idx) => {
            const isCompleted = completed.has(step.id);

            return (
              <AnimatedSection key={step.id} animation="slide-up" delay={idx * 80}>
                <div
                  className={`glass-panel glass-panel-interactive p-4 md:p-5 ${
                    isCompleted ? "border-[#7dd87d]/40 opacity-80" : "border-white/10"
                  }`}
                >
                  {/* On a phone the button drops under the words. Beside them it
                      left a column one word wide. */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:flex-nowrap">
                    {/* Completion toggle */}
                    <button
                      type="button"
                      onClick={() => toggleStep(step.id)}
                      data-fp-tap={`tick:${step.id}`}
                      className="flex-shrink-0 group min-w-[44px] min-h-[44px] flex items-center justify-center"
                      aria-pressed={isCompleted}
                      aria-label={isCompleted ? `Mark ${step.title} as not done` : `Mark ${step.title} as done`}
                    >
                      {isCompleted ? (
                        <CheckCircle2 className="w-8 h-8 text-[#7dd87d] group-hover:scale-110 transition-transform" />
                      ) : (
                        // Full strength: at half it was 2.3 to 2.8:1. A done step
                        // shows a tick and strikes its title, more than colour.
                        <Circle
                          className="w-8 h-8 group-hover:scale-110 transition-transform"
                          style={{ color: step.color }}
                        />
                      )}
                    </button>

                    {/* Content */}
                    <div className="flex-1 min-w-[60%] sm:min-w-0">
                      <h3
                        className={`text-base font-bold ${
                          isCompleted ? "text-white/70 line-through" : "text-white"
                        }`}
                        style={{ fontFamily: "var(--font-display)" }}
                      >
                        {step.title}
                      </h3>
                      <p className="text-white/70 text-xs mt-0.5">{step.description}</p>
                    </div>

                    {/* Action button */}
                    {!isCompleted && (
                      <Button
                        asChild
                        size="sm"
                        className="ml-[60px] text-xs border border-white/20 text-white/80 hover:text-white hover:bg-white/10 bg-transparent rounded-lg flex-shrink-0 sm:ml-0"
                      >
                        <Link href={step.href}>
                          {step.action}
                          <ArrowRight className="w-3 h-3 ml-1" aria-hidden="true" />
                        </Link>
                      </Button>
                    )}
                  </div>
                </div>
              </AnimatedSection>
            );
          })}
        </div>

        {/* Completion message */}
        {progress === 100 && (
          <AnimatedSection animation="scale-in" delay={200} className="text-center mt-6">
            <div className="glass-panel p-6 border-[#7dd87d]/30">
              <Sparkles className="w-8 h-8 text-[#7dd87d] mx-auto mb-3" aria-hidden="true" />
              <p className="text-white font-bold text-lg mb-1" style={{ fontFamily: "var(--font-display)" }}>
                Quest complete
              </p>
              <p className="text-white/60 text-sm">
                Every step is checked. Thank you for helping shape the cooperative.
              </p>
            </div>
          </AnimatedSection>
        )}
      </div>
    </section>
  );
}
