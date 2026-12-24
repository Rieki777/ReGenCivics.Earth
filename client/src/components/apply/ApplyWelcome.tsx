/**
 * The page a person lands on at /apply and /apply/alliance before signing in.
 *
 * Until 2026-12-22 both were a small sign-in box on an empty page, which told
 * a land steward nothing about what they were signing in for. This lays out
 * the answer the same way for both: the ask and one button first, high enough
 * to see on a phone without scrolling, then what they'd want to know before
 * pressing it. The button comes back at the end on phones; on wide screens the
 * first one stays in view beside the rest.
 */
import type { ReactNode } from "react";
import { pictureSet } from "@/lib/utils";

const display = { fontFamily: "var(--font-display)" } as const;

/** The one primary button, for a <button> or an <a>. A height, because the hub's touch rule caps min-height at 44px. */
export const WELCOME_CTA =
  "inline-flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#7dd87d] px-8 text-lg font-bold text-[#1a472a] transition-colors hover:bg-[#9de89d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d2818] sm:w-auto";

/** The quiet links inside the panel. */
export const WELCOME_LINK =
  "inline-flex min-h-11 items-center gap-1.5 rounded font-semibold text-[#7dd87d] underline underline-offset-4 decoration-[#7dd87d]/50 hover:decoration-[#7dd87d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80";

export function ApplyWelcome({
  pill,
  title,
  lead,
  action,
  note,
  children,
}: {
  pill: ReactNode;
  title: string;
  lead: ReactNode;
  /** Rendered under the lead, and again at the end on phones. */
  action: ReactNode;
  /** The small print right under the button. */
  note: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="relative min-h-screen bg-[#0d2818]">
      <div className="absolute inset-x-0 top-0 h-[34rem] overflow-hidden lg:h-[46rem]" aria-hidden="true">
        <img
          {...pictureSet("/season2/your-team.webp", { phone: "1280px", computer: "100vw" })}
          alt=""
          width={1800}
          height={764}
          className="h-full w-full object-cover object-[50%_30%]"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0d2818]/55 via-[#0d2818]/70 to-[#0d2818]" />
      </div>

      <div className="relative mx-auto grid max-w-6xl gap-10 px-5 pb-16 pt-8 md:px-8 md:pt-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14 lg:pt-20">
        <header className="self-start lg:sticky lg:top-28">
          {pill}
          <h1 className="mt-4 text-3xl font-bold leading-[1.15] text-white sm:text-4xl lg:text-5xl" style={display}>
            {title}
          </h1>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-white md:mt-5 md:text-lg">{lead}</p>
          <div className="mt-5 md:mt-8">{action}</div>
          <div className="mt-3 max-w-xl text-sm leading-relaxed text-white/90">{note}</div>
        </header>

        <div className="min-w-0">
          <div className="glass-panel divide-y divide-white/10 rounded-3xl px-5 sm:px-8">{children}</div>
          <div className="mt-8 lg:hidden">{action}</div>
        </div>
      </div>
    </div>
  );
}

/** One question a person would ask before signing in, and its answer. */
export function WelcomeSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="py-6 text-white/85 leading-relaxed sm:py-7">
      <h2 id={id} className="mb-2 text-xl font-bold text-white" style={display}>
        {title}
      </h2>
      {children}
    </section>
  );
}
