/**
 * /schedule when the Season's weekly sessions are not running: the weeks that
 * ran, what comes next, and one quiet way to hear when dates return.
 *
 * Until 2026-12-23 a pause left the page opening on "Upcoming Episodes" and a
 * vote on call times over an empty list, with the recordings behind a second
 * tab. Schedule.tsx picks this or the live schedule from shared/seasonProgress.ts,
 * so the schedule comes back by itself when the pause lifts and there is a
 * session to come.
 *
 * What it does not know, it leaves out: while the pause or the events are still
 * loading, or did not load, there are no counts, no dates and no states here.
 */
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "wouter";
import { ArrowRight, Calendar, CheckCircle, Mail, PauseCircle, Play, Sprout, Video } from "lucide-react";
import { SeasonRecordings, type RanWeek } from "@/components/schedule/SeasonRecordings";
import { formatLocalDate, formatStartWithReference } from "@/lib/calendarLinks";
import { analytics } from "@/lib/analytics";
import { waitOr } from "@/lib/requestErrors";
import { trpc } from "@/lib/trpc";
import { pictureSet } from "@/lib/utils";
import { markNewsletterSubscribed } from "@/utils/newsletter";
import { applicationCopy, intakeStatus } from "@shared/applicationWindow";
import { READINESS_HREF } from "@shared/crowdpoolReadiness";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import { ranLine, restLine, roundLine, type SeasonProgress } from "@shared/seasonProgress";

const display = { fontFamily: "var(--font-display)" } as const;
const PRIMARY =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#7dd87d] px-6 py-3 font-bold text-[#1a472a] transition-colors hover:bg-[#9de89d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#1a472a]";
const TEXT_LINK =
  "inline-flex min-h-11 items-center gap-1.5 font-semibold text-[#7dd87d] underline-offset-4 hover:text-[#9de89d] hover:underline";

export type ComingEvent = { id: number; title: string; start: Date };

export function QuietSchedule({
  seasonName,
  total,
  progress,
  openAccessPaused,
  weeks,
  loading,
  coming,
  nextOpen,
  now,
  children,
}: {
  seasonName: string;
  total: number;
  progress: SeasonProgress;
  openAccessPaused: boolean;
  weeks: readonly RanWeek[] | null;
  loading: boolean;
  /** Events still to come that no pause covers. */
  coming: readonly ComingEvent[];
  /** The next Open Access session's card, while those calls are running. */
  nextOpen: ReactNode;
  now: Date;
  children?: ReactNode;
}) {
  const { phase, ran } = progress;
  const paused = phase === "paused";
  const known = phase !== "unknown";
  const first = weeks?.find((w) => w.watchUrl) ?? null;
  const ranSentence = ran ? ranLine(ran, total) : "";
  /** With no list to show, the way to the recordings is the button up top. */
  const list = !!weeks?.length || loading;

  return (
    <>
      <section id={list ? undefined : "follow-along"} className="relative overflow-hidden px-4 pb-12 pt-24 md:pb-16 md:pt-28">
        <div className="absolute inset-0">
          <img
            {...pictureSet("https://assets.regencivics.earth/MnRHvgPyBDbKYbay.jpg", { phone: "400px", computer: "100vw" })}
            alt=""
            className="h-full w-full object-cover"
            width="1920"
            height="1080"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#1a472a]/85 via-[#1a472a]/80 to-[#1a472a]" />
        </div>
        <div className="container relative z-10 mx-auto max-w-3xl text-center">
          {paused ? (
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#e3ac4f]/60 bg-[#0d2818]/85 px-4 py-2 font-semibold text-[#e3ac4f]">
              <PauseCircle className="h-5 w-5" aria-hidden="true" />
              {openAccessPaused ? LIVE_PAUSE_NOTICE.heading : `${seasonName} is on pause`}
            </p>
          ) : (
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#7dd87d]/40 bg-[#0d2818]/85 px-4 py-2 font-semibold text-[#7dd87d]">
              <Calendar className="h-5 w-5" aria-hidden="true" />
              Schedule
            </p>
          )}
          <h1 className="mb-5 text-4xl font-bold leading-tight text-white text-balance md:text-5xl" style={display}>
            {known && first ? (
              <>
                Watch <span className="text-[#7dd87d]">{seasonName}</span>
                {phase === "finished" ? "" : " so far"}
              </>
            ) : (
              <>
                {seasonName} <span className="text-[#7dd87d]">sessions</span>
              </>
            )}
          </h1>
          <p className="mx-auto max-w-2xl text-lg text-white/90 safe-prose">
            {ranSentence
              ? `${ranSentence} Watch the recordings in order, or pick the week you need.`
              : list || weeks
                ? "Recordings of past sessions are free to watch."
                : "The recordings did not load here. They are in the library, free to watch."}
          </p>
          <div className="mt-7">
            {first ? (
              <a href={first.watchUrl!} target="_blank" rel="noopener noreferrer" className={PRIMARY}>
                <Play className="h-5 w-5 fill-current" aria-hidden="true" />
                Start with Week {first.week}
                <span className="sr-only"> on YouTube, in a new tab</span>
              </a>
            ) : (
              <Link href={LIVE_PAUSE_NOTICE.recordingsHref} className={PRIMARY}>
                <Play className="h-5 w-5 fill-current" aria-hidden="true" />
                {LIVE_PAUSE_NOTICE.recordingsLabel}
              </Link>
            )}
          </div>
        </div>
      </section>

      {nextOpen}

      {coming.length > 0 && (
        <section className="px-4 py-8">
          <div className="container mx-auto max-w-5xl">
            <h2 className="mb-4 text-2xl font-bold text-white md:text-3xl" style={display}>
              Coming up
            </h2>
            <ul className="space-y-3">
              {coming.map((e) => (
                <li key={e.id} className="rounded-2xl border border-[#7dd87d]/50 bg-[#0d2818]/75 px-5 py-3">
                  <Link href={`/events/${e.id}`} className={`${TEXT_LINK} text-lg`}>
                    {e.title}
                  </Link>
                  <p className="text-sm text-white/80">
                    {formatLocalDate(e.start)}, {formatStartWithReference(e.start)}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* FOLLOW_ALONG_HREF links to #follow-along in every state. */}
      {list && (
        <section id="follow-along" className="scroll-mt-24 px-4 py-10 md:py-14">
          <div className="container mx-auto max-w-5xl">
            <h2 className="mb-6 text-2xl font-bold text-white md:text-3xl" style={display}>
              {weeks?.length ? "The weeks that ran" : "Recordings"}
            </h2>
            <SeasonRecordings weeks={weeks} />
            <p className="mt-6">
              <Link href={LIVE_PAUSE_NOTICE.recordingsHref} className={TEXT_LINK}>
                All recordings
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </p>
          </div>
        </section>
      )}

      {children}

      {known && (
        <>
          <WhatComesNext now={now} paused={paused} rest={phase !== "finished" && ran?.length ? restLine(ran, total) : ""} />
          {phase !== "finished" && <HearWhenDatesReturn seasonName={seasonName} />}
        </>
      )}
    </>
  );
}

const NEXT_CARD = "flex h-full flex-col rounded-2xl border bg-[#0d2818]/70 p-6";

function WhatComesNext({ now, paused, rest }: { now: Date; paused: boolean; rest: string }) {
  const intake = intakeStatus(now);
  return (
    <section className="bg-[#0d2818] px-4 py-12 md:py-16">
      <div className="container mx-auto max-w-5xl">
        <h2 className="text-2xl font-bold text-white md:text-3xl" style={display}>
          What comes next
        </h2>
        {rest && <p className="mt-2 text-white/85">{rest}</p>}
        <div className={`mt-6 grid gap-5 ${paused ? "md:grid-cols-2" : ""}`}>
          {paused && (
            <div className={`${NEXT_CARD} border-[#e3ac4f]/45`}>
              <Video className="mb-3 h-7 w-7 text-[#e3ac4f]" aria-hidden="true" />
              <h3 className="mb-2 text-xl font-bold text-white">How-to videos, by email</h3>
              <p className="text-white/85">
                Rye is recording how-to videos for each part of what we built. They will arrive by email so you can keep
                building.
              </p>
            </div>
          )}
          <div className={`${NEXT_CARD} border-[#7dd87d]/45`}>
            <Sprout className="mb-3 h-7 w-7 text-[#7dd87d]" aria-hidden="true" />
            <h3 className="mb-2 text-xl font-bold text-white">{roundLine(now)}</h3>
            <p className="text-white/85">
              Every land project that is ready can join, together with the cohort.
              {intake.rolling ? ` Season ${intake.openSeason} applications are open until then.` : ""}
            </p>
            <div className="mt-auto flex flex-wrap gap-x-6 pt-3">
              <Link href={READINESS_HREF} className={TEXT_LINK}>
                What ready means
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href="/apply" className={TEXT_LINK}>
                {applicationCopy(intake).buttonLabel}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Joins the newsletter, and a list of its own for the letter that announces the
 * next dates (server/lib/returnLetter.ts). Joining takes a click in the
 * confirmation email, so the thank-you says that and no more.
 */
function HearWhenDatesReturn({ seasonName }: { seasonName: string }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const fieldId = useId();
  const thanks = useRef<HTMLDivElement>(null);
  // The form leaves when it is sent; focus moves to what replaced it.
  useEffect(() => {
    if (sent) thanks.current?.focus();
  }, [sent]);
  const subscribe = trpc.newsletter.subscribe.useMutation({
    onSuccess: () => {
      markNewsletterSubscribed();
      analytics.newsletterSignup();
      setSent(true);
    },
    onError: () => {}, // said under the form, so main.tsx shows no toast as well
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const address = email.trim();
    if (address) subscribe.mutate({ email: address, source: "quiet_schedule" });
  }

  return (
    <section className="px-4 py-12">
      <div className="container mx-auto max-w-5xl">
        <h2 className="mb-2 text-xl font-bold text-white md:text-2xl" style={display}>
          Hear when dates return
        </h2>
        <p className="max-w-2xl text-white/85 safe-prose">
          Join our newsletter and we will email you when the next dates are set. Projects in {seasonName} are already on the
          list.
        </p>
        <div ref={thanks} role="status" tabIndex={-1} className="max-w-2xl focus:outline-none">
          {sent && (
            <p className="mt-4 flex items-start gap-2 font-semibold text-[#7dd87d]">
              <CheckCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              Check your email for a link to confirm. It works for 24 hours.
            </p>
          )}
        </div>
        {!sent && (
          <form onSubmit={submit} className="mt-4 max-w-xl">
            <label htmlFor={fieldId} className="mb-1.5 block text-sm font-semibold text-white">
              Your email
            </label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                id={fieldId}
                type="email"
                required
                autoComplete="email"
                inputMode="email"
                enterKeyHint="send"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-11 w-full min-w-0 flex-1 rounded-xl border border-white/50 bg-white/10 px-4 text-base text-white focus:border-[#7dd87d] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7dd87d]"
              />
              <button
                type="submit"
                disabled={subscribe.isPending}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/50 bg-white/10 px-5 font-semibold text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60"
              >
                <Mail className="h-4 w-4" aria-hidden="true" />
                {subscribe.isPending ? "Sending" : "Email me"}
              </button>
            </div>
            {subscribe.isError && (
              <p role="alert" className="mt-2 text-sm text-[#ffb4a8]">
                {waitOr(subscribe.error, "That did not go through. Try again in a minute.")}
              </p>
            )}
          </form>
        )}
      </div>
    </section>
  );
}
