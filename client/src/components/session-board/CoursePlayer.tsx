/**
 * One clip per board stage. The iframe stays unloaded until someone taps play.
 * Live / Edited is remembered for the week. A finished stage grows a leaf on the path.
 */
import { useEffect, useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { OFFLINE, useFilmPress } from "@/components/FilmButton";
import { ScriptedPlayer } from "@/components/ScriptedPlayer";
import { unpressed } from "@/lib/pressFailed";
import { trpc } from "@/lib/trpc";
import { youtubeStill } from "@/lib/youtube";
import {
  courseModes,
  courseStorageKey,
  defaultCourseMode,
  formatClipClock,
  publishedSpan,
  readCourseProgress,
  seedCourse,
  sideHasTimes,
  videoIdFor,
  type CourseLocalProgress,
  type CourseMap,
  type CourseMode,
} from "@shared/sessionCourse";
import { SESSION_BOARD_SEASON } from "@shared/sessionBoard";

function storeProgress(week: number, progress: CourseLocalProgress) {
  try {
    localStorage.setItem(courseStorageKey(SESSION_BOARD_SEASON, week), JSON.stringify(progress));
  } catch {
    /* private window: the choice lasts for this visit */
  }
}

export function useWeekCourse(week: number, stageCount: number) {
  const [progress, setProgress] = useState<CourseLocalProgress>(() => {
    if (typeof window === "undefined") return { mode: "edited", stage: 0, watched: [] };
    try {
      return readCourseProgress(localStorage.getItem(courseStorageKey(SESSION_BOARD_SEASON, week)), stageCount);
    } catch {
      return { mode: "edited", stage: 0, watched: [] };
    }
  });
  const { user } = useAuth();
  const course = trpc.sessionBoard.course.useQuery({ week }, { retry: false, staleTime: 60_000 });
  const remote = trpc.sessionBoard.courseProgress.useQuery(
    { week },
    { enabled: !!user, retry: false, staleTime: 30_000 },
  );
  const mark = trpc.sessionBoard.markCourseWatched.useMutation(unpressed);
  const map = course.data ?? seedCourse(week);

  useEffect(() => {
    const incoming = remote.data?.watched;
    if (!incoming?.length) return;
    setProgress((prev) => {
      const watched = [...new Set([...prev.watched, ...incoming.filter((n) => n >= 0 && n < stageCount)])];
      if (watched.length === prev.watched.length && watched.every((n, i) => n === prev.watched[i])) return prev;
      const next = { ...prev, watched };
      storeProgress(week, next);
      return next;
    });
  }, [remote.data, stageCount, week]);

  const setMode = (mode: CourseMode) => {
    setProgress((prev) => {
      const next = { ...prev, mode };
      storeProgress(week, next);
      return next;
    });
  };

  const markWatched = (stageIndex: number) => {
    setProgress((prev) => {
      const watched = prev.watched.includes(stageIndex) ? prev.watched : [...prev.watched, stageIndex];
      const stage = Math.min(stageCount - 1, Math.max(prev.stage, stageIndex + 1));
      const next = { ...prev, watched, stage };
      storeProgress(week, next);
      return next;
    });
    if (user) mark.mutate({ week, stageIndex });
  };

  return { map, progress, setMode, markWatched };
}

function LeafMark({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 15 V7" stroke="currentColor" strokeWidth="1.4" fill="none" />
      <path d="M8 9 C8 5 4 4.2 2.8 3.2 C6 4 8 6.2 8 9Z" fill="currentColor" />
      <path d="M8 8 C8 4.2 12 3.2 13.2 2.2 C10 3.2 8 5.4 8 8Z" fill="currentColor" />
    </svg>
  );
}

export function CourseSprout() {
  return <LeafMark className="sb-sprout-mark" />;
}

function CourseThumb({ videoId }: { videoId: string }) {
  const [src, setSrc] = useState(() => youtubeStill(videoId));
  const [shownFor, setShownFor] = useState(videoId);
  if (shownFor !== videoId) {
    setShownFor(videoId);
    setSrc(youtubeStill(videoId));
  }
  useEffect(() => {
    if (typeof window === "undefined" || window.innerWidth < 900) return;
    let cancelled = false;
    const probe = new Image();
    probe.decoding = "async";
    probe.onload = () => {
      if (!cancelled && probe.naturalWidth >= 640) setSrc(youtubeStill(videoId, "maxresdefault"));
    };
    probe.src = youtubeStill(videoId, "maxresdefault");
    return () => { cancelled = true; };
  }, [videoId]);
  return (
    <img
      src={src}
      alt=""
      width={1280}
      height={720}
      loading="lazy"
      decoding="async"
      onError={() => setSrc(youtubeStill(videoId))}
    />
  );
}

/** One clip: its card, then the player once somebody presses it, and the way on when it has ended. */
function Clip({ name, videoId, start, end, onWatched, next }: {
  name: string;
  videoId: string;
  start: number;
  end: number | null;
  onWatched: () => void;
  /** The stage after this one, if there is one. */
  next: { short: string; go: () => void } | null;
}) {
  const [pressed, setPressed] = useState(false);
  const [ended, setEnded] = useState(false);
  const { offline, press } = useFilmPress(() => setPressed(true));
  const from = formatClipClock(start);
  return (
    <>
      {pressed ? (
        <div className="sb-course-frame" data-testid="course-frame">
          <ScriptedPlayer
            videoId={videoId}
            title={name}
            picture={youtubeStill(videoId)}
            start={start}
            end={end}
            onEnded={() => {
              setEnded(true);
              onWatched();
            }}
          />
        </div>
      ) : (
        <button
          type="button"
          className="sb-course-card"
          data-testid="course-play"
          aria-label={`Play clip: ${name}, ${end == null ? `from ${from}` : `${from} to ${formatClipClock(end)}`}`}
          onClick={press}
        >
          <CourseThumb videoId={videoId} />
          <span className="sb-course-card-glow" aria-hidden="true" />
          <span className="sb-course-leaf" aria-hidden="true">
            <LeafMark className="sb-course-leaf-mark" />
          </span>
          <span className="sb-course-card-play" aria-hidden="true">
            <span className="sb-course-play-mark" />
          </span>
          <span className="sb-course-card-caption">
            <span className="sb-course-card-name">{name}</span>
            <span className="sb-course-card-time">{offline ? OFFLINE : clipRange(start, end)}</span>
          </span>
        </button>
      )}
      <span role="status" className="sr-only">{offline && !pressed ? OFFLINE : ""}</span>
      {ended && next ? (
        <button type="button" className="sb-btn sb-primary sb-course-next" data-testid="course-next" onClick={next.go}>
          Next · {next.short}
        </button>
      ) : null}
    </>
  );
}

/** "0:00-0:59", or "12:30" for a clip that runs to the film's end. */
function clipRange(start: number, end: number | null): string {
  return end == null ? formatClipClock(start) : `${formatClipClock(start)}-${formatClipClock(end)}`;
}

function resumeIndex(progress: CourseLocalProgress, stageCount: number): number {
  if (progress.watched.length === 0) return progress.stage;
  const next = Math.max(...progress.watched) + 1;
  return Math.min(stageCount - 1, next);
}

export function CoursePlayer({
  week,
  stageIndex,
  stages,
  map,
  progress,
  setMode,
  markWatched,
  onGo,
}: {
  week: number;
  stageIndex: number;
  stages: { name: string; short: string }[];
  map: CourseMap | null;
  progress: CourseLocalProgress;
  setMode: (mode: CourseMode) => void;
  markWatched: (stageIndex: number) => void;
  onGo: (index: number) => void;
}) {
  const modes = map ? courseModes(map) : [];
  const mode: CourseMode = map ? defaultCourseMode(map, progress.mode) : "edited";
  const span = map?.spans.find((row) => row.stageIndex === stageIndex);
  const clip = publishedSpan(span, mode);
  const videoId = map ? videoIdFor(map, mode) : null;
  const stage = stages[stageIndex];
  const resume = resumeIndex(progress, stages.length);
  const showResume = (progress.watched.length > 0 || progress.stage > 0) && resume !== stageIndex && stages[resume];

  if (!map || modes.length === 0 || !stage) return null;

  const modeLabel = mode === "live" ? "Live" : "Edited";
  const coming = map ? modes.filter((item) => !sideHasTimes(map, item)) : [];

  return (
    <div className="sb-course" data-testid="course-player">
      <div className="sb-course-bar">
        {modes.length > 1 ? (
          <div className="sb-course-toggle" role="group" aria-label="Recording">
            {modes.map((item) => {
              const ready = map ? sideHasTimes(map, item) : false;
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={item === mode}
                  disabled={!ready}
                  data-testid={`course-mode-${item}`}
                  onClick={() => { if (ready) setMode(item); }}
                >
                  {/* A tick marks the chosen side, so colour is not the only cue (WCAG 1.4.1). */}
                  {item === mode && <span aria-hidden="true" className="sb-course-tick">✓</span>}
                  {item === "live" ? "Live" : "Edited"}
                </button>
              );
            })}
          </div>
        ) : (
          <span className="sb-course-side">{modeLabel}</span>
        )}
        {coming.map((item) => (
          <span key={item} className="sb-course-coming" data-testid={`course-coming-${item}`}>
            {item === "live" ? "Live times coming" : "Edited times coming"}
          </span>
        ))}
        {clip ? <span className="sb-course-range">{clipRange(clip.start, clip.end)}</span> : null}
        {showResume ? (
          <button type="button" className="sb-btn sb-small sb-course-resume" data-testid="course-continue" onClick={() => onGo(resume)}>
            Continue · {stages[resume].short}
          </button>
        ) : null}
      </div>

      {clip && videoId ? (
        <Clip
          // Another stage or the other recording is another clip, with nothing pressed yet.
          key={`${stageIndex} ${videoId} ${clip.start} ${clip.end}`}
          name={stage.name}
          videoId={videoId}
          start={clip.start}
          end={clip.end}
          onWatched={() => markWatched(stageIndex)}
          next={stages[stageIndex + 1] ? { short: stages[stageIndex + 1].short, go: () => onGo(stageIndex + 1) } : null}
        />
      ) : null}
    </div>
  );
}
