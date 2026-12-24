/**
 * "Bring the sessions back", on Season 2's card on Admin > Events.
 *
 * Shown while weeks remain and none has a date ahead. The admin picks the first
 * date and the weekly time, skips the dates that don't work, and one press
 * saves them all, turns their reminders on and ends the pause. The dates listed
 * here are the ones saved: the server checks them against the same rules
 * (shared/seasonReturn.ts) and refuses the lot if anything changed meanwhile.
 */
import { useId, useMemo, useState } from "react";
import { CalendarCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatLocalDateShort, formatLocalTime, viewerIsPacific } from "@/lib/calendarLinks";
import { trpc } from "@/lib/trpc";
import { pacificYmd } from "@shared/interopCircle";
import { isYmd, returnDates, returnPlanProblem, returnPlanWarnings, suggestedFirstDay } from "@shared/seasonReturn";
import { sessionSpan, weekList } from "@shared/seasonProgress";
import { SEASON_SLOT_KEYS, seasonSlot, weekdayOfYmd, type SeasonSlotTime } from "@shared/seasonSchedule";
import { SESSION_TIME_ZONE } from "@shared/sessionClock";

const FIELD =
  "min-h-11 rounded-lg border border-white/45 bg-[#0a1f14] px-3 text-base text-white [color-scheme:dark] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e3ac4f] md:text-sm";
const LABEL = "mb-1 block text-white/80";

/** "Wed, Jan 27, 2027, 10:00 AM PST" */
const pacific = (d: Date) =>
  d.toLocaleString("en-US", {
    timeZone: SESSION_TIME_ZONE, weekday: "short", month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  });

/** Short, because a phone cuts the rest off; the day and hour are said below the fields. */
const VOTED_BY = { vote: "The vote's time", pin: "The pinned time", season: "The Season's time so far" } as const;

const keyOf = (day: string) => SEASON_SLOT_KEYS.find((k) => seasonSlot(k, 0).weekday === weekdayOfYmd(day))!;

export function AdminSeasonReturn({ onBack }: { onBack: () => void }) {
  const ids = useId();
  const state = trpc.liveReturn.adminState.useQuery();
  const bringBack = trpc.liveReturn.adminBringBack.useMutation({
    onSuccess: onBack,
    onError: () => void state.refetch(), // said under the button, with what is true now above it
  });
  const [byHand, setByHand] = useState(false);
  const [hour, setHour] = useState<number | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());

  const data = state.data;
  const now = new Date();
  const first = picked ?? (data ? suggestedFirstDay(data.voted, now) : "");
  const usable = isYmd(first);
  const voted = data?.voted;
  const slot: SeasonSlotTime | null = !voted
    ? null
    : byHand && usable
      ? { key: keyOf(first), hourPT: hour ?? voted.hourPT }
      : { key: voted.key, hourPT: voted.hourPT };
  const remaining = useMemo(() => (data?.weeks ?? []).map((w) => w.week), [data]);
  const dates = slot && usable ? returnDates(first, slot, remaining, skipped) : [];
  const weeks = dates.flatMap((d) => (d.week == null ? [] : [{ week: d.week, day: d.day }]));
  const problem = !voted || !slot
    ? null
    : usable
      ? returnPlanProblem({ slot, byHand, weeks }, remaining, voted, now)
      : "Pick the first date.";

  const warnings = slot && !problem ? returnPlanWarnings({ slot, byHand, weeks }, now) : [];

  if (!data?.canReturn || !voted || !slot) return null;

  const title = (week: number) => data.weeks.find((w) => w.week === week)?.title ?? `Week ${week}`;
  const clash = (start: Date) =>
    data.others.find((o) => {
      const from = new Date(o.start).getTime();
      const to = o.end ? new Date(o.end).getTime() : from + 2 * 3_600_000;
      return from < start.getTime() + data.minutes * 60_000 && to > start.getTime();
    });
  const met = dates.filter((d) => d.week != null);

  function toggleSkip(day: string) {
    setSkipped((was) => {
      const next = new Set(was);
      if (!next.delete(day)) next.add(day);
      return next;
    });
  }

  return (
    <section aria-labelledby={`${ids}-title`} className="-mx-3 rounded-xl border border-[#e3ac4f]/50 p-3 sm:mx-0 sm:p-4">
      <h3 id={`${ids}-title`} className="flex items-center gap-2 text-base font-semibold text-white">
        <CalendarCheck className="h-4 w-4 text-[#e3ac4f]" aria-hidden="true" />
        Bring the sessions back
      </h3>
      <p className="mt-1 text-white/75">
        One press saves these dates, turns their reminders on{data.paused ? " and ends the pause" : ""}. It emails nobody:
        the letter is the next step.
      </p>

      <div className="mt-4 flex flex-wrap gap-4">
        <div className="min-w-0 max-w-full">
          <label className={LABEL} htmlFor={`${ids}-time`}>Weekly time</label>
          <select
            id={`${ids}-time`}
            value={byHand ? "hand" : "vote"}
            onChange={(e) => setByHand(e.target.value === "hand")}
            className={`${FIELD} w-full`}
          >
            <option value="vote">{VOTED_BY[data.votedBy]}</option>
            <option value="hand">A time I set</option>
          </select>
        </div>
        <div>
          <label className={LABEL} htmlFor={`${ids}-first`}>First date</label>
          <input
            id={`${ids}-first`}
            type="date"
            value={first}
            min={pacificYmd(now)}
            onChange={(e) => setPicked(e.target.value)}
            className={FIELD}
          />
        </div>
        {byHand && (
          <div>
            <label className={LABEL} htmlFor={`${ids}-hour`}>Pacific hour</label>
            <select
              id={`${ids}-hour`}
              value={slot.hourPT}
              onChange={(e) => setHour(Number(e.target.value))}
              className={FIELD}
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>{seasonSlot("mon", h).hour}</option>
              ))}
            </select>
          </div>
        )}
      </div>
      <p className="mt-2 text-white/75">
        {byHand
          ? `The day of the week comes from the first date${usable ? `: ${seasonSlot(slot.key, slot.hourPT).label}` : ""}. While you set the time, the pages ask for no votes. To hand it back, choose Follow the vote under Season Schedule. That can move every week and email the projects at once.`
          : data.votedBy === "pin"
            ? `${voted.label}. It is pinned, so there is no vote on it. To hand it back, choose Follow the vote under Season Schedule.`
            : `${voted.label}. The vote keeps moving these weeks, counted from the dates below.`}
      </p>

      {dates.length > 0 && (
        <ol className="mt-4 divide-y divide-white/10 border-y border-white/10">
          {dates.map((d) => {
            const other = d.week == null ? undefined : clash(d.start);
            return (
              <li key={d.day} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                <div className="min-w-0">
                  <p className={d.week == null ? "text-white/70" : "font-medium text-white"}>
                    {d.week == null ? "Skipped" : title(d.week)}
                  </p>
                  <p className="tabular-nums text-white/75">
                    {pacific(d.start)}
                    {!viewerIsPacific(d.start) && (
                      <>
                        <span className="hidden sm:inline"> · </span>
                        <span className="block sm:inline">For you: {formatLocalDateShort(d.start)}, {formatLocalTime(d.start)}</span>
                      </>
                    )}
                  </p>
                  {other && <p className="text-amber-300">Same time as {other.title}</p>}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={`${d.week == null ? "Use" : "Skip"} ${pacific(d.start)}`}
                  className="min-h-11 border-white/45 bg-transparent text-white hover:bg-white/10 hover:text-white"
                  onClick={() => toggleSkip(d.day)}
                >
                  {d.week == null ? "Use this date" : "Skip this date"}
                </Button>
              </li>
            );
          })}
        </ol>
      )}

      <div className="mt-4 space-y-2">
        {met.length > 0 && !problem && (
          <p className="text-white">
            {weekList(remaining)}: {sessionSpan(met[0].start, met[met.length - 1].start)}.
          </p>
        )}
        {!problem && dates.length > met.length && !byHand && data.votedBy !== "pin" && (
          <p className="text-white/75">
            If the vote picks another day, a session can land in a week you skipped. To hold these dates, choose A time I set.
          </p>
        )}
        {warnings.map((w) => <p key={w} className="text-amber-300">{w}</p>)}
        {problem && <p id={`${ids}-problem`} className="text-amber-300">{problem}</p>}
        <Button
          type="button"
          className="h-auto min-h-11 max-w-full whitespace-normal bg-[#e3ac4f] font-semibold text-[#0a1f14] hover:bg-[#f0c070] aria-disabled:opacity-70"
          aria-disabled={problem != null || bringBack.isPending}
          aria-describedby={problem ? `${ids}-problem` : undefined}
          onClick={() => {
            if (!problem && !bringBack.isPending) bringBack.mutate({ slot, byHand, weeks });
          }}
        >
          {bringBack.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
          {data.paused ? "Save the dates and end the pause" : "Save the dates"}
        </Button>
        {bringBack.error && <p className="text-red-300" role="alert">{bringBack.error.message}</p>}
        <p className="text-white/75">Calendars people subscribed to get the new dates by themselves. The old public Google Calendar does not.</p>
      </div>
    </section>
  );
}
