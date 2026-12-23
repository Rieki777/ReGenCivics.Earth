/**
 * Two still pictures of a Council: the twelve places around Gaia, and Councils
 * nesting in twelves all the way to the planet. Neither moves on its own
 * (STEERING.md section 13).
 */
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { councilDotsPath, UP_COUNCIL_LEVELS, UP_COUNCIL_SIZE } from "@shared/upCouncil";

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
}

/** Twelve places around Gaia. The list beside it says the same in words. */
export function CouncilCircle({ names }: { names: readonly string[] }) {
  return (
    <svg className="up-circle" viewBox="0 0 400 400" aria-hidden="true">
      <defs>
        <radialGradient id="up-circle-gaia" cx="40%" cy="34%" r="72%">
          <stop offset="0" stopColor="#66c4ab" />
          <stop offset="0.5" stopColor="#1f6f8f" />
          <stop offset="1" stopColor="#1d0e52" />
        </radialGradient>
      </defs>
      <circle cx={200} cy={200} r={150} className="up-circle-line" />
      <circle cx={200} cy={200} r={52} fill="url(#up-circle-gaia)" />
      <text x={200} y={207} className="up-circle-gaia">Gaia</text>
      {Array.from({ length: UP_COUNCIL_SIZE }, (_, i) => {
        const a = (i / UP_COUNCIL_SIZE) * Math.PI * 2 - Math.PI / 2;
        const x = 200 + Math.cos(a) * 150;
        const y = 200 + Math.sin(a) * 150;
        const name = names[i];
        return (
          <g key={i} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
            <circle r={27} className={name ? "up-circle-here" : "up-circle-open"} />
            {name && <text y={6} className="up-circle-name">{initials(name)}</text>}
          </g>
        );
      })}
    </svg>
  );
}

/** Four sizes of the same shape. Each picture is one path, however many people it holds. */
export function CouncilNest() {
  const [level, setLevel] = useState(0);
  const picks = useRef<(HTMLButtonElement | null)[]>([]);
  const chosen = UP_COUNCIL_LEVELS[level];
  // The largest picture repeats the one before it twelve times, so the page
  // never builds a path of twenty thousand points.
  const drawn = Math.min(level, 2);
  const dots = useMemo(() => councilDotsPath(drawn, 200, 200, level === 3 ? 26 : 150), [drawn, level]);

  const go = (n: number) => {
    const next = (n + UP_COUNCIL_LEVELS.length) % UP_COUNCIL_LEVELS.length;
    setLevel(next);
    picks.current[next]?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") go(level + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") go(level - 1);
    else return;
    e.preventDefault();
  };

  return (
    <div className="up-nest">
      <svg className="up-nest-art" viewBox="0 0 400 400" aria-hidden="true">
        <defs>
          <path id="up-nest-dots" d={dots} />
        </defs>
        <circle cx={200} cy={200} r={196} className="up-nest-sky" />
        {level === 3 ? (
          Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
            return <use key={i} href="#up-nest-dots" x={(Math.cos(a) * 150).toFixed(1)} y={(Math.sin(a) * 150).toFixed(1)} className="up-nest-dots up-nest-dots-3" />;
          })
        ) : (
          <use href="#up-nest-dots" className={`up-nest-dots up-nest-dots-${level}`} />
        )}
        <circle cx={200} cy={200} r={[22, 16, 12, 10][level]} className="up-nest-gaia" />
      </svg>
      <div className="up-nest-text">
        <div className="up-choices" role="radiogroup" aria-label="How many people" onKeyDown={onKey}>
          {UP_COUNCIL_LEVELS.map((l, i) => (
            <button
              key={l.key}
              ref={(el) => {
                picks.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={i === level}
              tabIndex={i === level ? 0 : -1}
              className="up-choice"
              onClick={() => setLevel(i)}
            >
              {l.people.toLocaleString("en-GB")}
            </button>
          ))}
        </div>
        <div aria-live="polite">
          <p className="up-nest-count">
            {chosen.people.toLocaleString("en-GB")} people, {chosen.councils === 1 ? "one Council" : `${chosen.councils.toLocaleString("en-GB")} Councils`}
          </p>
          <h3 className="up-h3">{chosen.name}</h3>
          <p className="up-p">{chosen.line}</p>
        </div>
        <p className="up-small up-muted">
          Each level adds representation. None of them takes a decision away from the Council it came from.
        </p>
      </div>
    </div>
  );
}
