/**
 * The Orbit pieces of the United Planet home page (ADR-81, design direction
 * "A · Mission control" with the Quest ring from "B"): the horizon timeline,
 * mission cards with five character seats, the Quest ring, the passport card
 * and the next-game ticket.
 *
 * Seats come from shared/upSeats.ts: characters and elements, never who.
 * Nothing here animates without end except the "you are here" pulse, which is
 * transform and opacity on an HTML element and stops for reduced motion
 * (STEERING.md section 13).
 */
import { useRef, useState, type KeyboardEvent } from "react";
import { Link } from "wouter";
import { ARCHETYPES } from "@shared/archetypes";
import {
  UP_GAMES_2027,
  UP_QUESTS,
  getUpLeague,
  getUpQuest,
  type UpGame,
  type UpLeagueKey,
  type UpUpgradeStatus,
} from "@shared/upGame";
import { UP_SEAT_KEYS, upOpenSeats, upSeatName, upSeatNeedLine, type UpSeat } from "@shared/upSeats";
import { ElementMark, SignalButton, formatDateRange, upImg } from "./upUi";

// ── Characters ───────────────────────────────────────────────────────────

/** One plain mark per character, drawn on a 24-unit grid. */
const CHARACTER_PATH: Record<string, string> = {
  building: "M5 5h14v14H5z",
  researching: "M12 3l9 9-9 9-9-9z",
  facilitating: "M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0",
  catalyzing: "M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z",
  storytelling: "M4 15c2.5-6 13.5-6 16 0M8 19h8",
};

export function CharacterMark({ archetype }: { archetype: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round">
      <path d={CHARACTER_PATH[archetype] ?? CHARACTER_PATH.facilitating} />
    </svg>
  );
}

/** The five characters with their marks, as a key for the seats. */
export function SeatLegend() {
  return (
    <ul className="up-legend" aria-label="The five seats">
      {UP_SEAT_KEYS.map((key) => (
        <li key={key}>
          <CharacterMark archetype={key} />
          {upSeatName(key)}
        </li>
      ))}
    </ul>
  );
}

// ── Seats and missions ───────────────────────────────────────────────────

export function SeatRow({ seats }: { seats: readonly UpSeat[] }) {
  const byKey = new Map(seats.map((s) => [s.key, s]));
  return (
    <ul className="up-seats" aria-label={`${seats.length} of 5 seats taken`}>
      {UP_SEAT_KEYS.map((key) => {
        const seat = byKey.get(key);
        const name = upSeatName(key);
        const said = seat ? `${name}, taken${seat.count > 1 ? ` by ${seat.count} people` : ""}` : `${name}, open`;
        return (
          <li key={key} title={said} className={seat ? `up-seat up-seat-taken up-seat-${seat.league ?? "none"}` : "up-seat"}>
            <CharacterMark archetype={key} />
            <span className="sr-only">{said}</span>
          </li>
        );
      })}
    </ul>
  );
}

export type MissionData = {
  slug: string;
  title: string;
  story: string;
  questSlugs: string[];
  status: UpUpgradeStatus;
  teams: number;
  seats: UpSeat[];
};

export function MissionCard({ mission, mine }: { mission: MissionData; mine?: { teamId: number | null } }) {
  const quest = getUpQuest(mission.questSlugs[0]);
  const league: UpLeagueKey = quest?.league ?? "water";
  const open = upOpenSeats(mission.seats).length;
  return (
    <article className={`up-mission up-mission-${league}`}>
      <div className="up-mission-top">
        <span className="up-mission-quest">{quest?.name ?? "A Quest"}</span>
        <span className="up-mission-left">{open === 0 ? "Every seat filled" : open === 1 ? "1 seat open" : `${open} seats open`}</span>
      </div>
      <h3 className="up-mission-title">
        <Link href={`/upgrades/${mission.slug}`}>{mission.title}</Link>
      </h3>
      <p className="up-mission-story">{mission.story}</p>
      <SeatRow seats={mission.seats} />
      <p className="up-mission-need">
        {upSeatNeedLine(mission.seats)}
        {mission.teams > 0 ? ` ${mission.teams} ${mission.teams === 1 ? "team has" : "teams have"} formed here already.` : ""}
      </p>
      <div className="up-mission-foot">
        <SignalButton slug={mission.slug} title={mission.title} signalled={Boolean(mine)} teamed={Boolean(mine?.teamId)} idleLabel="Take a seat" />
        {mission.status === "sample" && <span className="up-badge up-badge-sample">Sample</span>}
      </div>
    </article>
  );
}

// ── The Quest ring ───────────────────────────────────────────────────────

const C = 300;
const SEG = 360 / 16;

function point(r: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}
const f = (n: number) => n.toFixed(2);

function segmentPath(i: number, on: boolean): string {
  const a0 = -90 + i * SEG + 1.2;
  const a1 = -90 + (i + 1) * SEG - 1.2;
  const outer = on ? 262 : 250;
  const inner = on ? 204 : 212;
  const [x0, y0] = point(outer, a0);
  const [x1, y1] = point(outer, a1);
  const [x2, y2] = point(inner, a1);
  const [x3, y3] = point(inner, a0);
  return `M${f(x0)} ${f(y0)} A${outer} ${outer} 0 0 1 ${f(x1)} ${f(y1)} L${f(x2)} ${f(y2)} A${inner} ${inner} 0 0 0 ${f(x3)} ${f(y3)} Z`;
}

function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** The game still to come, soonest first, with the days until it starts. */
export function nextUpGame(now: Date = new Date()): { game: UpGame; days: number; playing: boolean } | null {
  const today = todayIso(now);
  const game = UP_GAMES_2027.find((g) => g.end >= today);
  if (!game) return null;
  const days = Math.max(0, Math.ceil((Date.parse(`${game.start}T00:00:00Z`) - now.getTime()) / 86_400_000));
  return { game, days, playing: game.start <= today };
}

/** Start on the Quest whose game comes next, so the ring opens on something live. */
function firstQuestIndex(): number {
  const today = todayIso();
  const game = UP_GAMES_2027.find((g) => g.end >= today && g.questSlug);
  const i = UP_QUESTS.findIndex((q) => q.slug === game?.questSlug);
  return i >= 0 ? i : Math.max(0, UP_QUESTS.findIndex((q) => q.launches2027));
}

export function QuestRing({ missionCount }: { missionCount: (questSlug: string) => number }) {
  const [sel, setSel] = useState(firstQuestIndex);
  const picks = useRef<(HTMLButtonElement | null)[]>([]);
  const total = UP_QUESTS.length;
  const go = (i: number, focus: boolean) => {
    const n = (i + total) % total;
    setSel(n);
    if (focus) picks.current[n]?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (e.key in step) go(sel + step[e.key], true);
    else if (e.key === "Home") go(0, true);
    else if (e.key === "End") go(total - 1, true);
    else return;
    e.preventDefault();
  };

  const quest = UP_QUESTS[sel];
  const league = getUpLeague(quest.league);
  const game = UP_GAMES_2027.find((g) => g.questSlug === quest.slug);
  const count = missionCount(quest.slug);
  const [moonX, moonY] = point(284, -90 + (sel + 0.5) * SEG);

  return (
    <div className="up-ring-block">
      <div className="up-ring">
        <svg className="up-ring-svg" viewBox="0 0 600 600" aria-hidden="true">
          <defs>
            <radialGradient id="up-ring-planet" cx="38%" cy="30%" r="75%">
              <stop offset="0" stopColor="#3a2390" />
              <stop offset="0.55" stopColor="#1d0e52" />
              <stop offset="1" stopColor="#0e0530" />
            </radialGradient>
            <radialGradient id="up-ring-halo" cx="50%" cy="50%" r="50%">
              <stop offset="0.55" stopColor="#45bde5" stopOpacity="0.34" />
              <stop offset="0.78" stopColor="#66c4ab" stopOpacity="0.1" />
              <stop offset="1" stopColor="#66c4ab" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx={C} cy={C} r={300} fill="url(#up-ring-halo)" />
          <circle cx={C} cy={C} r={166} fill="url(#up-ring-planet)" />
          <circle cx={C} cy={C} r={166} fill="none" stroke="rgba(175,255,255,0.7)" strokeWidth={2} />
          <path d="M150 252 Q300 214 450 252" fill="none" stroke="rgba(180,230,255,0.12)" strokeWidth={10} />
          <path d="M140 320 Q300 360 460 320" fill="none" stroke="rgba(215,255,205,0.08)" strokeWidth={14} />
          <circle cx={C} cy={C} r={270} fill="none" stroke="rgba(214,208,242,0.22)" strokeWidth={1} strokeDasharray="2 8" />
          {UP_QUESTS.map((q, i) => (
            <path
              key={q.slug}
              className={`up-ring-seg up-ring-${q.league}${q.launches2027 ? "" : " up-ring-later"}${i === sel ? " up-ring-on" : ""}`}
              d={segmentPath(i, i === sel)}
              onClick={() => go(i, false)}
            />
          ))}
          <circle cx={f(moonX)} cy={f(moonY)} r={9} fill="#ffffff" />
          <circle cx={f(moonX)} cy={f(moonY)} r={16} fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth={2} />
        </svg>
        <div className={`up-ring-centre up-element-${quest.league}`} aria-hidden="true">
          <ElementMark league={quest.league} />
          <span className="up-ring-centre-league">{league?.name}</span>
          <span className="up-ring-centre-name">{quest.name}</span>
        </div>
        <div className="up-ring-picks" role="radiogroup" aria-label="The sixteen Quests" onKeyDown={onKey}>
          {UP_QUESTS.map((q, i) => {
            const [x, y] = point(231, -90 + (i + 0.5) * SEG);
            return (
              <button
                key={q.slug}
                ref={(el) => {
                  picks.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={i === sel}
                tabIndex={i === sel ? 0 : -1}
                aria-label={`${q.name}, ${getUpLeague(q.league)?.name ?? ""}${q.launches2027 ? ", live in 2027" : ""}`}
                className="up-ring-pick no-touch-extend"
                style={{ left: `${(x / 6).toFixed(3)}%`, top: `${(y / 6).toFixed(3)}%` }}
                onClick={() => go(i, false)}
              >
                {i === sel && <span className="up-ring-pick-dot" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="up-ring-panel">
        <div className="up-ring-panel-text" aria-live="polite">
          <div className="up-row">
            {quest.launches2027 ? (
              <span className={`up-badge up-ring-live up-ring-live-${quest.league}`}>Live 2027</span>
            ) : (
              <span className="up-badge up-badge-later">Later</span>
            )}
            <span className="up-small up-muted">
              {game ? `${game.place}, ${formatDateRange(game.start, game.end)}` : "Its game is still to be set."}
            </span>
          </div>
          <p className="up-ring-line">{quest.line}</p>
          <Link href={`/quests/${quest.slug}`} className="up-more-link">
            {count === 0 ? `Open ${quest.name}` : `Open ${quest.name}: ${count} ${count === 1 ? "mission" : "missions"}`}
          </Link>
        </div>
        <div className="up-ring-steps">
          <button type="button" className="up-ring-step" aria-label="Previous Quest" onClick={() => go(sel - 1, false)}>
            <span aria-hidden="true">‹</span>
          </button>
          <button type="button" className="up-ring-step" aria-label="Next Quest" onClick={() => go(sel + 1, false)}>
            <span aria-hidden="true">›</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// ── The passport card ────────────────────────────────────────────────────

const SKY: [number, number][] = [
  [14, 64],
  [52, 36],
  [92, 58],
  [134, 24],
  [170, 50],
  [206, 18],
  [240, 44],
  [268, 26],
  [290, 60],
];

/** Stars as a constellation: one point for every two Stars, up to nine. */
function Sky({ stars }: { stars: number }) {
  const lit = stars > 0 ? Math.min(SKY.length, Math.max(2, Math.ceil(stars / 2))) : 0;
  const shown = lit > 0 ? SKY.slice(0, lit) : SKY.slice(0, 6);
  const line = "M" + shown.map(([x, y]) => `${x} ${y}`).join(" L");
  return (
    <svg className="up-passport-sky" viewBox="0 0 300 90" role="img" aria-label={stars > 0 ? `${stars} Stars, drawn as a constellation` : "No Stars yet: they appear here as you play"}>
      <path d={line} fill="none" stroke={lit ? "rgba(245,230,0,0.5)" : "rgba(214,208,242,0.3)"} strokeWidth={1.5} strokeDasharray={lit ? undefined : "3 5"} />
      {shown.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={lit ? 3.5 + ((i * 7) % 3) : 3} fill={lit ? "#f5e600" : "none"} stroke={lit ? "none" : "rgba(214,208,242,0.5)"} />
      ))}
    </svg>
  );
}

export function PassportCard({
  name,
  league,
  archetypeKey,
  stars,
  signals,
}: {
  /** First name when signed in, or null for the empty card a visitor sees. */
  name: string | null;
  league: UpLeagueKey | null;
  archetypeKey: string | null;
  stars: number;
  signals: number;
}) {
  const leagueInfo = getUpLeague(league);
  const character = ARCHETYPES.find((a) => a.key === archetypeKey);
  return (
    <div className="up-passport-card">
      <div className="up-passport-inner">
        <img className="up-passport-watermark" src={upImg("up-icon-reverse.png", 256)} alt="" width={200} height={184} />
        <p className="up-passport-head">United Planet · Passport</p>
        <span className={`up-passport-mark${league ? ` up-element-${league}` : " up-passport-empty"}`}>
          {league ? <ElementMark league={league} /> : <span aria-hidden="true">?</span>}
        </span>
        <div>
          <p className={`up-passport-name${name ? "" : " up-passport-empty"}`}>{name ?? "Your name"}</p>
          <p className={league ? `up-passport-league up-element-${league}` : "up-passport-league up-passport-empty"}>
            {leagueInfo?.name ?? "Your element"}
          </p>
        </div>
        <div className="up-passport-char">
          {character ? <CharacterMark archetype={character.key} /> : <span className="up-passport-char-empty" aria-hidden="true" />}
          <div>
            <p className="up-passport-char-label">Character</p>
            <p className="up-passport-char-name">{character?.name ?? "Yours to choose"}</p>
          </div>
        </div>
        <Sky stars={stars} />
        <div className="up-passport-foot">
          <span>{signals === 1 ? "1 mission" : `${signals} missions`}</span>
          <span className="up-passport-stars">{stars === 1 ? "1 Star" : `${stars} Stars`}</span>
        </div>
      </div>
    </div>
  );
}
