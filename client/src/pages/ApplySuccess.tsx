/**
 * /apply/success: what happens next, the moment an application goes in. The
 * steps follow the intake window (shared/applicationWindow.ts) and, for
 * anything about sessions, where they stand (shared/seasonProgress.ts). The
 * confirmation email says the same things (server/lib/applicantConfirmation.ts).
 */
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { Link } from "wouter";
import { BackButton } from "@/components/BackButton";
import { useSeasonCalls } from "@/components/CallTimeVoteNudge";
import SEO from "@/components/SEO";
import {
  ACCEPTANCE_LINE,
  APPLICATIONS,
  APPLICATIONS_CLOSED_LINE,
  CROWDPOOL_ROUND_LINE,
  FOLLOW_ALONG_HREF,
} from "@shared/applicationWindow";
import { READINESS_HREF } from "@shared/crowdpoolReadiness";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import type { SeasonPhase } from "@shared/seasonProgress";

type Step = { title: string; body: ReactNode };

const inline = "font-semibold text-[#1a472a] underline underline-offset-2";
const more =
  "inline-flex min-h-11 items-center gap-1.5 rounded font-semibold text-[#1a472a] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a472a]";

function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={more}>
      {children}
      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
    </Link>
  );
}

/** The step about Season 2's sessions. Null until the site knows where they stand. */
function sessionsStep(calls: SeasonPhase): Step | null {
  const recordings = (line: string) => (
    <>
      <p>{line}</p>
      <MoreLink href={LIVE_PAUSE_NOTICE.recordingsHref}>{LIVE_PAUSE_NOTICE.recordingsLabel}</MoreLink>
    </>
  );
  const datesByEmail = `${LIVE_PAUSE_NOTICE.ifAccepted} You can start with the recordings now.`;
  switch (calls) {
    case "running":
      return {
        title: `Season ${APPLICATIONS.openSeason} is live now`,
        body: (
          <p>
            Find the weekly time, the sessions and the recordings on the{" "}
            <Link href="/season-schedule" className={inline}>
              Season Schedule
            </Link>
            . If your project is accepted, you get a reminder before every session.
          </p>
        ),
      };
    case "paused":
      return { title: LIVE_PAUSE_NOTICE.heading, body: recordings(datesByEmail) };
    case "between":
      return { title: `Season ${APPLICATIONS.openSeason}'s next sessions have no dates yet`, body: recordings(datesByEmail) };
    case "finished":
      return { title: `Season ${APPLICATIONS.openSeason}'s weekly sessions are done`, body: recordings("You can catch up any time.") };
    default:
      return null;
  }
}

function nextSteps(calls: SeasonPhase): Step[] {
  if (APPLICATIONS.rolling) {
    // Rye, 2026-10-01: the season is already running, so there is no kickoff
    // to decide before; acceptance is the bar for crowdpooling.
    const sessions = sessionsStep(calls);
    return [
      { title: "We read your application", body: <p>We review applications as they come in and email you our decision.</p> },
      {
        title: "If you're accepted",
        body: (
          <>
            <p>{ACCEPTANCE_LINE}</p>
            <MoreLink href={READINESS_HREF}>What ready means</MoreLink>
          </>
        ),
      },
      ...(sessions ? [sessions] : []),
    ];
  }
  if (APPLICATIONS.reviewing) {
    return [
      { title: "We read your application", body: <p>Our team reviews it within 1 to 2 weeks and emails you the decision.</p> },
      { title: "If you're accepted", body: <p>We invite you to join the next Season cohort.</p> },
    ];
  }
  return [
    { title: "We hold your application", body: <p>{APPLICATIONS_CLOSED_LINE} We'll hold your application for the next season.</p> },
    {
      title: "We write when it's time",
      body: (
        <p>
          You won't get emails about it until we get closer to the start of the next season. Then we review and let you
          know.
        </p>
      ),
    },
    // Only from Season 3 on (September 2027), which Season 2's pause says nothing about.
    ...(APPLICATIONS.followAlong
      ? [
          {
            title: "While you wait",
            body: (
              <>
                <p>
                  You can{" "}
                  <Link href={FOLLOW_ALONG_HREF} className={inline}>
                    follow along live
                  </Link>
                  . {CROWDPOOL_ROUND_LINE}
                </p>
                <MoreLink href={READINESS_HREF}>What ready means</MoreLink>
              </>
            ),
          },
        ]
      : []),
  ];
}

export default function ApplySuccess() {
  const steps = nextSteps(useSeasonCalls());

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f0ebe3] py-12">
      <SEO title="Application Submitted | ReGen Civics" description="Your land project application has been submitted. We'll be in touch soon." noIndex />
      <BackButton />
      <div className="container max-w-2xl">
        <Card className="gap-0 border-[#1a472a]/10 bg-white p-6 text-[#1a472a] sm:p-10">
          <CheckCircle2 className="h-12 w-12 text-[#2d5a3d]" aria-hidden="true" />
          <h1 className="mt-4 text-3xl font-bold md:text-4xl" style={{ fontFamily: "var(--font-display)" }}>
            Application submitted
          </h1>
          <p className="mt-3 text-lg text-[#1a472a]/85">
            Thank you for applying to {APPLICATIONS.rolling ? `Season ${APPLICATIONS.openSeason}` : "the next season"} of
            ReGen Civics. We are emailing you a copy of these next steps.
          </p>

          <h2 className="mt-8 text-xl font-bold">What happens next</h2>
          <ol className="mt-4 space-y-5">
            {steps.map((step, i) => (
              <li key={step.title} className="flex gap-3.5">
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#1a472a]/60 text-sm font-bold tabular-nums"
                >
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <h3 className="font-semibold">{step.title}</h3>
                  <div className="mt-0.5 leading-relaxed text-[#1a472a]/85">{step.body}</div>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-8 flex flex-col items-stretch gap-x-6 gap-y-2 sm:flex-row sm:items-center">
            <Link
              href="/apply/status"
              className="inline-flex h-12 items-center justify-center rounded-full bg-[#1a472a] px-7 font-semibold text-white transition-colors hover:bg-[#2d5a3d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a472a] focus-visible:ring-offset-2"
            >
              See your application
            </Link>
            <Link href="/" className={`${more} justify-center`}>
              Back to home
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
