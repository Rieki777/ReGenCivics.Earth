/**
 * /apply before signing in. Every line comes from somewhere: where intake
 * stands and what happens after from shared/applicationWindow.ts, the steps
 * and the number of required answers from the form itself (Apply.tsx), and the
 * pause from the live-session switch (shared/livePause.ts).
 */
import { Link } from "wouter";
import { ArrowRight, CalendarClock, PauseCircle } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { ApplicationsNotice } from "@/components/ApplicationsNotice";
import { useLivePause } from "@/components/LivePauseNotice";
import { ApplyWelcome, WelcomeSection, WELCOME_CTA, WELCOME_LINK } from "@/components/apply/ApplyWelcome";
import { APPLICATIONS, APPLICATIONS_BADGE, APPLICATION_TIME_LINE, COHORT_SIZE } from "@shared/applicationWindow";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";

/** One step of the application: its title in the form, and what it asks for in plain words. */
export type ApplyStep = { title: string; asks: string };

export function ApplySignedOut({
  steps,
  requiredCount,
  onSignIn,
}: {
  steps: readonly ApplyStep[];
  requiredCount: number;
  onSignIn: () => void;
}) {
  const pause = useLivePause();
  const gardener = trpc.companion.flags.useQuery(undefined, { staleTime: 60_000 }).data?.companion === true;

  return (
    <ApplyWelcome
      pill={
        <p className="inline-flex items-center gap-2 rounded-full border border-[#7dd87d]/45 bg-[#0d2818]/80 px-3.5 py-1.5 text-sm font-medium text-white">
          <CalendarClock className="h-4 w-4 shrink-0 text-[#7dd87d]" aria-hidden="true" />
          {APPLICATIONS_BADGE}
        </p>
      }
      title={`Bring your land project to Season ${APPLICATIONS.openSeason}`}
      lead="A season helps land projects design their governance, legal structure, economics and financing together, then launch in one shared crowdpooling round."
      action={
        <button type="button" onClick={onSignIn} className={WELCOME_CTA}>
          Sign in to apply
          <ArrowRight className="h-5 w-5" aria-hidden="true" />
        </button>
      }
      note={
        <>
          <p>Free to apply. {APPLICATION_TIME_LINE} Your answers save as you go.</p>
          <p className="mt-1">New here? The same button creates your account.</p>
        </>
      }
    >
      <WelcomeSection id="apply-who" title="Who it's for">
        <p>
          Regenerative land projects at any stage: ecovillages, food forests, intentional communities and regenerative
          farms.
        </p>
      </WelcomeSection>

      <WelcomeSection id="apply-season" title="What a season is">
        <p>
          A cohort of {COHORT_SIZE} land projects spends thirteen weeks designing how each one is governed, owned and
          funded. Then every project that's ready launches in one shared crowdpooling round, and the world decides what
          to pool into.
        </p>
        <Link href="/seasons" className={WELCOME_LINK}>
          How seasons work
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </WelcomeSection>

      <WelcomeSection id="apply-asks" title="What the application asks">
        <p>
          {steps.length === 5 ? "Five" : steps.length} steps. {requiredCount} questions are required, and you can leave
          the rest blank.
        </p>
        <ol className="mt-4 space-y-4">
          {steps.map((step, i) => (
            <li key={step.title} className="flex gap-3.5">
              <span
                aria-hidden="true"
                className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#7dd87d]/50 text-sm font-bold tabular-nums text-[#7dd87d]"
              >
                {i + 1}
              </span>
              <p className="min-w-0">
                <span className="block font-semibold text-white">{step.title}</span>
                {step.asks}
              </p>
            </li>
          ))}
        </ol>
        {gardener && (
          <p className="mt-4">
            You can talk it through with the Gardener, our AI guide, who writes your answers down for you to check, or
            fill out the form yourself.
          </p>
        )}
      </WelcomeSection>

      <WelcomeSection id="apply-after" title="What happens after you apply">
        <ApplicationsNotice showLink={false} className="mt-3" />
        {pause.season2 && APPLICATIONS.openSeason === 2 && (
          <div className="mt-4 flex items-start gap-3">
            <PauseCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#e3ac4f]" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold text-white">{LIVE_PAUSE_NOTICE.heading}</p>
              <Link href={LIVE_PAUSE_NOTICE.recordingsHref} className={WELCOME_LINK}>
                {LIVE_PAUSE_NOTICE.recordingsLabel}
              </Link>
            </div>
          </div>
        )}
      </WelcomeSection>
    </ApplyWelcome>
  );
}
