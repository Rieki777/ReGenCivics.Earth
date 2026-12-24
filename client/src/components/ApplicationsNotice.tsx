/**
 * ApplicationsNotice: says where land project applications stand, the same way
 * on every page. The words and the intake window live in
 * shared/applicationWindow.ts. While a Season is live it says anyone can follow
 * along, that ready projects can crowdpool with the cohort, and to apply for the
 * next season; later in the year it says applications are held; during review
 * (the Rest Season) it says they are open and until when. While a Season takes
 * rolling applications it says what being accepted means and links "What ready
 * means" to the Ready to crowdpool list (bundle 1, section 16.3). Accepted
 * projects are told to watch the sessions, so while those are on pause it says
 * that too: a land steward should know before spending 15 minutes on the form.
 */
import { Link } from "wouter";
import { ArrowRight, CalendarClock, ChevronDown } from "lucide-react";
import {
  ACCEPTANCE_LINE,
  APPLICATIONS,
  APPLICATIONS_HEADLINE,
  APPLY_ANYTIME_LINE,
  APPLY_BUTTON_LABEL,
  CROWDPOOL_ROUND_LINE,
  FOLLOW_ALONG_HREF,
  FOLLOW_ALONG_LABEL,
  NEXT_SEASON_LINE,
} from "@shared/applicationWindow";
import { READINESS_HREF } from "@shared/crowdpoolReadiness";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import { useLivePause } from "@/components/LivePauseNotice";

type Props = {
  /** "dark" for the forest pages, "light" for parchment ones like /apply. */
  tone?: "dark" | "light";
  /** Show the apply link. Off on /apply itself, where the form is right there. */
  showLink?: boolean;
  className?: string;
  /** One line that opens, for somebody who has read it and came back to work. */
  folded?: boolean;
};

/** Whether the sessions an accepted project is told to watch are on pause. */
export function useSessionsPaused(): boolean {
  return useLivePause().season2 && APPLICATIONS.rolling;
}

export function ApplicationsNotice({ folded = false, ...props }: Props) {
  const paused = useSessionsPaused();
  if (!folded) return <Notice {...props} />;
  const { className = "", ...rest } = props;
  return (
    <details className={`group ${className}`}>
      <summary className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 ${rest.tone === "light" ? "text-[#1a472a] focus-visible:ring-[#1a472a]" : "text-white focus-visible:ring-white"}`}>
        <CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true" />
        {/* Short on purpose: the headline itself takes four lines on a phone.
            A pause may be news since they began, so the line itself says it. */}
        <span className="min-w-0">{paused ? LIVE_PAUSE_NOTICE.heading : "Dates, and what happens after you apply"}</span>
        <ChevronDown className="ml-auto h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <Notice {...rest} className="mt-2" />
    </details>
  );
}

function Notice({ tone = "dark", showLink = true, className = "" }: Omit<Props, "folded">) {
  const paused = useSessionsPaused();
  const dark = tone === "dark";
  const body = `text-sm md:text-base leading-relaxed safe-prose ${dark ? "text-white/80" : "text-[#1a472a]/85"}`;
  const link = `inline-flex min-h-11 items-center gap-1.5 font-semibold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 rounded ${
    dark ? "text-[#7dd87d] focus-visible:ring-white/80" : "text-[#1a472a] focus-visible:ring-[#1a472a]/60"
  }`;
  return (
    <div
      role="note"
      className={`rounded-2xl border p-5 flex items-start gap-4 text-left ${
        dark ? "border-[#7dd87d]/35 bg-[#7dd87d]/10" : "border-[#4a7c59]/35 bg-[#f0f7f0]"
      } ${className}`}
    >
      <CalendarClock
        className={`h-6 w-6 shrink-0 mt-0.5 ${dark ? "text-[#7dd87d]" : "text-[#1a472a]"}`}
        aria-hidden="true"
      />
      <div className="min-w-0">
        <p className={`font-bold mb-1 ${dark ? "text-white" : "text-[#1a472a]"}`}>{APPLICATIONS_HEADLINE}</p>
        {APPLICATIONS.followAlong ? (
          <>
            {/* The headline already says to follow along live. */}
            <p className={body}>{CROWDPOOL_ROUND_LINE}</p>
            <p className={`${body} mt-2`}>{NEXT_SEASON_LINE}</p>
          </>
        ) : APPLICATIONS.rolling ? (
          <>
            <p className={body}>{ACCEPTANCE_LINE}</p>
            {paused && (
              <p className={`${body} mt-2`}>
                <strong className={dark ? "text-white" : "text-[#1a472a]"}>{LIVE_PAUSE_NOTICE.heading}.</strong> {LIVE_PAUSE_NOTICE.ifAccepted}
              </p>
            )}
          </>
        ) : (
          !APPLICATIONS.reviewing && <p className={body}>{APPLY_ANYTIME_LINE}</p>
        )}
        {(APPLICATIONS.followAlong || APPLICATIONS.rolling || showLink) && (
          <div className="mt-2 flex flex-wrap gap-x-6">
            {APPLICATIONS.followAlong && (
              <Link href={FOLLOW_ALONG_HREF} className={link}>
                {FOLLOW_ALONG_LABEL}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
            {(APPLICATIONS.followAlong || APPLICATIONS.rolling) && (
              <Link href={READINESS_HREF} className={link}>
                What ready means
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
            {showLink && (
              <Link href="/apply" className={link}>
                {APPLY_BUTTON_LABEL}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default ApplicationsNotice;
