/**
 * Pause and resume cards for Season 2 and the Open Access sessions, on the
 * Admin Events tab beside the Interoperability Circle's card, working the same
 * way (Rye, 2026-11-09). What a pause does: shared/livePause.ts.
 *
 * Season 2's card also ends its pause: new dates, then the letter about them.
 * Lifting it without dates would leave weeks nobody is reminded of, so Resume
 * is only there while the old dates are still ahead.
 */
import { useEffect, useRef, useState } from "react";
import { CalendarOff, Loader2 } from "lucide-react";
import { AdminReturnLetter, type ReturnLetterHandle } from "@/components/admin/AdminReturnLetter";
import { AdminSeasonReturn } from "@/components/admin/AdminSeasonReturn";
import { AskFirst, OUTLINE_ON_DARK } from "@/components/admin/AskFirst";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { quietly } from "@/lib/pressFailed";
import { trpc } from "@/lib/trpc";
import { LIVE_SERIES, LIVE_SERIES_LABEL, type LiveSeries } from "@shared/livePause";

function when(d: Date | string): string {
  return new Date(d).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

const DESCRIPTION: Record<LiveSeries, string> = {
  season2:
    "The weekly Season 2 calls. Pausing cancels every upcoming week, turns off its reminder emails, takes the weeks off subscribers' calendars, and swaps the calendar buttons on the site for the pause notice. The weeks still to come return with new dates.",
  open_access:
    "The monthly new-moon Open Access calls. Pausing cancels every upcoming session, turns off its reminder emails, takes the sessions off subscribers' calendars, and swaps the calendar buttons on the site for the pause notice. Resuming brings back the sessions the pause cancelled.",
};

/** What a pause does to people, said before it happens. On a phone the button sits right above the letter. */
const PAUSE_QUESTION: Record<LiveSeries, string> = {
  season2: "Pause Season 2? Every upcoming session is cancelled and its reminders stop. Coming back takes new dates",
  open_access: "Pause the Open Access sessions? Every upcoming session is cancelled and its reminders stop",
};

/**
 * Whether these cards belong above the events list: while Season 2 is paused
 * and while its letter still has someone to reach, they are what an admin came
 * for. Seven new event cards pushed them eight phone screens down.
 *
 * Decided once, when both answers are in, and kept for the visit. A card that
 * moved up when Pause was pressed left the Circle's Pause button under the
 * same thumb, as if the press had failed.
 */
export function useLivePauseFirst(): boolean {
  const pause = trpc.events.adminLivePause.useQuery({ series: "season2" });
  const letter = trpc.liveReturn.adminLetter.useQuery({ series: "season2" });
  const [first, setFirst] = useState<boolean | null>(null);
  const answered = !pause.isLoading && !letter.isLoading;
  const data = letter.data?.ready ? letter.data : null;
  const now = !!pause.data?.paused || (data != null && (data.pressedAt == null || data.sending || data.left > 0));
  useEffect(() => { if (answered) setFirst((place) => place ?? now); }, [answered, now]);
  return first ?? false;
}

function SeriesCard({ series }: { series: LiveSeries }) {
  const utils = trpc.useUtils();
  const letter = useRef<ReturnLetterHandle>(null);
  const standing = useRef<HTMLParagraphElement>(null);
  const isSeason = series === "season2";
  const state = trpc.events.adminLivePause.useQuery({ series });
  const told = trpc.liveReturn.adminLetter.useQuery({ series: "season2" }, { enabled: isSeason });
  /** Someone has the letter, so changing the dates takes another one. */
  const letterOut = isSeason && !!told.data?.ready && told.data.sent > 0;
  const refresh = () => {
    void utils.events.adminLivePause.invalidate();
    void utils.events.livePause.invalidate();
    void utils.events.adminList.invalidate();
    if (!isSeason) return;
    void utils.liveReturn.invalidate();
    void utils.seasonSchedule.invalidate();
  };
  const setPaused = trpc.events.adminSetLivePause.useMutation({
    ...quietly,
    onSuccess: () => {
      refresh();
      standing.current?.focus(); // the button pressed is about to be another one, or gone
    },
  });
  const data = state.data;
  const label = LIVE_SERIES_LABEL[series];
  const canResume = !isSeason || !!data?.sessions.some((s) => s.status === "cancelled");

  return (
    <Card className="bg-[#0a1f14] border-[#e3ac4f]/30 mt-4">
      <CardHeader className="pb-2">
        <CardTitle className="text-white flex items-center gap-2 text-base">
          <CalendarOff className="w-4 h-4 text-[#e3ac4f]" />
          {label}
        </CardTitle>
        <CardDescription className="text-white/60">{DESCRIPTION[series]}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {state.isLoading && <Loader2 className="w-4 h-4 animate-spin text-white/60" />}
        {data && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <p ref={standing} tabIndex={-1} className={`focus:outline-none ${data.paused ? "text-amber-300" : "text-white/70"}`}>
                {data.paused
                  ? "Paused. Every upcoming session is cancelled and no reminder emails go out."
                  : data.sessions.length || !isSeason
                    ? "Running. Sessions are on the calendar and reminders send."
                    : "Not paused, and no session has a date yet."}
              </p>
              {data.paused ? canResume && (
                <Button
                  size="sm"
                  variant="outline"
                  className={OUTLINE_ON_DARK}
                  onClick={() => setPaused.mutate({ series, paused: false })}
                  disabled={setPaused.isPending}
                >
                  {isSeason ? "Resume with the old dates" : `Resume ${label}`}
                </Button>
              ) : (
                <AskFirst
                  label={`Pause ${label}`}
                  question={`${PAUSE_QUESTION[series]}${letterOut ? " and another letter" : ""}.`}
                  yes="Yes, pause"
                  pending={setPaused.isPending}
                  onYes={() => setPaused.mutate({ series, paused: true })}
                  className={`border ${OUTLINE_ON_DARK}`}
                />
              )}
            </div>
            {setPaused.data && (
              <p className="text-white/60 text-xs" role="status">
                {setPaused.data.result.paused
                  ? `Cancelled ${setPaused.data.result.cancelled} upcoming ${setPaused.data.result.cancelled === 1 ? "session" : "sessions"}.`
                  : `Reopened ${setPaused.data.result.reopened} ${setPaused.data.result.reopened === 1 ? "session" : "sessions"}.`}
              </p>
            )}
            {setPaused.error && (
              <p className="text-red-300 text-xs" role="alert">{setPaused.error.message}</p>
            )}
            {isSeason && (
              <>
                <AdminSeasonReturn
                  onBack={() => {
                    setPaused.reset(); // "Cancelled 7 upcoming sessions" is over: these have dates
                    refresh();
                    letter.current?.focus();
                  }}
                />
                <AdminReturnLetter ref={letter} series="season2" />
              </>
            )}
            <div>
              <p className="text-white/80 mb-1">Upcoming sessions</p>
              {data.sessions.length === 0 ? (
                <p className="text-white/60">None on the calendar.</p>
              ) : (
                <ul className="space-y-1">
                  {data.sessions.map((s) => (
                    <li key={s.id} className="text-white/80 tabular-nums">
                      {when(s.startTime)}
                      <span className="text-white/60"> · {s.title}</span>
                      {s.status === "cancelled" && <span className="text-red-300"> · cancelled</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function AdminLivePause() {
  return (
    <>
      {LIVE_SERIES.map((series) => (
        <SeriesCard key={series} series={series} />
      ))}
    </>
  );
}
