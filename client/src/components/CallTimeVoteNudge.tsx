/**
 * "You haven't voted for a call time yet" on the status pages (ADR-72).
 *
 * Opening the status page signed in also attaches this browser's earlier vote
 * to the account (linkMyVote), which is how a vote cast as a guest comes to
 * carry the voter's badge. The vote pages keep their key in localStorage under
 * the names below; they are read here, never written.
 *
 * While the calls are paused (Admin > Events) there is no call time to vote
 * on: the Season's nudge says so in its place, and the Circle's stays away.
 * Between dates the Season's vote is open, for the time the next ones will use.
 * While an admin has set the time by hand there is no vote, and no nudge.
 */
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { unpressed } from "@/lib/pressFailed";
import { trpc } from "@/lib/trpc";
import { CheckCircle2, PauseCircle, Vote } from "lucide-react";
import { useLivePause } from "@/components/LivePauseNotice";
import { useSeasonSchedule } from "@/hooks/useSeasonSchedule";
import { LIVE_PAUSE_NOTICE, liveSeriesOf } from "@shared/livePause";
import { DATES_NOT_SET, seasonProgress, sessionSpan, takesTimeVotes, type SeasonPhase } from "@shared/seasonProgress";
import { returnedWeeksLine } from "@shared/seasonReturn";
import { ACTIVE_SEASON } from "@shared/seasonSchedule";
import { MEMBER_BADGE_LABEL, type MemberBadge } from "@shared/memberBadges";

/** The localStorage keys InteropSessions.tsx and SeasonSchedule.tsx keep their voter key under. */
export const INTEROP_VOTER_KEY_STORAGE = "interop-voter-key";
export const SEASON_VOTER_KEY_STORAGE = "season-voter-key";

function storedKey(name: string): string | undefined {
  try {
    const v = window.localStorage.getItem(name);
    return v && /^[A-Za-z0-9_-]{8,64}$/.test(v) ? v : undefined;
  } catch {
    return undefined;
  }
}

function Nudge({ voted, href, label, votedLine }: { voted: boolean | null; href: string; label: string; votedLine: string }) {
  if (voted === null) return null;
  if (voted) {
    return (
      <p className="mb-3 flex items-center gap-2 text-sm text-white/90">
        <CheckCircle2 className="h-4 w-4 text-[#7dd87d]" aria-hidden="true" /> {votedLine}
      </p>
    );
  }
  return (
    <div className="mb-3 rounded-lg bg-[#7dd87d]/15 p-3">
      <p className="flex items-center gap-2 text-sm font-semibold text-white">
        <Vote className="h-4 w-4 text-[#7dd87d]" aria-hidden="true" /> You haven't voted for a call time yet.
      </p>
      <Link href={href} className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-white underline decoration-[#7dd87d] decoration-2 underline-offset-4 hover:decoration-white">
        {label} &rarr;
      </Link>
    </div>
  );
}

const ACTIVE_SERIES = liveSeriesOf({ season: ACTIVE_SEASON, type: "episode" });

/** Where the active Season stands, from its live rows. */
export function useSeasonStanding(): {
  /** Unknown until the site has answered. */
  phase: SeasonPhase;
  /** Whether to ask for a vote on the weekly time. */
  voteOpen: boolean;
  /** An admin set the weekly time, so nothing follows the vote. */
  setByHand: boolean;
  /** "September 26 through December 19, 2026", once every week has a date. Null after a return, when `back` says more. */
  span: string | null;
  /** "Weeks 7 to 13 run January 27 through March 17, 2027.", once they have come back after a pause. */
  back: string | null;
} {
  const { config, data, sessions } = useSeasonSchedule();
  const pause = useLivePause();
  // The opening dates the hook shows until the rows load are not an answer.
  const rows = data?.sessions?.length ? sessions : null;
  const total = config.weeks.length;
  const { phase } = seasonProgress({
    rows,
    paused: pause.known ? ACTIVE_SERIES != null && pause[ACTIVE_SERIES] : null,
    now: new Date(),
    total,
  });
  const setByHand = data?.setByHand ?? false;
  const starts = (rows ?? []).map((r) => r.start.getTime());
  const back = returnedWeeksLine(data?.newDates, rows ?? []);
  const span = !back && new Set(rows?.map((r) => r.week)).size >= total
    ? sessionSpan(new Date(Math.min(...starts)), new Date(Math.max(...starts)))
    : null;
  return { phase, voteOpen: takesTimeVotes(phase, setByHand), setByHand, span, back };
}

/** Where the active Season's calls stand. Unknown until the site has answered. */
export const useSeasonCalls = (): SeasonPhase => useSeasonStanding().phase;

/** Whether the Circle's calls are running. Unknown until the site has answered. */
export type CallsState = "unknown" | "running" | "paused";

export function useCircleCalls(enabled = true): CallsState {
  const paused = trpc.interopSessions.schedule.useQuery(undefined, { enabled }).data?.paused;
  return paused === undefined ? "unknown" : paused ? "paused" : "running";
}

/** For accepted land projects: the Season Schedule vote, or the pause while there is none. */
export function SeasonVoteNudge() {
  const { phase: calls, voteOpen } = useSeasonStanding();
  const [voted, setVoted] = useState<boolean | null>(null);
  const link = trpc.seasonSchedule.linkMyVote.useMutation({
    ...unpressed,
    onSuccess: (r) => setVoted(r.voted),
    onError: () => setVoted(null),
  });
  useEffect(() => {
    link.mutate({ season: ACTIVE_SEASON, voterKey: storedKey(SEASON_VOTER_KEY_STORAGE) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (calls === "paused") {
    return (
      <div className="mb-3 rounded-lg bg-white/10 p-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-white">
          <PauseCircle className="h-4 w-4 shrink-0 text-[#e3ac4f]" aria-hidden="true" /> {LIVE_PAUSE_NOTICE.heading}
        </p>
        <p className="mt-1 text-sm text-white/90">{LIVE_PAUSE_NOTICE.whenBack}</p>
        <Link href={LIVE_PAUSE_NOTICE.recordingsHref} className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-white underline decoration-[#7dd87d] decoration-2 underline-offset-4 hover:decoration-white">
          {LIVE_PAUSE_NOTICE.recordingsLabel} &rarr;
        </Link>
      </div>
    );
  }
  if (!voteOpen) return null;
  return (
    <>
      {calls === "between" && <p className="mb-3 text-sm text-white/90">{DATES_NOT_SET}</p>}
      <Nudge voted={voted} href="/season-schedule" label="Vote for your Season's call time" votedLine="You have voted for your Season's call time. Change your picks any week." />
    </>
  );
}

/** For Alliance Partners: the Interoperability Circle vote. Show it only while the Circle runs (useCircleCalls). */
export function CircleVoteNudge() {
  const [voted, setVoted] = useState<boolean | null>(null);
  const link = trpc.interopSessions.linkMyVote.useMutation({
    ...unpressed,
    onSuccess: (r) => setVoted(r.voted),
    onError: () => setVoted(null),
  });
  useEffect(() => {
    link.mutate({ voterKey: storedKey(INTEROP_VOTER_KEY_STORAGE) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <Nudge voted={voted} href="/interop-sessions" label="Vote for the Circle's call time" votedLine="You have voted for the Circle's call time. Change your picks any week." />;
}

/** The small chips beside a voter's name or project. */
export function MemberBadgeChips({ badges, tone = "dark" }: { badges?: readonly MemberBadge[]; tone?: "dark" | "light" }) {
  if (!badges?.length) return null;
  const cls = tone === "dark"
    ? "bg-[#7dd87d]/20 text-[#c9f2c9] border-[#7dd87d]/40"
    : "bg-[#7dd87d]/20 text-[#1a472a] border-[#4a7c59]/40";
  return (
    <>
      {badges.map((b) => (
        <span key={b} className={`ml-1 inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${cls}`}>
          {MEMBER_BADGE_LABEL[b]}
        </span>
      ))}
    </>
  );
}
