/**
 * /bounties when nothing is open, which is how it stands most days: one thing
 * to do now, then how a bounty comes to be here. The words are in
 * shared/bountyCopy.ts, where search engines and AI assistants get them too.
 */
import type { ReactNode } from "react";
import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { HOW_A_BOUNTY_STARTS, QUESTS_MEANWHILE } from "@shared/bountyCopy";

export function NoBounties({ propose }: { propose: ReactNode }) {
  return (
    <div className="mx-auto max-w-4xl">
      <section aria-labelledby="no-bounties" className="rounded-2xl bg-[#f8f5f0] p-6 text-[#1a472a] md:p-8">
        <h2 id="no-bounties" className="text-xl font-bold md:text-2xl" style={{ fontFamily: "var(--font-display)" }}>No bounties are open right now</h2>
        <p className="mt-2 max-w-2xl leading-relaxed">{QUESTS_MEANWHILE}</p>
        <Link
          href="/quest"
          className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#1a472a] px-6 font-semibold text-white transition-colors hover:bg-[#2d5a3d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a472a] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f8f5f0]"
        >
          See the quests <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>

      <section aria-labelledby="how-a-bounty-starts" className="mt-10">
        <h2 id="how-a-bounty-starts" className="text-xl font-bold text-white" style={{ fontFamily: "var(--font-display)" }}>How a bounty starts</h2>
        <ol className="mt-5 grid gap-x-8 gap-y-6 sm:grid-cols-2">
          {HOW_A_BOUNTY_STARTS.map((step, i) => (
            <li key={step.title} className="flex gap-4">
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full border border-[#7dd87d]/70 text-sm font-bold text-[#7dd87d]">{i + 1}</span>
              <div>
                <h3 className="font-semibold text-white">{step.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-white/85">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-8 flex flex-col gap-4 border-t border-white/20 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm leading-relaxed text-white/85">
            You can also propose one yourself. Write down what needs doing, and a maintainer will review it.
          </p>
          {propose}
        </div>
      </section>
    </div>
  );
}
