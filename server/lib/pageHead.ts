/**
 * The head one address answers with before the app runs: the page's own, or
 * null where shared/pageHeads.ts has none and the route table in
 * server/_core/vite.ts speaks.
 *
 * It reads the code alone, so it asks the database nothing and keeps no
 * visitor waiting. server/_core/vite.ts asks it about pages that are there; a
 * record found missing keeps the head an unknown route gets.
 */
import { EPIC_QUESTS } from "../../client/src/data/epicQuestsData";
import { questData } from "../../client/src/data/questData";
import { questHead, type NamedQuest } from "../../client/src/data/questHead";
import { seasonalQuestsData } from "../../client/src/data/seasonalQuestsData";
import { SEASON_DESCRIPTIONS } from "@shared/eventSeries";
import { songFromSlug } from "@shared/hymns";
import { liveMultiplayerQuests } from "@shared/multiplayerQuests";
import { fullPageTitle, PAGE_HEADS, RECORD_HEADS, type PageHead } from "@shared/pageHeads";
import { boardWeekLabel, hasSessionBoard, SESSION_BOARD_SEASON } from "@shared/sessionBoard";

/** Every quest with a page: the three lists the board is drawn from, and the crew quests. */
const QUESTS: readonly NamedQuest[] = [
  ...Object.values(questData).flat(),
  ...seasonalQuestsData,
  ...EPIC_QUESTS,
  ...liveMultiplayerQuests(),
];

/** Records the code knows by name, each with the head its page sets. Null for a name it does not know. */
const NAMED: Readonly<Record<string, (name: string) => PageHead | null>> = {
  "/hymn-book/:slug": (slug) => {
    const song = songFromSlug(slug);
    return song && {
      title: `${song.title}: Hymns of the ReGeneration`,
      description: `Listen to ${song.title} by ${song.artist ?? "Hymns of the ReGeneration"} on ReGen Civics.`,
    };
  },
  "/quest/:slug": (slug) => questHead(slug, QUESTS),
  "/season2/week/:week": (week) => {
    if (!hasSessionBoard(Number(week))) return null;
    const title = boardWeekLabel(Number(week));
    return {
      title,
      description: `The board for ${SESSION_BOARD_SEASON}, ${title}. Type in your project, your pain points and the growth opportunities you see.`,
    };
  },
  "/series/:season": (season) =>
    Object.hasOwn(SEASON_DESCRIPTIONS, season)
      ? { title: `${season} Events | ReGen Civics`, description: SEASON_DESCRIPTIONS[season] }
      : null,
};

const FAMILIES = [...new Set([...Object.keys(NAMED), ...Object.keys(RECORD_HEADS)])].map(
  (route) => [new RegExp(`^${route.replace(/:\w+\??/, "([^/]+)")}$`), route] as const,
);

function find(path: string): PageHead | null {
  if (Object.hasOwn(PAGE_HEADS, path)) return PAGE_HEADS[path];
  for (const [form, route] of FAMILIES) {
    const name = form.exec(path)?.[1];
    if (name !== undefined) return NAMED[route]?.(name) ?? RECORD_HEADS[route] ?? null;
  }
  return null;
}

/** `path` is the address as the request carries it, without the query or a closing slash. */
export function pageHead(path: string): PageHead | null {
  let address: string;
  try {
    // The router's own decoding, as in server/lib/recordExists.ts.
    address = decodeURI(path);
  } catch {
    return null;
  }
  const head = find(address);
  return head && { ...head, title: fullPageTitle(head.title) };
}
