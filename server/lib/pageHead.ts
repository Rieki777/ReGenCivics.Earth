/**
 * The head one address answers with before the app runs: the page's own, or
 * null where shared/pageHeads.ts has none and the route table in
 * server/_core/vite.ts speaks.
 *
 * It asks the database nothing and keeps no visitor waiting. The name of an
 * event, a tool, a play or a forum topic is handed in by server/_core/vite.ts,
 * which has it from the question whether the record is there
 * (server/lib/recordExists.ts). Without a name the family's head stands.
 * server/_core/vite.ts asks about pages that are there; a record found missing
 * keeps the head an unknown route gets.
 */
import { EPIC_QUESTS } from "../../client/src/data/epicQuestsData";
import { questData } from "../../client/src/data/questData";
import { questHead, type NamedQuest } from "../../client/src/data/questHead";
import { seasonalQuestsData } from "../../client/src/data/seasonalQuestsData";
import { SEASON_DESCRIPTIONS } from "@shared/eventSeries";
import { decodeBasicEntities } from "@shared/htmlText";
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

/** What follows a record's name in the title its page sets. server/record-names-served.test.ts reads the pages. */
const AFTER_THE_NAME: Readonly<Record<string, string>> = {
  "/events/:id": " | ReGen Civics",
  "/tools/:slug": " | Tools Library | ReGen Civics",
  "/plays/:slug": " | Plays | ReGen Civics",
  // The topic's page sets no title. This is how the page of a post in it ends its own.
  "/community/c/:slug": " | ReGen Civics Community",
};

/** The most characters a title with a record's name has. A name too long for it is cut. */
export const LONGEST_TITLE = 64;

/**
 * A name somebody wrote, as plain text on one line: entities decoded once, and
 * no more than `room` characters. A longer one ends at a word and an ellipsis,
 * and a single word with no end in sight is cut where the room ends. The text
 * is escaped where it is printed (injectMetaTags in server/_core/vite.ts).
 */
function shortName(name: string, room: number): string {
  const line = decodeBasicEntities(name).replace(/\p{Bidi_Control}/gu, "").replace(/[\s\p{Cc}]+/gu, " ").trim();
  const letters = Array.from(line);
  if (letters.length <= room) return line;
  const start = letters.slice(0, room - 1).join("");
  const end = letters[room - 1] === " " ? start.length : start.lastIndexOf(" ");
  return `${(end * 2 >= start.length ? start.slice(0, end) : start).replace(/[\s,.;:|/&\p{Pd}]+$/u, "")}…`;
}

/** A character that prints, and is more than the ellipsis a cut leaves. */
const PRINTS = /[^\s…\p{Default_Ignorable_Code_Point}]/u;

/**
 * The family's head with the record's own name in the title, when the name has
 * something to read in it. Its description stays the family's.
 */
function withName(route: string, head: PageHead | undefined, name: string | undefined): PageHead | null {
  if (!head) return null;
  const after = AFTER_THE_NAME[route];
  const short = name && after ? shortName(name, LONGEST_TITLE - after.length) : "";
  return PRINTS.test(short) ? { ...head, title: `${short}${after}` } : head;
}

const FAMILIES = [...new Set([...Object.keys(NAMED), ...Object.keys(RECORD_HEADS)])].map(
  (route) => [new RegExp(`^${route.replace(/:\w+\??/, "([^/]+)")}$`), route] as const,
);

function find(path: string, recordName?: string): PageHead | null {
  if (Object.hasOwn(PAGE_HEADS, path)) return PAGE_HEADS[path];
  for (const [form, route] of FAMILIES) {
    const name = form.exec(path)?.[1];
    if (name !== undefined) return NAMED[route]?.(name) ?? withName(route, RECORD_HEADS[route], recordName);
  }
  return null;
}

/**
 * `path` is the address as the request carries it, without the query or a
 * closing slash. `recordName` is the name its record has in the database, as
 * somebody wrote it, when the record is public and the answer came in time.
 */
export function pageHead(path: string, recordName?: string): PageHead | null {
  let address: string;
  try {
    // The router's own decoding, as in server/lib/recordExists.ts.
    address = decodeURI(path);
  } catch {
    return null;
  }
  const head = find(address, recordName);
  return head && { ...head, title: fullPageTitle(head.title) };
}
