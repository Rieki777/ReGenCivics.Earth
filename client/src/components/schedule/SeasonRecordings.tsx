/**
 * The weeks of the Season that ran, in order, each opening its recording.
 *
 * /schedule and /season-schedule lead with this whenever the weekly sessions
 * are not running. The week, its name and its date come from the events rows,
 * so a week whose recording never went up still has its place in the list and
 * says so (Week 3's stream did not start, 2026-10-14). The library adds the
 * edited cut and how long it runs.
 */
import { useMemo } from "react";
import { Play, VideoOff } from "lucide-react";
import { SessionBoardLink } from "@/components/SessionBoardLink";
import { resolveWatchUrl, isPublicHistoricalEvent, toMs } from "@/lib/eventTemporal";
import { trpc } from "@/lib/trpc";
import { liveSeriesOf } from "@shared/livePause";
import type { SeasonWeekRow } from "@shared/seasonProgress";
import { SESSION_TIME_ZONE } from "@shared/sessionClock";
import { extractYoutubeVideoId } from "@shared/youtubeVideoId";

export type RanWeek = {
  week: number;
  title: string;
  description: string | null;
  start: Date;
  /** Null when no recording is up for the week. */
  watchUrl: string | null;
  thumbnail: string | null;
  /** "1h 11m", or null when the library has no length for it. */
  length: string | null;
};

/** "Oct 7", on the Pacific calendar the sessions run on. Short, so a phone keeps it on one line. */
const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: SESSION_TIME_ZONE });

/** "1h 11m", "31m". */
export function watchLength(seconds: number | null | undefined): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 60) return null;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/**
 * What the week covered: the first two sentences of its description. Those were
 * written before it met, and what follows them speaks to people about to come
 * ("so come and watch", "you invite them in at week thirteen").
 */
function covered(description: string | null | undefined): string | null {
  return description?.trim().split(/(?<=[.!?])\s+/).slice(0, 2).join(" ") || null;
}

/**
 * Season 2's rows from the public events list. `rows` is null until they load
 * (or when they cannot), so a page can tell "nothing ran" from "no answer".
 */
export function useSeasonWeeks(): {
  rows: SeasonWeekRow[] | null;
  ran: RanWeek[] | null;
  loading: boolean;
} {
  const events = trpc.events.list.useQuery({ includeCompleted: true });
  const library = trpc.recordings.library.useQuery();

  return useMemo(() => {
    const season = (events.data ?? []).filter(
      (e) => liveSeriesOf(e) === "season2" && e.episodeNumber != null && toMs(e.startTime) != null,
    );
    if (season.length === 0) return { rows: null, ran: null, loading: events.isLoading };

    const recordings = library.data ?? [];
    const rows = season.map((e) => ({
      week: e.episodeNumber,
      start: new Date(e.startTime),
      end: e.endTime ? new Date(e.endTime) : null,
      status: e.status,
    }));
    const ran = season
      .filter((e) => isPublicHistoricalEvent(e))
      .sort((a, b) => a.episodeNumber! - b.episodeNumber!)
      .map((e): RanWeek => {
        const rec =
          recordings.find((r) => r.id === e.recordingId) ?? recordings.find((r) => r.event?.id === e.id);
        const watchUrl = resolveWatchUrl({
          editedYoutubeUrl: rec?.editedYoutubeUrl,
          youtubeUrl: rec?.youtubeUrl,
          eventYoutubeUrl: e.youtubeUrl,
        });
        const videoId = extractYoutubeVideoId(watchUrl);
        return {
          week: e.episodeNumber!,
          title: e.title.replace(/^Week \d+:\s*/, ""),
          description: covered(e.description),
          start: new Date(e.startTime),
          watchUrl,
          thumbnail: videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null,
          length: watchLength(rec?.durationSeconds),
        };
      });
    return { rows, ran, loading: false };
  }, [events.data, events.isLoading, library.data]);
}

const CARD = "flex h-full flex-col rounded-2xl border border-white/15 bg-[#0d2818]/70 overflow-hidden";
/** A small picture beside the title on a phone, a wide one above it from sm up. */
const HEAD = "flex gap-4 p-3 sm:block sm:p-0";
const PICTURE = "relative block w-28 shrink-0 self-start overflow-hidden rounded-lg aspect-video sm:w-full sm:rounded-none";

function WeekHead({ w }: { w: RanWeek }) {
  return (
    <div className="min-w-0 flex-1 sm:px-5 sm:pt-4">
      <p className="text-sm text-white/75">
        <span className="font-semibold text-[#7dd87d]">Week {w.week}</span>
        {` · ${day.format(w.start)}`}
        {w.length ? ` · ${w.length}` : ""}
      </p>
      <h3 className="mt-0.5 text-base font-bold leading-snug text-white sm:text-lg">
        {/* "Co-Creation" stays whole when the title wraps. */}
        {w.title.split(/(\S+-\S+)/).map((part, i) => (i % 2 ? <span key={i} className="whitespace-nowrap">{part}</span> : part))}
      </h3>
    </div>
  );
}

function WeekCard({ w }: { w: RanWeek }) {
  return (
    <li className={CARD}>
      {w.watchUrl ? (
        <a
          href={w.watchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`group ${HEAD} rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white`}
        >
          <span className={`${PICTURE} bg-black`}>
            {w.thumbnail && (
              <img
                src={w.thumbnail}
                alt=""
                width={480}
                height={360}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
            )}
            <span className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#7dd87d] text-[#1a472a] shadow-lg transition-transform motion-safe:group-hover:scale-110 sm:h-12 sm:w-12">
                <Play className="ml-0.5 h-4 w-4 fill-current sm:h-5 sm:w-5" />
              </span>
            </span>
          </span>
          <WeekHead w={w} />
          <span className="sr-only">Watch on YouTube, in a new tab</span>
        </a>
      ) : (
        <div className={HEAD}>
          <span className={`${PICTURE} bg-white/[0.06]`} aria-hidden="true">
            <span className="absolute inset-0 flex items-center justify-center">
              <VideoOff className="h-6 w-6 text-white/50 sm:h-8 sm:w-8" />
            </span>
          </span>
          <WeekHead w={w} />
        </div>
      )}
      <div className="flex flex-1 flex-col px-3 pb-3 sm:px-5 sm:pb-4">
        {!w.watchUrl && <p className="text-sm font-semibold text-[#e3ac4f] sm:mt-2">No recording is up for this week.</p>}
        {w.description && <p className="mt-1 text-sm leading-relaxed text-white/80 sm:mt-2">{w.description}</p>}
        <SessionBoardLink week={w.week} status="completed" className="mt-auto self-start pt-1" />
      </div>
    </li>
  );
}

/** The grid itself. Null weeks while loading hold their space; on a failure the page says so instead. */
export function SeasonRecordings({ weeks }: { weeks: readonly RanWeek[] | null }) {
  const grid = "grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3";
  if (!weeks) {
    return (
      <div role="status">
        <span className="sr-only">Loading the recordings.</span>
        <div className={grid} aria-hidden="true">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-32 rounded-2xl border border-white/10 bg-white/5 sm:h-80" />
          ))}
        </div>
      </div>
    );
  }
  return (
    <ol className={grid} aria-label="The weeks that ran">
      {weeks.map((w) => (
        <WeekCard key={w.week} w={w} />
      ))}
    </ol>
  );
}
