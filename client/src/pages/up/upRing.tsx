/**
 * The Quest ring as a picture: its shapes, and a still of it with one Quest
 * lit. The server draws the still at the top of each Quest's page
 * (server/_core/up-first-paint.tsx), so this may import only what runs without
 * a browser. The ring people choose from is QuestRing in upOrbit.tsx.
 */
import { getUpLeague, UP_QUESTS, type UpQuest } from "@shared/upGame";
import { ElementMark } from "./upMarks";

export const RING_CENTRE = 300;
export const RING_STEP = 360 / 16;

export function ringPoint(r: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [RING_CENTRE + r * Math.cos(a), RING_CENTRE + r * Math.sin(a)];
}
export const ringNumber = (n: number) => n.toFixed(2);

export function ringSegment(i: number, on: boolean): string {
  const f = ringNumber;
  const a0 = -90 + i * RING_STEP + 1.2;
  const a1 = -90 + (i + 1) * RING_STEP - 1.2;
  const outer = on ? 262 : 250;
  const inner = on ? 204 : 212;
  const [x0, y0] = ringPoint(outer, a0);
  const [x1, y1] = ringPoint(outer, a1);
  const [x2, y2] = ringPoint(inner, a1);
  const [x3, y3] = ringPoint(inner, a0);
  return `M${f(x0)} ${f(y0)} A${outer} ${outer} 0 0 1 ${f(x1)} ${f(y1)} L${f(x2)} ${f(y2)} A${inner} ${inner} 0 0 0 ${f(x3)} ${f(y3)} Z`;
}

export function ringSegmentClass(quest: UpQuest, on: boolean): string {
  return `up-ring-seg up-ring-${quest.league}${quest.stage === "launching" ? "" : ` up-ring-${quest.stage}`}${on ? " up-ring-on" : ""}`;
}

/** The planet, its halo and the orbit line behind the segments. */
export function RingSky() {
  const c = RING_CENTRE;
  return (
    <>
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
      <circle cx={c} cy={c} r={300} fill="url(#up-ring-halo)" />
      <circle cx={c} cy={c} r={166} fill="url(#up-ring-planet)" />
      <circle cx={c} cy={c} r={166} fill="none" stroke="rgba(175,255,255,0.7)" strokeWidth={2} />
      <path d="M150 252 Q300 214 450 252" fill="none" stroke="rgba(180,230,255,0.12)" strokeWidth={10} />
      <path d="M140 320 Q300 360 460 320" fill="none" stroke="rgba(215,255,205,0.08)" strokeWidth={14} />
      <circle cx={c} cy={c} r={270} fill="none" stroke="rgba(214,208,242,0.22)" strokeWidth={1} strokeDasharray="2 8" />
    </>
  );
}

/** The small white moon that sits by the chosen Quest. */
export function RingMoon({ index }: { index: number }) {
  const [x, y] = ringPoint(284, -90 + (index + 0.5) * RING_STEP).map(ringNumber);
  return (
    <>
      <circle cx={x} cy={y} r={9} fill="#ffffff" />
      <circle cx={x} cy={y} r={16} fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth={2} />
    </>
  );
}

/** The ring with one Quest lit, and its League in the middle. Decoration: the page says the same in words. */
export function QuestRingStill({ quest }: { quest: UpQuest }) {
  const index = UP_QUESTS.findIndex((q) => q.slug === quest.slug);
  return (
    <div className="up-ring up-ring-still" aria-hidden="true">
      <svg className="up-ring-svg" viewBox="0 0 600 600">
        <RingSky />
        {UP_QUESTS.map((q, i) => (
          <path key={q.slug} className={ringSegmentClass(q, i === index)} d={ringSegment(i, i === index)} />
        ))}
        <RingMoon index={index} />
      </svg>
      <div className={`up-ring-centre up-element-${quest.league}`}>
        <ElementMark league={quest.league} />
        <span className="up-ring-centre-league">{getUpLeague(quest.league)?.name}</span>
      </div>
    </div>
  );
}
