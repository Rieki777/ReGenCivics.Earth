/**
 * The way to the live sessions, for pages that are about something else. It
 * says a session is there to join only while one is on the calendar. Through a
 * pause, between dates, and until the site has answered, it offers the
 * recordings, which are there whatever the answer.
 *
 * It always leads to /schedule: that page opens on the next session, or on the
 * weeks that ran, so a press lands somewhere right even if the answer arrives
 * while the finger is on its way.
 */
import { useMemo } from "react";
import { Link } from "wouter";
import { Calendar, Play } from "lucide-react";
import { useSeasonCalls } from "@/components/CallTimeVoteNudge";
import { useLivePause } from "@/components/LivePauseNotice";
import { Button } from "@/components/ui/button";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import { catalogOpenAccessRows } from "@shared/sessionClock";

/** Whether an Open Access call is ahead. Not until the site has answered. */
export function useOpenCallAhead(): boolean {
  const pause = useLivePause();
  const planned = useMemo(() => catalogOpenAccessRows().some((row) => row.startTime.getTime() > Date.now()), []);
  return planned && pause.known && !pause.open_access;
}

/** Which live sessions have a date ahead of them. Neither, until the site has answered. */
export function useSessionsAhead(): { season: boolean; openCall: boolean } {
  const calls = useSeasonCalls();
  return { season: calls === "running" || calls === "before", openCall: useOpenCallAhead() };
}

export function SessionsButton({
  ahead,
  label,
  className,
}: {
  ahead: boolean;
  /** What it says while there is a session to join. */
  label: string;
  className: string;
}) {
  const Icon = ahead ? Calendar : Play;
  return (
    <Link href="/schedule">
      <Button variant="outline" className={`font-bold px-4 sm:px-8 py-4 text-lg h-auto max-w-full whitespace-normal ${className}`} style={{ fontFamily: "var(--font-accent)" }}>
        <Icon className="w-5 h-5 mr-2" aria-hidden="true" />
        {ahead ? label : LIVE_PAUSE_NOTICE.recordingsLabel}
      </Button>
    </Link>
  );
}
