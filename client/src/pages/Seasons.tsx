/**
 * Seasons: the ReGen Civics Year.
 *
 * The page opens on the wheel (SeasonWheel): the four seasons, what each one is
 * for, and where we are right now. Below it: this winter's Season 2 incubator,
 * who each cohort is for and how it is chosen, the gatherings that turn the
 * year, the journey so far, and the way in.
 *
 * Until 2026-09-24 this page called the incubator "Spring" and ran three
 * different four-season models at once (the hero, the rhythm cards, and a
 * "project growth cycle"). Rye's rulings that day: the incubator is the Design
 * Season (winter); the seasons go by Design, Resource, Build, and Rest; the
 * timelines are loose this first year; Season 2 applications are closed (they
 * reopened, rolling, on 2026-10-01: shared/applicationWindow.ts).
 * The seasons now come from shared/regenYear.ts, Season 2's weeks from
 * shared/season2Curriculum.ts, its dates from shared/sessionClock.ts, and every
 * word about the cooperative from COOP in shared/fund.ts (the old FUND export
 * was retired 2026-09-27). Nothing on this page restates them.
 *
 * What it says about Season 2's weekly sessions (what ran, what is next, whether
 * they are paused) comes from shared/seasonProgress.ts, which reads the live
 * rows and the pause switch. Until both answer, the page says less. On
 * 2026-12-23 it worked that out from the published dates instead, and told
 * visitors the Design Season was complete and the crowdpooling round open.
 */

import { useMemo, useState, type ReactNode } from "react";
import { Link } from "wouter";
import {
  ArrowRight,
  BookOpen,
  Building,
  Calendar,
  CheckCircle,
  ChevronDown,
  Clock,
  Compass,
  MapPin,
  Moon,
  PauseCircle,
  Play,
  Radio,
  Sparkles,
  Sprout,
  Star,
  Sun,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { AnimatedSection } from "@/components/AnimatedSection";
import { SEO, pageSEO } from "@/components/SEO";
import { BackButton } from "@/components/BackButton";
import { RelatedContent, relatedContentMap } from "@/components/RelatedContent";
import { SeasonWheel } from "@/components/SeasonWheel";
import { SEASON_LOOK } from "@/lib/seasonLook";
import { SEASON2_CURRICULUM } from "@shared/season2Curriculum";
import { SessionBoardLink } from "@/components/SessionBoardLink";
import {
  SESSION_DURATION_HOURS,
  SESSION_START_HOUR_PT,
  SESSION_TIME_ZONE,
} from "@shared/sessionClock";
import type { SeasonSlot } from "@shared/seasonSchedule";
import { useSeasonSchedule, type SeasonSessionView } from "@/hooks/useSeasonSchedule";
import { useLivePause } from "@/components/LivePauseNotice";
import { returnedWeeksLine } from "@shared/seasonReturn";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import { DATES_BY_EMAIL, ranCount, ranLine, restLine, roundLine, seasonProgress, sessionDay, sessionSpan, type SeasonPhase, type SeasonProgress } from "@shared/seasonProgress";
import { SEASON_2_ROLLING } from "@shared/incubatorSeason";
import { JOIN_PATH, SEEDS_YOUTUBE_URL } from "@shared/sessionLinks";
import {
  REGEN_SEASONS,
  REGEN_SEASON_ORDER,
  SEASON_ONE,
  TURNING_POINTS,
  regenSeasonSpan,
  type PlayMove,
  type RegenSeasonKey,
} from "@shared/regenYear";
import { COOP } from "@shared/fund";
import { APPLY_BUTTON_LABEL } from "@shared/applicationWindow";
import { ApplicationsNotice } from "@/components/ApplicationsNotice";

const display = { fontFamily: "var(--font-display)" } as const;
const WINTER = SEASON_LOOK.winter;

const pacificDay = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  timeZone: "America/Los_Angeles",
});
const pacificShort = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "America/Los_Angeles",
});

function hourLabel(h: number) {
  return `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;
}
const SESSION_TIME = `${hourLabel(SESSION_START_HOUR_PT)} Pacific`;

type Week = (typeof SEASON2_CURRICULUM)[number] & { start: Date | null; end: Date | null };

/**
 * The thirteen weeks with their real dates: the shared curriculum, timed by the
 * live rows. A week with no row has no date, which is what a paused week is.
 */
function weeksFrom(sessions: readonly SeasonSessionView[]): Week[] {
  return SEASON2_CURRICULUM.map((ep) => {
    const s = sessions.find((x) => x.week === ep.week);
    return { ...ep, start: s?.start ?? null, end: s?.end ?? null };
  });
}

const TOTAL_WEEKS = SEASON2_CURRICULUM.length;

/** What each season is for, said of the one we are in. Winter with its sessions running has its own lines. */
const SEASON_LEAD: Record<RegenSeasonKey, { before: string; accent: string; body: string }> = {
  winter: {
    before: "This season, land projects",
    accent: "design their games",
    body: "Each project works out how its village decides, shares value, holds roles, and stays legal and fair. The Resource Season begins at the December solstice, and the shared crowdpool launches at the March equinox.",
  },
  spring: {
    before: "This season, land projects",
    accent: "get ready to crowdpool",
    body: "Each project lines up the hands, roles, tools, materials and money it needs. At the March equinox they launch their crowdpools together: the Season 2 cohort, and every community project that is ready.",
  },
  summer: {
    before: "This season, the designs",
    accent: "meet the ground",
    body: "The crowdpools launched together at the March equinox. Now we plant gardens, raise buildings, and hold work parties and festivals on the land.",
  },
  fall: {
    before: "This season, we",
    accent: "harvest and rest",
    body: "Harvest gatherings fill the land projects, and then we take real time off. Land projects apply for the next season, which starts at the September equinox.",
  },
};

/** Where the site sends people who want Season 2's sessions, by what there is to see. */
function sessionsLink(phase: SeasonPhase): { label: string; what: string } {
  return phase === "unknown"
    ? { label: "See the sessions", what: "See Season 2's sessions, then crowdpool with the cohort if you're ready." }
    : { label: "Watch the weeks that ran", what: "Watch the weeks of Season 2 that ran, then crowdpool with the cohort if you're ready." };
}

const localWhen = (() => {
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: "long",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    });
  } catch {
    return null;
  }
})();

/**
 * Open Access sessions start at 11am Pacific. The Season's weekly time is the
 * land projects' pick on the Season Schedule (Rye, 2026-09-28), chosen for the
 * zones the cohort lives in: Hawaii and across the Americas. Tell each visitor
 * when the next one lands for them.
 */
function SessionTimesNote({
  now,
  weeks,
  scheduled,
  voting,
  setByHand,
  openAccess,
}: {
  now: Date;
  weeks: readonly Week[];
  scheduled: SeasonSlot;
  voting: boolean;
  /** An admin set the time, so it follows no vote. */
  setByHand: boolean;
  /** False while the Open Access calls are paused. */
  openAccess: boolean;
}) {
  const next = weeks.find((w) => w.start && w.start > now)?.start ?? null;
  let zone = "";
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    /* unknown zone: skip the local line */
  }
  const local = next && localWhen && zone && zone !== SESSION_TIME_ZONE ? localWhen.format(next) : null;
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-6 md:p-8 flex flex-col md:flex-row md:items-center gap-5">
      <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center shrink-0">
        <Clock className="w-6 h-6 text-[#f0ebe3]" aria-hidden="true" />
      </div>
      <div>
        <h3 className="text-lg md:text-xl font-bold text-white mb-1" style={display}>
          Session times for every region
        </h3>
        <p className="text-white/75 text-sm md:text-base leading-relaxed safe-prose">
          {voting
            ? `The cohort meets ${scheduled.label} for now, and the land projects are picking the weekly time on the `
            : `The cohort meets ${scheduled.label}${setByHand ? ". Every week is on the " : ", following the land projects' vote on the "}`}
          <Link href="/season-schedule" className="underline underline-offset-2 hover:text-white">
            Season Schedule
          </Link>
          .{openAccess ? ` Open Access Sessions start at ${SESSION_TIME}.` : ""}
          {local ? ` Where you are, the next Season session lands on ${local}.` : ""}
        </p>
      </div>
    </div>
  );
}

// ─── The journey, placed on the wheel ───────────────────────────────────────

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Sep to Dec 2026", "Dec 2026 to Mar 2027": one season of a cohort's year. */
function windowLabel(key: RegenSeasonKey, winterYear: number) {
  const next = REGEN_SEASON_ORDER[(REGEN_SEASON_ORDER.indexOf(key) + 1) % 4];
  const startYear = key === "winter" || key === "spring" ? winterYear : winterYear + 1;
  const endYear = key === "winter" ? winterYear : winterYear + 1;
  const a = MONTH[TURNING_POINTS[key].month - 1];
  const b = MONTH[TURNING_POINTS[next].month - 1];
  return startYear === endYear ? `${a} to ${b} ${endYear}` : `${a} ${startYear} to ${b} ${endYear}`;
}

type Stop = {
  id: string;
  when: string;
  title: string;
  label: string;
  color: string;
  /** Where this stop sits on the wheel, for working out past, now and next. */
  at: [seasonNumber: number, season: RegenSeasonKey] | "past";
  items: string[];
};

const S2_WINTER_YEAR = 2026;

const JOURNEY: Stop[] = [
  {
    id: "s1",
    when: String(SEASON_ONE.year),
    title: "Season 1",
    label: "The first incubator",
    color: "#d4a574",
    at: "past",
    items: [
      `${SEASON_ONE.applied} land projects applied, ${SEASON_ONE.presented} presented, and ${SEASON_ONE.selected} became our first cohort`,
      "The Regenerative Infinite Games framework, built and tested",
      "The 13-week curriculum, developed and refined",
      "The first alliance partners and the idea of crowdpooling",
    ],
  },
  {
    id: "long-winter",
    when: "2022 to 2026",
    title: "The long build",
    label: "Rest, research, and building the tools",
    color: "#d4a574",
    at: "past",
    items: [
      "Tokenomics and the two tokens of the Game, designed",
      "Quests, Games, and crowdpooling built out",
      "Hypha DAO governance, implemented and refined",
      "An earlier fund design, now being redesigned as a member-owned cooperative",
      "Legal and regulatory research for the cooperative",
    ],
  },
  {
    id: "s2-winter",
    when: windowLabel("winter", S2_WINTER_YEAR),
    title: "Season 2 · Design",
    label: "Land projects design their games",
    color: SEASON_LOOK.winter.color,
    at: [2, "winter"],
    items: [
      "A 13-week plan: governance, Game Guides, economies, tokens, legal structures",
      "The ReGen Game template and custom land games",
      "$ReGen and RGVoice live on Base for the Game",
    ],
  },
  {
    id: "s2-spring",
    when: windowLabel("spring", S2_WINTER_YEAR),
    title: "Resource",
    label: "Getting ready for the shared crowdpool",
    color: SEASON_LOOK.spring.color,
    at: [2, "spring"],
    items: [
      "Each project lines up its roles, tools, time, materials and money",
      `Design of the ${COOP.name} continues with land projects, future members and counsel`,
    ],
  },
  {
    id: "s2-summer",
    when: windowLabel("summer", S2_WINTER_YEAR),
    title: "Build",
    label: "On the land",
    color: SEASON_LOOK.summer.color,
    at: [2, "summer"],
    items: [
      "Gardens planted and buildings raised across the cohort's land",
      "Work parties, land visits, and festivals",
    ],
  },
  {
    id: "s2-fall",
    when: windowLabel("fall", S2_WINTER_YEAR),
    title: "Rest",
    label: "Harvest and rest",
    color: SEASON_LOOK.fall.color,
    at: [2, "fall"],
    items: [
      "Harvest gatherings at the land projects",
      "Rest, healing, and village life",
      "Season 3 applications",
    ],
  },
  {
    id: "s3",
    when: `From ${MONTH[TURNING_POINTS.winter.month - 1]} ${S2_WINTER_YEAR + 1}`,
    title: "Season 3 · Design",
    label: "The Handoff Festival",
    color: SEASON_LOOK.winter.color,
    at: [3, "winter"],
    items: [
      "The Season 2 cohort celebrates its harvest and hands the wheel on",
      "A new cohort of land projects sits down to design their games",
    ],
  },
];

type StopStatus = "complete" | "active" | "future" | "paused" | "unknown";
const STOP_CHIP: Record<StopStatus, string | null> = {
  complete: "Complete",
  active: "Now",
  future: "Coming",
  paused: "On pause",
  // The calendar has moved past it and we cannot say it finished.
  unknown: null,
};

/** Season 2's Design stop is over when its weeks are, whatever the calendar says. */
function designStatus(phase: SeasonPhase, byCalendar: StopStatus): StopStatus {
  if (phase === "finished") return "complete";
  if (phase === "paused") return "paused";
  if (phase === "running") return "active";
  return byCalendar === "complete" ? "unknown" : byCalendar;
}

/** The lines only the live rows and the date can write. */
function stopItems(stop: Stop, progress: SeasonProgress, now: Date): string[] {
  if (stop.id === "s2-winter" && progress.ran?.length) {
    const lines = [ranLine(progress.ran, TOTAL_WEEKS)];
    if (progress.phase === "paused" || progress.phase === "between") lines.push(restLine(progress.ran, TOTAL_WEEKS));
    // List items here carry no end stop.
    return [...lines.filter(Boolean).map((l) => l.replace(/\.$/, "")), ...stop.items];
  }
  if (stop.id === "s2-spring") {
    const opens = now.getTime() < SEASON_2_ROLLING.closes.getTime() ? "opens" : "opened";
    return [`The crowdpooling round ${opens} ${SEASON_2_ROLLING.closesOn}, for the cohort and every community project that is ready`, ...stop.items];
  }
  return stop.items;
}

function stopStatus(stop: Stop, now: Date): StopStatus {
  if (stop.at === "past") return "complete";
  const span = regenSeasonSpan(now);
  const [n, key] = stop.at;
  const here = span.seasonNumber * 4 + REGEN_SEASON_ORDER.indexOf(span.season);
  const there = n * 4 + REGEN_SEASON_ORDER.indexOf(key);
  if (there < here) return "complete";
  if (there === here) return "active";
  return "future";
}

// ─── Where things stand ─────────────────────────────────────────────────────

const STATUS_ACTION =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80";
const STATUS_FILLED = `${STATUS_ACTION} font-bold`;
const STATUS_OUTLINE = `${STATUS_ACTION} border border-white/40 font-semibold text-white hover:bg-white/10`;

function StatusCard({
  Icon,
  color,
  title,
  action,
  children,
}: {
  Icon: LucideIcon;
  color: string;
  title: string;
  action: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="glass-panel flex h-full flex-col rounded-3xl p-6 md:p-8" style={{ borderColor: `${color}66` }}>
      <div className="flex items-center gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl" style={{ background: `${color}22` }}>
          <Icon className="h-6 w-6" style={{ color }} aria-hidden="true" />
        </div>
        <h3 className="text-xl md:text-2xl font-bold leading-snug text-white text-balance" style={display}>
          {title}
        </h3>
      </div>
      <p className="mt-4 text-white/85 leading-relaxed">{children}</p>
      <div className="mt-auto flex flex-wrap gap-3 pt-5">{action}</div>
    </div>
  );
}

// ─── Page ───────────────────────────────────────────────────────────────────

export default function Seasons() {
  const now = useMemo(() => new Date(), []);
  const { sessions, scheduled, data: schedule } = useSeasonSchedule();
  // The rows the server sent. The hook's stand-ins (every week on its opening
  // date) are left out: they are not an answer.
  const rows = schedule?.sessions?.length ? sessions : null;
  const weeks = useMemo(() => weeksFrom(rows ?? []), [rows]);
  const voting = schedule ? !schedule.decided && !schedule.setByHand : false;
  const livePause = useLivePause();
  const progress = useMemo(
    () =>
      seasonProgress({
        rows,
        paused: livePause.known ? livePause.season2 : null,
        now,
        total: TOTAL_WEEKS,
      }),
    [rows, livePause.known, livePause.season2, now],
  );
  const { phase, ran } = progress;
  /** "Weeks 7 to 13 run January 27 through March 17, 2027.", after a return. */
  const back = useMemo(() => returnedWeeksLine(schedule?.newDates, rows ?? []), [schedule, rows]);
  /** Sessions are ahead: their time, their stream and their weekly rhythm are true again. */
  const live = phase === "running" || phase === "before";
  const openAccessOn = livePause.known && !livePause.open_access;
  const span = regenSeasonSpan(now);
  const season = REGEN_SEASONS[span.season];
  const look = SEASON_LOOK[span.season];
  const lead = SEASON_LEAD[span.season];
  const watch = sessionsLink(phase);
  const designMove: PlayMove | undefined = live
    ? undefined
    : { who: "Land projects", what: watch.what, href: "/schedule", label: watch.label };
  const relatedPages = live
    ? relatedContentMap.seasons.pages
    : [
        phase === "unknown"
          ? { href: "/schedule", title: "Season 2 Sessions", description: "Recordings of past sessions, and any dates ahead." }
          : { href: "/schedule", title: "Season 2 Recordings", description: "The weeks that ran, in order, free to watch." },
        ...relatedContentMap.seasons.pages.slice(1),
      ];
  const [curriculumOpen, setCurriculumOpen] = useState(false);
  const [selectionOpen, setSelectionOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#0d2818]">
      <BackButton />
      <SEO {...pageSEO.seasons} />

      {/* ── 1. The wheel ── */}
      <SeasonWheel now={now} designMove={designMove} />

      {/* ── 2. The season we are in, and where Season 2's sessions stand ── */}
      <section id="season-2" className="relative py-20 px-4 bg-gradient-to-b from-[#0d2818] via-[#0e3334] to-[#0d2818]">
        <div className="container mx-auto max-w-5xl">
          <AnimatedSection animation="fade-in" className="text-center mb-12">
            <p
              className="inline-flex items-center gap-2 rounded-full px-4 py-2 mb-6 text-sm font-semibold border"
              style={{ color: look.color, background: `${look.color}14`, borderColor: `${look.color}40` }}
            >
              <look.Icon className="h-4 w-4" aria-hidden="true" />
              Season {span.seasonNumber} · the {season.title}
            </p>
            <h2 className="text-3xl md:text-5xl font-bold text-white mb-5 leading-tight text-balance" style={display}>
              {span.season === "winter" && live ? "This season, thirteen land projects" : lead.before}{" "}
              <span style={{ color: look.color }}>{lead.accent}</span>
            </h2>
            <p className="text-lg text-white/85 max-w-3xl mx-auto leading-relaxed safe-prose">
              {span.season === "winter" && live
                ? "Season 2 opens with the Design Season and our incubator. For 13 weeks, thirteen regenerative land projects design how their villages decide, share value, hold roles, and stay legal and fair. The Resource Season begins at the December solstice. The shared crowdpool launches at the March equinox, joined by every community project that's ready. Anyone can follow along live."
                : lead.body}
            </p>
          </AnimatedSection>

          {/* The round ahead, beside where the sessions stand. While the Design
              Season's sessions run, the paragraph above already names the round. */}
          <div className={`mb-12 grid gap-5 ${span.season === "winter" && live ? "" : "md:grid-cols-2"}`}>
            {!(span.season === "winter" && live) && (
              <AnimatedSection animation="slide-up" className="h-full">
                <StatusCard
                  Icon={Sprout}
                  color={SEASON_LOOK.spring.color}
                  title={roundLine(now)}
                  action={
                    <Link href="/crowd-pooling" className={STATUS_OUTLINE}>
                      How crowdpooling works
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  }
                >
                  The Season 2 cohort and every community project that is ready launch their campaigns together. There is
                  room for far more than thirteen.
                </StatusCard>
              </AnimatedSection>
            )}
            <AnimatedSection animation="slide-up" className="h-full">
              {phase === "before" && progress.next ? (
                <StatusCard
                  Icon={Calendar}
                  color={WINTER.color}
                  title="Selection Day is open to everyone"
                  action={
                    <a href={JOIN_PATH} className={STATUS_FILLED} style={{ background: WINTER.color, color: WINTER.ink }}>
                      Join Selection Day
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </a>
                  }
                >
                  {pacificDay.format(progress.next.start)}, {SESSION_TIME}. Every applying project shares what they are
                  building, and the season council chooses the thirteen live on the call. Come and watch.
                </StatusCard>
              ) : phase === "running" && (progress.week || progress.next) ? (
                <StatusCard
                  Icon={Radio}
                  color={WINTER.color}
                  title={
                    progress.week
                      ? `Week ${progress.week} of ${TOTAL_WEEKS}: ${weeks[progress.week - 1]?.title ?? ""}`
                      : `Week ${progress.next!.week} is next: ${sessionDay(progress.next!.start)}`
                  }
                  action={
                    <>
                      <a
                        href={SEEDS_YOUTUBE_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={STATUS_FILLED}
                        style={{ background: WINTER.color, color: WINTER.ink }}
                      >
                        Watch on the SEEDS channel
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </a>
                      <Link href="/schedule" className={STATUS_OUTLINE}>
                        <Calendar className="h-4 w-4" aria-hidden="true" />
                        Full schedule
                      </Link>
                    </>
                  }
                >
                  The cohort meets {scheduled.label}, and the sessions stream on the SEEDS channel for anyone who wants to
                  follow along. If your project is ready by the last week, join the community crowdpooling round.
                  {progress.next ? ` Next session: ${pacificDay.format(progress.next.start)}.` : ""}
                </StatusCard>
              ) : (
                <StatusCard
                  Icon={phase === "paused" ? PauseCircle : Calendar}
                  color={phase === "paused" ? "#e3ac4f" : WINTER.color}
                  title={
                    phase === "paused"
                      ? livePause.open_access
                        ? LIVE_PAUSE_NOTICE.heading
                        : "Season 2's sessions are on pause"
                      : phase === "between"
                        ? "Season 2 so far"
                        : phase === "finished"
                          ? `Season 2's ${TOTAL_WEEKS} weeks are done`
                          : "Season 2's weekly sessions"
                  }
                  action={
                    <Link href="/schedule" className={STATUS_FILLED} style={{ background: "#7dd87d", color: "#1a472a" }}>
                      {phase !== "unknown" && <Play className="h-4 w-4 fill-current" aria-hidden="true" />}
                      {watch.label}
                    </Link>
                  }
                >
                  {ran?.length && phase !== "unknown"
                    ? [ranLine(ran, TOTAL_WEEKS), phase === "finished" ? "" : restLine(ran, TOTAL_WEEKS)].filter(Boolean).join(" ")
                    : "Recordings of past sessions, and any dates ahead, are on the schedule page."}
                  {phase === "paused" && (
                    <span className="mt-2 block">
                      Rye is recording how-to videos for each part of what we built, and they will arrive by email.
                    </span>
                  )}
                  {phase === "between" && <span className="mt-2 block">{DATES_BY_EMAIL}</span>}
                </StatusCard>
              )}
            </AnimatedSection>
          </div>

          <ApplicationsNotice className="mb-12" />

          {/* How the weeks work, while they do */}
          {live && (
          <div className="grid md:grid-cols-3 gap-5 mb-12">
            {[
              {
                Icon: Clock,
                title: `${SESSION_DURATION_HOURS}-hour live sessions`,
                body: `Every ${scheduled.day} at ${scheduled.hour} Pacific: examples, tools, lessons, practical how-to's, and open questions.`,
              },
              {
                Icon: BookOpen,
                title: "Weekly deliverables",
                body: "Practical assignments between sessions, so every lesson lands straight in your own project.",
              },
              {
                Icon: Users,
                title: "Peer learning",
                body: "Thirteen projects working side by side, sharing what works and building alliances that last.",
              },
            ].map(({ Icon, title, body }, i) => (
              <AnimatedSection key={title} animation="slide-up" delay={i * 80}>
                <div className="h-full rounded-2xl bg-white/5 border border-white/10 p-6">
                  <Icon className="w-8 h-8 mb-4" style={{ color: WINTER.color }} aria-hidden="true" />
                  <h3 className="text-lg font-bold text-white mb-2">{title}</h3>
                  <p className="text-white/75 text-sm leading-relaxed">{body}</p>
                </div>
              </AnimatedSection>
            ))}
          </div>
          )}

          {/* The thirteen weeks */}
          <Collapsible open={curriculumOpen} onOpenChange={setCurriculumOpen}>
            <CollapsibleTrigger className="w-full rounded-2xl border bg-white/5 p-5 md:p-6 text-left transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              style={{ borderColor: `${WINTER.color}40` }}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div
                    className="w-12 h-12 rounded-full flex items-center justify-center shrink-0"
                    style={{ background: `${WINTER.color}22` }}
                  >
                    <Calendar className="w-6 h-6" style={{ color: WINTER.color }} aria-hidden="true" />
                  </div>
                  <div>
                    <span className="block text-xl md:text-2xl font-bold text-white" style={display}>
                      The 13 weeks of the Design Season
                    </span>
                    <span className="block text-white/70 text-sm">
                      {live && back
                        ? `${back} ${scheduled.label}.`
                        : live && weeks[0]?.start && weeks[TOTAL_WEEKS - 1]?.start
                        ? `${sessionSpan(weeks[0].start, weeks[TOTAL_WEEKS - 1].start!)}, ${scheduled.label}`
                        : phase !== "unknown" && ran?.length
                          ? `${ranCount(ran, TOTAL_WEEKS)}. See what each one covers.`
                          : "What each week covers"}
                    </span>
                  </div>
                </div>
                <ChevronDown
                  className={`w-6 h-6 shrink-0 transition-transform duration-300 ${curriculumOpen ? "rotate-180" : ""}`}
                  style={{ color: WINTER.color }}
                  aria-hidden="true"
                />
              </div>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <ol className="mt-4 space-y-2">
                {weeks.map((w) => {
                  const isNow = phase === "running" && progress.week === w.week;
                  const met = ran?.some((r) => r.week === w.week) ?? false;
                  return (
                    <li
                      key={w.week}
                      className="rounded-xl border bg-white/[0.04] p-4 md:p-5"
                      style={{ borderColor: isNow ? `${WINTER.color}99` : "rgba(255,255,255,0.1)" }}
                    >
                      <div className="flex items-start gap-4">
                        <span
                          className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center font-bold"
                          style={{ background: `${WINTER.color}22`, color: WINTER.color }}
                        >
                          {w.week}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            <h4 className="text-base md:text-lg font-semibold text-white">{w.title}</h4>
                            {w.start ? (
                              <span className="text-xs text-white/70">{pacificShort.format(w.start)}</span>
                            ) : rows && livePause.known ? (
                              <span className="text-xs text-white/70">No date yet</span>
                            ) : null}
                            {w.audience === "public" && (
                              <span
                                className="text-[0.65rem] font-bold uppercase tracking-wider rounded-full px-2 py-0.5"
                                style={{ background: WINTER.color, color: WINTER.ink }}
                              >
                                Open to everyone
                              </span>
                            )}
                            {isNow && <span className="text-xs font-semibold" style={{ color: WINTER.color }}>This week</span>}
                          </div>
                          <p className="mt-1 text-sm text-white/75 leading-relaxed safe-prose">{w.description}</p>
                          <SessionBoardLink week={w.week} status={met ? "completed" : isNow ? "live" : undefined} />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </CollapsibleContent>
          </Collapsible>
        </div>
      </section>

      {/* ── 3. Who each cohort is for, and how it is chosen ── */}
      <section className="py-20 px-4 bg-[#0d2818]">
        <div className="container mx-auto max-w-5xl">
          <AnimatedSection animation="fade-in" className="text-center mb-12">
            <h2 className="text-3xl md:text-5xl font-bold text-white mb-5" style={display}>
              Who each <span style={{ color: SEASON_LOOK.spring.color }}>cohort</span> is for
            </h2>
            <p className="text-lg text-white/80 max-w-3xl mx-auto safe-prose">
              Land projects of every size and stage, anywhere on Earth, plus the alliance partners who
              help them grow.
            </p>
          </AnimatedSection>

          <div className="grid md:grid-cols-2 gap-6 mb-8">
            {[
              {
                Icon: MapPin,
                title: "Land projects",
                intro: "The minimum to apply:",
                items: [
                  "Land stewardship commitment (owned, leased, or in acquisition)",
                  "Core team of 3 or more committed members",
                  "Clear regenerative vision and values alignment",
                  "Capacity to take part fully in all 13 weeks",
                  "Willingness to share learnings with the network",
                ],
              },
              {
                Icon: Building,
                title: "Alliance partners",
                intro: "Organizations that support land projects:",
                items: [
                  "Construction, housing, energy, and infrastructure providers",
                  "Organizational, economic, and ecological design wisdom",
                  "Legal, governance, or technology expertise",
                  "Grants, lending, or financial services",
                  "Any other support for regenerative land projects",
                ],
              },
            ].map(({ Icon, title, intro, items }) => (
              <AnimatedSection key={title} animation="slide-up">
                <div className="h-full rounded-2xl bg-white/5 border border-[#7dd87d]/20 p-6 md:p-8">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-full bg-[#7dd87d]/20 flex items-center justify-center">
                      <Icon className="w-5 h-5 text-[#7dd87d]" aria-hidden="true" />
                    </div>
                    <h3 className="text-xl font-bold text-white">{title}</h3>
                  </div>
                  <p className="text-white/75 mb-3 text-sm">{intro}</p>
                  <ul className="space-y-2">
                    {items.map((item) => (
                      <li key={item} className="flex items-start gap-2 text-white/80 text-sm">
                        <CheckCircle className="w-4 h-4 text-[#7dd87d] mt-0.5 shrink-0" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </AnimatedSection>
            ))}
          </div>

          <div className="mb-8 rounded-2xl border border-[#7dd87d]/40 bg-[#7dd87d]/10 p-6 flex items-start gap-4">
            <div className="w-10 h-10 rounded-full bg-[#7dd87d]/25 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#7dd87d]" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-[#7dd87d] mb-1">Free to apply and take part, for now</h3>
              <p className="text-white/80 text-sm leading-relaxed safe-prose">
                Applying and taking part is currently free for selected projects. As the program grows we
                intend to introduce application and participation fees to sustain the ecosystem. For now,
                if you are chosen, your commitment and full participation is your contribution.
              </p>
            </div>
          </div>

          <Collapsible open={selectionOpen} onOpenChange={setSelectionOpen}>
            <CollapsibleTrigger className="w-full rounded-2xl border border-white/15 bg-white/5 p-5 md:p-6 text-left transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-full bg-[#7dd87d]/20 flex items-center justify-center shrink-0">
                    <Compass className="w-6 h-6 text-[#7dd87d]" aria-hidden="true" />
                  </div>
                  <div>
                    <span className="block text-xl md:text-2xl font-bold text-white" style={display}>
                      How the thirteen are chosen
                    </span>
                    <span className="block text-white/70 text-sm">
                      A season council of past projects and allies picks each cohort, in public
                    </span>
                  </div>
                </div>
                <ChevronDown
                  className={`w-6 h-6 shrink-0 text-[#7dd87d] transition-transform duration-300 ${selectionOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </div>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="mt-4 rounded-2xl bg-white/5 border border-white/10 p-6 md:p-8">
                <p className="text-white/80 mb-6 safe-prose">
                  The thirteen projects for each season are selected by representatives of the previous
                  seasons' allies and land projects.
                </p>
                <div className="grid md:grid-cols-2 gap-6">
                  {[
                    ["Peer review", "Past participants evaluate applications from real-world experience."],
                    ["Quality", "High-potential projects, so each cohort becomes strong case studies for the movement."],
                    ["Range", "From just starting to mature, from 1 acre to 50,000, from any country."],
                    ["Readiness", "Projects show the commitment and capacity to take part fully."],
                  ].map(([title, body]) => (
                    <div key={title} className="flex items-start gap-3">
                      <CheckCircle className="w-5 h-5 text-[#7dd87d] shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <h4 className="font-semibold text-white mb-1">{title}</h4>
                        <p className="text-white/70 text-sm">{body}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-8 pt-6 border-t border-white/10 flex items-start gap-4">
                  <div className="w-10 h-10 rounded-full bg-amber-500/20 flex items-center justify-center shrink-0">
                    <Star className="w-5 h-5 text-amber-400" aria-hidden="true" />
                  </div>
                  <div>
                    <h4 className="font-bold text-amber-400 mb-2">Priority for projects that support more projects</h4>
                    <p className="text-white/80 text-sm leading-relaxed safe-prose">
                      We give priority to land projects working toward becoming a case study and incubator
                      themselves: tracking and mapping their process, developing a unique "play" (a
                      replicable protocol others can learn from), and planning to host teams who come to
                      learn and run those protocols on their own land. Our deepest priority is the projects
                      that want to support more projects.
                    </p>
                  </div>
                </div>
              </div>
            </CollapsibleContent>
          </Collapsible>
        </div>
      </section>

      {/* ── 4. A recap and passoff at every turn ── */}
      <section className="py-20 px-4 bg-gradient-to-b from-[#0d2818] to-[#10301f]">
        <div className="container mx-auto max-w-5xl">
          <AnimatedSection animation="fade-in" className="text-center mb-12">
            <h2 className="text-3xl md:text-5xl font-bold text-white mb-5" style={display}>
              A recap and passoff at every <span className="text-[#d4a574]">turn</span>
            </h2>
            <p className="text-lg text-white/80 max-w-3xl mx-auto safe-prose">
              At every solstice and equinox, online or on the land, the season we're leaving recaps
              what it grew and passes off to the season ahead. We reflect, co-create what comes next,
              and choose our roles, quests, and projects. The September turn is the big one: the
              Handoff Festival, where the outgoing cohort hands the wheel to the new one.
            </p>
          </AnimatedSection>

          <ol className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
            {REGEN_SEASON_ORDER.map((key, i) => {
              const s = REGEN_SEASONS[key];
              const look = SEASON_LOOK[key];
              return (
                <li key={key}>
                  <AnimatedSection animation="slide-up" delay={i * 80} className="h-full">
                    <div
                      className="h-full rounded-2xl border bg-white/[0.04] p-5"
                      style={{ borderColor: `${look.color}40` }}
                    >
                      <p className="text-xs font-bold uppercase tracking-[0.16em] mb-3" style={{ color: look.color }}>
                        {TURNING_POINTS[key].label}
                      </p>
                      <div className="flex items-center gap-2 mb-2">
                        <look.Icon className="w-5 h-5" style={{ color: look.color }} aria-hidden="true" />
                        <h3 className="text-lg font-bold text-white" style={display}>
                          {s.title} begins
                        </h3>
                      </div>
                      <p className="text-sm text-white/75 leading-relaxed">{s.gathering}</p>
                    </div>
                  </AnimatedSection>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* ── 4b. One wheel, many lands ── */}
      <section className="py-20 px-4 bg-gradient-to-b from-[#10301f] to-[#0e2a24]">
        <div className="container mx-auto max-w-5xl">
          <AnimatedSection animation="fade-in" className="text-center mb-12">
            <h2 className="text-3xl md:text-5xl font-bold text-white mb-5" style={display}>
              One wheel, <span style={{ color: WINTER.color }}>many lands</span>
            </h2>
            <p className="text-lg text-white/80 max-w-3xl mx-auto safe-prose">
              Our land projects live in every climate on Earth, so the wheel stays a loose pattern. The
              network keeps one rhythm, and every land keeps its own.
            </p>
          </AnimatedSection>

          <div className="grid md:grid-cols-2 gap-5 mb-5">
            {[
              {
                eyebrow: "Shared by everyone",
                title: "Design and Resource",
                body: "Mostly online, so the whole network moves together on one clock: one incubator, one crowdpool launch, wherever you are.",
                color: WINTER.color,
              },
              {
                eyebrow: "Timed to your land",
                title: "Build and Rest",
                body: "On the land, so each project times them to its own climate. A project in Chile might build from October to March. Near the equator, build in the dry season and rest through the heaviest rains.",
                color: SEASON_LOOK.summer.color,
              },
            ].map((card) => (
              <AnimatedSection key={card.title} animation="slide-up">
                <div
                  className="h-full rounded-2xl border bg-white/[0.05] p-6 md:p-8"
                  style={{ borderColor: `${card.color}55` }}
                >
                  <p className="text-xs font-bold uppercase tracking-[0.18em] mb-2" style={{ color: card.color }}>
                    {card.eyebrow}
                  </p>
                  <h3 className="text-2xl font-bold text-white mb-3" style={display}>
                    {card.title}
                  </h3>
                  <p className="text-white/80 leading-relaxed safe-prose">{card.body}</p>
                </div>
              </AnimatedSection>
            ))}
          </div>

          <div className="grid md:grid-cols-3 gap-5 mb-5">
            <AnimatedSection animation="slide-up" className="h-full">
              <div className="h-full rounded-2xl border border-white/10 bg-white/[0.04] p-6 flex flex-col">
                <Sun className="w-7 h-7 mb-3" style={{ color: SEASON_LOOK.summer.color }} aria-hidden="true" />
                <h3 className="text-lg font-bold text-white mb-2" style={display}>
                  A festival route that follows the sun
                </h3>
                <p className="text-white/75 text-sm leading-relaxed safe-prose">
                  Northern build festivals run roughly March to June and southern ones September to February, so
                  a traveler, or the ReGen Ship, can follow them around the world all year.
                </p>
                <Link
                  href="/ship"
                  className="mt-auto pt-4 inline-flex min-h-11 items-center gap-1.5 font-semibold underline-offset-4 hover:underline"
                  style={{ color: SEASON_LOOK.summer.color }}
                >
                  Meet the ReGen Ship
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </AnimatedSection>
            <AnimatedSection animation="slide-up" delay={80} className="h-full">
              <div className="h-full rounded-2xl border border-white/10 bg-white/[0.04] p-6">
                <Sprout className="w-7 h-7 mb-3" style={{ color: SEASON_LOOK.spring.color }} aria-hidden="true" />
                <h3 className="text-lg font-bold text-white mb-2" style={display}>
                  Seeds and harvest at the Handoff
                </h3>
                <p className="text-white/75 text-sm leading-relaxed safe-prose">
                  At the September equinox the north is harvesting while the south is planting. So at the
                  Handoff Festival, the north brings the harvest and the south brings the seeds.
                </p>
              </div>
            </AnimatedSection>
            <AnimatedSection animation="slide-up" delay={160} className="h-full">
              <div className="h-full rounded-2xl border border-white/10 bg-white/[0.04] p-6">
                <Moon className="w-7 h-7 mb-3 text-[#f0ebe3]" aria-hidden="true" />
                <h3 className="text-lg font-bold text-white mb-2" style={display}>
                  The moon keeps one clock for everyone
                </h3>
                <p className="text-white/75 text-sm leading-relaxed safe-prose">
                  The moon is the same everywhere on Earth. Gratitude rounds follow the lunar cycle
                  {openAccessOn ? ", and the Open Access Sessions meet with the new moon" : ""}. The seasons set the arc of
                  the year; the moon sets its heartbeat.
                </p>
              </div>
            </AnimatedSection>
          </div>

          {live && (
            <AnimatedSection animation="slide-up">
              <SessionTimesNote now={now} weeks={weeks} scheduled={scheduled} voting={voting} setByHand={schedule?.setByHand ?? false} openAccess={openAccessOn} />
            </AnimatedSection>
          )}
        </div>
      </section>

      {/* ── 5. The journey so far ── */}
      <section className="py-20 px-4 bg-gradient-to-b from-[#10301f] to-[#0d2818]">
        <div className="container mx-auto max-w-4xl">
          <AnimatedSection animation="fade-in" className="text-center mb-14">
            <p className="inline-flex items-center gap-2 bg-[#d4a574]/10 px-4 py-2 rounded-full mb-4 border border-[#d4a574]/30 text-[#d4a574] font-medium text-sm">
              <Star className="w-4 h-4" aria-hidden="true" />
              The story so far
            </p>
            <h2 className="text-3xl md:text-5xl font-bold text-white" style={display}>
              Season by <span className="text-[#7dd87d]">season</span>
            </h2>
            <p className="text-white/75 mt-4 max-w-2xl mx-auto safe-prose">
              From the first cohort in 2022, through a long stretch of building, to Season 2 and its
              first full turn of the wheel. The dates ahead are loose: we'll shape them to what this
              year needs.
            </p>
          </AnimatedSection>

          <ol className="relative">
            <div
              aria-hidden="true"
              className="absolute left-8 md:left-1/2 top-0 bottom-0 w-px -translate-x-px bg-gradient-to-b from-[#d4a574]/40 via-[#8fd8e8]/40 to-[#8fd8e8]/10 hidden sm:block"
            />
            {JOURNEY.map((stop, idx) => {
              const st = stop.id === "s2-winter" ? designStatus(phase, stopStatus(stop, now)) : stopStatus(stop, now);
              const right = idx % 2 === 1;
              return (
                <li key={stop.id} className="mb-10 sm:mb-12">
                  <AnimatedSection animation="slide-up" delay={Math.min(idx, 3) * 80}>
                    <div className={`relative flex items-start gap-5 sm:gap-6 ${right ? "sm:flex-row-reverse sm:text-right" : ""}`}>
                      <div className="relative z-10 shrink-0">
                        <div
                          className="w-16 h-16 rounded-full flex items-center justify-center border-2 shadow-lg bg-[#0d2818]"
                          style={{
                            borderColor: stop.color,
                            boxShadow: st === "active" ? `0 0 0 6px ${stop.color}26, 0 0 24px ${stop.color}66` : undefined,
                          }}
                        >
                          {st === "complete" ? (
                            <CheckCircle className="w-7 h-7" style={{ color: stop.color }} aria-hidden="true" />
                          ) : st === "active" ? (
                            <span className="relative flex h-4 w-4">
                              <span
                                className="absolute inline-flex h-full w-full rounded-full opacity-60 motion-safe:animate-ping"
                                style={{ background: stop.color }}
                              />
                              <span className="relative inline-flex h-4 w-4 rounded-full" style={{ background: stop.color }} />
                            </span>
                          ) : st === "paused" ? (
                            <PauseCircle className="w-7 h-7" style={{ color: stop.color }} aria-hidden="true" />
                          ) : (
                            <Sparkles className="w-6 h-6" style={{ color: stop.color, opacity: 0.6 }} aria-hidden="true" />
                          )}
                        </div>
                      </div>
                      <div className={`flex-1 min-w-0 glass-panel rounded-2xl p-5 ${right ? "sm:mr-6" : "sm:ml-6"}`}>
                        <div className={`flex items-center gap-2 mb-2 flex-wrap ${right ? "sm:justify-end" : ""}`}>
                          <h3 className="text-white font-bold text-lg" style={display}>
                            {stop.title}
                          </h3>
                          {STOP_CHIP[st] && (
                            <span
                              className="text-xs px-2.5 py-1 rounded-full font-semibold"
                              style={{ backgroundColor: `${stop.color}22`, color: stop.color, border: `1px solid ${stop.color}55` }}
                            >
                              {STOP_CHIP[st]}
                            </span>
                          )}
                        </div>
                        <p className="text-white/65 text-sm mb-1">{stop.when}</p>
                        <p className="text-white font-semibold mb-3">{stop.label}</p>
                        <ul className="space-y-1.5">
                          {stopItems(stop, progress, now).map((item) => (
                            <li key={item} className={`flex items-start gap-2 text-white/75 text-sm ${right ? "sm:flex-row-reverse" : ""}`}>
                              <span style={{ color: stop.color }} className="mt-0.5 shrink-0" aria-hidden="true">
                                •
                              </span>
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </AnimatedSection>
                </li>
              );
            })}
          </ol>

          <p className="text-center text-sm text-white/65 max-w-2xl mx-auto safe-prose">
            {COOP.statementShort}{" "}
            <Link href="/fund" className="underline underline-offset-4 hover:text-white">
              How the cooperative treasury works
            </Link>
          </p>
          <p className="mt-3 text-center text-xs text-white/60 max-w-2xl mx-auto safe-prose">
            {COOP.notAnOffer}
          </p>
        </div>
      </section>

      {/* ── 6. The way in ── */}
      <section className="py-20 px-4 bg-[#0d2818]">
        <div className="container mx-auto max-w-3xl text-center">
          <h2 className="text-3xl md:text-5xl font-bold text-white mb-6" style={display}>
            Find your <span className="text-[#7dd87d]">season</span>
          </h2>
          <p className="text-lg text-white/80 mb-8 safe-prose">
            Land projects start in the Design Season. Contributors and allies come in through the
            Resource Season. Everyone is welcome on the land in the Build Season and at the harvest
            in the Rest Season.
          </p>
          <div className="flex flex-wrap justify-center gap-4">
            {phase === "before" ? (
              <Button asChild size="lg" className="rounded-xl font-bold min-h-11" style={{ background: WINTER.color, color: WINTER.ink }}>
                <a href={JOIN_PATH}>
                  Join Selection Day
                  <ArrowRight className="ml-2 w-5 h-5" aria-hidden="true" />
                </a>
              </Button>
            ) : (
              <Button asChild size="lg" className="rounded-xl font-bold min-h-11" style={{ background: WINTER.color, color: WINTER.ink }}>
                <Link href={live ? "/season2" : "/schedule"}>
                  {live ? "Follow Season 2" : watch.label}
                  <ArrowRight className="ml-2 w-5 h-5" aria-hidden="true" />
                </Link>
              </Button>
            )}
            <Button asChild size="lg" className="bg-[#7dd87d] hover:bg-[#9de89d] text-[#1a472a] rounded-xl font-bold min-h-11">
              <Link href="/apply">{APPLY_BUTTON_LABEL}</Link>
            </Button>
            {openAccessOn && (
              <Button asChild size="lg" variant="outline" className="rounded-xl border-white/30 bg-transparent text-white hover:bg-white/10 min-h-11">
                <Link href="/schedule">
                  <Calendar className="mr-2 w-5 h-5" aria-hidden="true" />
                  Open Access Sessions
                </Link>
              </Button>
            )}
          </div>
        </div>
      </section>

      <RelatedContent pages={relatedPages} blog={relatedContentMap.seasons.blog} />
    </div>
  );
}
