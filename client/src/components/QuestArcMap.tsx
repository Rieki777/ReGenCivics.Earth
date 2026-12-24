/**
 * QuestArcMap. SVG constellation map of the quest arc (Quests 0-13).
 * Nodes are arranged in a loose spiral on a dark starfield background.
 * Element colors distinguish quest types. Completed quests glow.
 *
 * On a phone it is drawn taller, with circles a thumb can press and
 * the quests' names under them. Scaled down whole, its circles were 16 pixels
 * across and its numbers four (found by the member walk, 2026-12-23). Nothing
 * in it moves on its own: shapes inside an SVG animate on the main thread and
 * every keystroke waits behind them (STEERING.md section 13).
 */

import { useState } from "react";
import { questDetailsData } from "@/components/QuestDetailModal";
import { useMediaQuery } from "@/hooks/useMediaQuery";

interface QuestArcMapProps {
  completedQuestIds?: string[];
  onSelectQuest: (questId: string) => void;
}

const ELEMENT_COLORS: Record<string, string> = {
  earth: "#7dd87d",
  water: "#7cc4f0",
  fire:  "#fb923c",
  air:   "#f0e29a",
};

// Element per quest index (0-13)
const QUEST_ELEMENTS: Record<number, string> = {
  0:  "fire",
  1:  "earth",
  2:  "water",
  3:  "earth",
  4:  "air",
  5:  "water",
  6:  "fire",
  7:  "earth",
  8:  "water",
  9:  "earth",
  10: "air",
  11: "air",
  12: "air",
  13: "fire",
};

/**
 * What a quest is called, from the quest itself. The map kept a list of its own
 * from before Food Foresting moved, so six circles opened another quest than
 * the one they named: "Quest 5: Dreaming" opened Rites of Love (2026-12-23).
 */
const questName = (quest: number) => (questDetailsData[`quest-${quest}`]?.title ?? "").replace(/^Quest \d+: /, "");

/** A name in lines short enough to stand between two circles on a phone. */
function inLines(name: string, most = 11): string[] {
  const lines: string[] = [];
  for (const word of name.split(" ")) {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= most) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

// Node positions as percentages of viewBox 800x500
const QUEST_POSITIONS: Record<number, [number, number]> = {
  0:  [400, 55],
  1:  [200, 125],
  2:  [600, 125],
  3:  [100, 255],
  4:  [700, 255],
  5:  [180, 385],
  6:  [620, 385],
  7:  [305, 205],
  8:  [500, 205],
  9:  [350, 325],
  10: [450, 325],
  11: [250, 445],
  12: [550, 445],
  13: [400, 465],
};

// Connection edges between quest nodes
const CONNECTIONS: Array<[number, number]> = [
  [0, 1],
  [0, 2],
  [1, 3],
  [2, 4],
  [1, 7],
  [2, 8],
  [3, 5],
  [4, 6],
  [7, 9],
  [8, 9],
  [5, 11],
  [6, 12],
  [9, 10],
  [10, 13],
  [11, 13],
  [12, 13],
];

// Static starfield seed positions (pseudo-random, deterministic)
const STARS = [
  [42, 18], [97, 43], [153, 7], [218, 31], [274, 62], [339, 14],
  [391, 38], [447, 9], [503, 47], [561, 22], [617, 55], [673, 11],
  [729, 39], [784, 18], [21, 68], [78, 92], [134, 77], [189, 110],
  [245, 85], [301, 118], [357, 73], [413, 99], [469, 80], [525, 113],
  [581, 88], [637, 122], [693, 77], [749, 105], [63, 145], [119, 168],
  [175, 153], [231, 182], [287, 160], [343, 190], [399, 148], [455, 175],
  [511, 162], [567, 195], [623, 152], [679, 178], [735, 165], [791, 188],
  [30, 220], [86, 248], [142, 233], [198, 262], [254, 240], [310, 270],
  [366, 228], [422, 255], [478, 242], [534, 272], [590, 232], [646, 258],
  [702, 245], [758, 278], [15, 295], [71, 318], [127, 305], [183, 335],
  [239, 312], [295, 342], [351, 300], [407, 328], [463, 315], [519, 345],
  [575, 302], [631, 330], [687, 318], [743, 348], [799, 310], [50, 370],
  [106, 398], [162, 382], [218, 412], [274, 390], [330, 420], [386, 375],
  [442, 405], [498, 392], [554, 422], [610, 380], [666, 408], [722, 395],
  [778, 418], [20, 452], [76, 475], [132, 462], [188, 490], [244, 468],
  [300, 492], [356, 458], [412, 482], [468, 470], [524, 492], [580, 455],
  [636, 480], [692, 465], [748, 488], [795, 460],
];

const HEIGHT = 510;
/**
 * A phone gets a map of its own shape: the same quests and the same lines,
 * with room under each circle for its name. The letters are 36 of the 800
 * across, which is 13 pixels on the narrowest phone; they were 9 (2026-12-23).
 */
const PHONE_HEIGHT = 1200;
const PHONE_LETTERS = 36;
const PHONE_LINE = 40;
const PHONE_POSITIONS: Record<number, [number, number]> = {
  0:  [400, 90],
  1:  [190, 230],
  2:  [610, 230],
  3:  [100, 440],
  4:  [698, 440],
  5:  [100, 690],
  6:  [700, 690],
  7:  [300, 400],
  8:  [500, 400],
  9:  [310, 620],
  10: [500, 620],
  11: [180, 900],
  12: [620, 900],
  13: [400, 985],
};

export function QuestArcMap({ completedQuestIds = [], onSelectQuest }: QuestArcMapProps) {
  const [hoveredQuest, setHoveredQuest] = useState<number | null>(null);
  /** The one the keyboard is on. The site's own ring is dark green, on near black here. */
  const [focusedQuest, setFocusedQuest] = useState<number | null>(null);
  const completedSet = new Set(completedQuestIds);
  const phone = useMediaQuery("(max-width: 639px)");
  const NODE_RADIUS = phone ? 44 : 18;
  const places = phone ? PHONE_POSITIONS : QUEST_POSITIONS;
  const height = phone ? PHONE_HEIGHT : HEIGHT;

  const questIds = Object.keys(QUEST_POSITIONS).map(Number);

  return (
    <div className="w-full rounded-2xl overflow-hidden shadow-2xl border border-[#7dd87d]/20">
      <svg
        viewBox={`0 0 800 ${height}`}
        width="100%"
        height="auto"
        aria-label="Quest arc constellation map"
        role="img"
        style={{ background: "#0d1f10", display: "block" }}
      >
        {/* Dark green starfield background */}
        <defs>
          <radialGradient id="bgGrad" cx="50%" cy="40%" r="70%">
            <stop offset="0%" stopColor="#152a18" />
            <stop offset="100%" stopColor="#0a1a0c" />
          </radialGradient>
          {/* Glow filter for completed nodes */}
          <filter id="node-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          {/* Subtle glow for connection lines */}
          <filter id="line-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <rect width="800" height={height} fill="url(#bgGrad)" />

        {/* Starfield */}
        {STARS.map(([sx, sy], i) => {
          const r = i % 5 === 0 ? 1.2 : 0.7;
          return (
            <circle
              key={`star-${i}`}
              cx={sx}
              cy={sy * (height / HEIGHT)}
              r={r}
              fill="white"
              fillOpacity={i % 3 === 0 ? 0.7 : i % 3 === 1 ? 0.5 : 0.3}
            />
          );
        })}

        {/* Connection lines */}
        {CONNECTIONS.map(([fromIdx, toIdx]) => {
          const [x1, y1] = places[fromIdx];
          const [x2, y2] = places[toIdx];
          const fromColor = ELEMENT_COLORS[QUEST_ELEMENTS[fromIdx]];
          const toColor   = ELEMENT_COLORS[QUEST_ELEMENTS[toIdx]];
          const isHovered = hoveredQuest === fromIdx || hoveredQuest === toIdx;
          const gradId = `line-grad-${fromIdx}-${toIdx}`;

          return (
            <g key={`conn-${fromIdx}-${toIdx}`}>
              <defs>
                <linearGradient id={gradId} x1={x1} y1={y1} x2={x2} y2={y2} gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor={fromColor} />
                  <stop offset="100%" stopColor={toColor} />
                </linearGradient>
              </defs>
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={`url(#${gradId})`}
                strokeWidth={isHovered ? 1.8 : 1}
                strokeOpacity={isHovered ? 0.55 : 0.28}
                strokeLinecap="round"
                filter={isHovered ? "url(#line-glow)" : undefined}
                style={{ transition: "stroke-opacity 0.25s, stroke-width 0.25s" }}
              />
            </g>
          );
        })}

        {/* Quest nodes */}
        {questIds.map((qNum) => {
          const [cx, cy] = places[qNum];
          const element = QUEST_ELEMENTS[qNum];
          const color = ELEMENT_COLORS[element];
          const questId = `quest-${qNum}`;
          const isCompleted = completedSet.has(questId);
          const isHovered = hoveredQuest === qNum;
          const label = questName(qNum);
          const labelWidth = Math.max(120, label.length * 5.4 + 16);

          // Tooltip position: flip to left if node is far right, up if near bottom
          const tooltipX = cx > 650 ? cx - 8 : cx < 150 ? cx + 8 : cx;
          const tooltipAnchor = cx > 650 ? "end" : cx < 150 ? "start" : "middle";
          const tooltipY = cy > 420 ? cy - NODE_RADIUS - 28 : cy - NODE_RADIUS - 12;

          return (
            <g
              key={questId}
              onClick={() => onSelectQuest(questId)}
              onMouseEnter={() => setHoveredQuest(qNum)}
              onMouseLeave={() => setHoveredQuest(null)}
              onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) { setFocusedQuest(qNum); setHoveredQuest(qNum); } }}
              onBlur={() => { setFocusedQuest(null); setHoveredQuest(null); }}
              style={{ cursor: "pointer", outline: "none" }}
              role="button"
              aria-label={`Quest ${qNum}: ${label}${isCompleted ? ", done" : ""}`}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                onSelectQuest(questId);
              }}
            >
              {/* The room between the circle and its name is pressed with them. */}
              {phone && (() => {
                const lines = inLines(label);
                const width = Math.max(2 * NODE_RADIUS, ...lines.map((line) => line.length * 20));
                return <rect x={cx - width / 2} y={cy - NODE_RADIUS} width={width} height={2 * NODE_RADIUS + 14 + PHONE_LINE * lines.length} fill="transparent" />;
              })()}
              {focusedQuest === qNum && (
                <circle cx={cx} cy={cy} r={NODE_RADIUS + (phone ? 14 : 10)} fill="none" stroke="#ffffff" strokeWidth={phone ? 6 : 3} />
              )}

              {/* Outer ring for uncompleted nodes */}
              {!isCompleted && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={NODE_RADIUS + 6}
                  fill="none"
                  stroke={color}
                  strokeWidth="1"
                  strokeOpacity="0.45"
                />
              )}

              {/* Glow halo for completed nodes */}
              {isCompleted && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={NODE_RADIUS + 10}
                  fill={color}
                  fillOpacity="0.18"
                  filter="url(#node-glow)"
                />
              )}

              {/* Hover ring */}
              {isHovered && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={NODE_RADIUS + 8}
                  fill="none"
                  stroke={color}
                  strokeWidth="1.5"
                  strokeOpacity="0.6"
                />
              )}

              {/* Main node circle */}
              <circle
                cx={cx}
                cy={cy}
                r={NODE_RADIUS}
                fill={isCompleted ? color : "#0d1f10"}
                stroke={color}
                strokeWidth={isCompleted ? 2.5 : 1.8}
                fillOpacity={isCompleted ? 0.9 : 1}
                filter={isCompleted ? "url(#node-glow)" : undefined}
                style={{ transition: "r 0.2s" }}
              />

              {/* Quest number inside node */}
              <text
                x={cx}
                y={cy + (phone ? 13 : 5)}
                textAnchor="middle"
                fontSize={phone ? 36 : 11}
                fontWeight="700"
                fill={isCompleted ? "#0d1f10" : color}
                style={{ userSelect: "none", pointerEvents: "none" }}
              >
                {qNum}
              </text>

              {phone && (
                <text
                  x={cx}
                  y={cy + NODE_RADIUS + 44}
                  textAnchor="middle"
                  fontSize={PHONE_LETTERS}
                  fontWeight="600"
                  fill="white"
                  aria-hidden="true"
                  style={{ userSelect: "none" }}
                >
                  {inLines(label).map((line, i) => <tspan key={line} x={cx} dy={i ? PHONE_LINE : 0}>{line}</tspan>)}
                </text>
              )}

              {/* Checkmark for completed quests */}
              {isCompleted && (
                <text
                  x={cx + NODE_RADIUS - 5}
                  y={cy - NODE_RADIUS + 5}
                  textAnchor="middle"
                  fontSize={phone ? 40 : 16}
                  fill="#ffffff"
                  fontWeight="bold"
                  style={{ userSelect: "none", pointerEvents: "none" }}
                >
                  ✓
                </text>
              )}

              {/* Hover tooltip showing quest title */}
              {isHovered && !phone && (
                <g>
                  <rect
                    x={tooltipAnchor === "end" ? tooltipX - labelWidth : tooltipAnchor === "start" ? tooltipX : tooltipX - labelWidth / 2}
                    y={tooltipY - 20}
                    width={labelWidth}
                    height="22"
                    rx="5"
                    fill="#0d1f10"
                    stroke={color}
                    strokeWidth="1"
                    fillOpacity="0.92"
                  />
                  <text
                    x={tooltipAnchor === "end" ? tooltipX - labelWidth / 2 : tooltipAnchor === "start" ? tooltipX + labelWidth / 2 : tooltipX}
                    y={tooltipY - 5}
                    textAnchor="middle"
                    fontSize="9"
                    fill={color}
                    fontWeight="600"
                    style={{ userSelect: "none", pointerEvents: "none" }}
                  >
                    {label}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Element legend */}
        <g transform={phone ? `translate(60, ${height - 50})` : "translate(16, 482)"}>
          {(["fire", "earth", "water", "air"] as const).map((el, i) => (
            <g key={el} transform={`translate(${i * (phone ? 185 : 110)}, 0)`}>
              <circle cx="7" cy="7" r={phone ? 14 : 6} fill={ELEMENT_COLORS[el]} fillOpacity="0.85" />
              <text x={phone ? 34 : 18} y={phone ? 20 : 11} fontSize={phone ? PHONE_LETTERS : 9} fill={ELEMENT_COLORS[el]} fontWeight="500">
                {el.charAt(0).toUpperCase() + el.slice(1)}
              </text>
            </g>
          ))}
          {!phone && (
            <text x="768" y="11" fontSize="9" fill="white" opacity="0.7" textAnchor="end">
              Choose a number to open its quest
            </text>
          )}
        </g>
      </svg>
    </div>
  );
}
