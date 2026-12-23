/**
 * The United Planet pieces that need no browser, sign-in or data: element
 * marks and dates. They sit apart from upUi.tsx because the server renders
 * them too (server/_core/up-first-paint.tsx), and upUi pulls in the tRPC
 * client and the auth hook, which only run in a browser. Keep it that way.
 */
import type { ReactNode } from "react";
import type { UpLeagueKey } from "@shared/upGame";

/** The four elements as their alchemical marks: a plain static SVG each. */
export function ElementMark({
  league,
  title,
}: {
  league: UpLeagueKey;
  title?: string;
}) {
  const up = league === "fire" || league === "air";
  const bar = league === "air" || league === "earth";
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinejoin="round"
    >
      {title && <title>{title}</title>}
      {up ? (
        <path d="M12 3 L21.5 20 H2.5 Z" />
      ) : (
        <path d="M12 21 L21.5 4 H2.5 Z" />
      )}
      {bar &&
        (up ? <path d="M6.2 13.5 H17.8" /> : <path d="M6.2 10.5 H17.8" />)}
    </svg>
  );
}

const LEAGUE_LABEL: Record<UpLeagueKey, string> = {
  water: "Water",
  fire: "Fire",
  air: "Air",
  earth: "Earth",
};

export function ElementLabel({
  league,
  children,
}: {
  league: UpLeagueKey;
  children?: ReactNode;
}) {
  return (
    <span className={`up-element up-element-${league}`}>
      <ElementMark league={league} />
      {children ?? LEAGUE_LABEL[league]}
    </span>
  );
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "17 to 23 January 2027", or "29 August to 4 September 2027". */
export function formatDateRange(start: string, end: string): string {
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  if (sy === ey && sm === em) return `${sd} to ${ed} ${MONTHS[sm - 1]} ${sy}`;
  if (sy === ey)
    return `${sd} ${MONTHS[sm - 1]} to ${ed} ${MONTHS[em - 1]} ${sy}`;
  return `${sd} ${MONTHS[sm - 1]} ${sy} to ${ed} ${MONTHS[em - 1]} ${ey}`;
}
