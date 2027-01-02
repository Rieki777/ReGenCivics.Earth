/**
 * Does the record an address names exist?
 *
 * shared/appRoutes.ts knows which shapes of address the app draws, and a shape
 * such as /hymn-book/:slug fits any name. This file knows the names.
 * server/_core/vite.ts asks it, and answers 404 for a record that is missing.
 *
 * "missing" is said only by something that knows: a list in the code, the rule
 * the page itself goes by, or the database when it answers. Everything else is
 * "unknown", and a page with an unknown standing is served as a page that
 * exists. The questions for the database are in server/lib/recordQuestions.ts.
 *
 * The server asks for visitors without a session, on the hub's own host.
 */
import { getBlogPost } from "../../client/src/data/blogPosts";
import { EPIC_QUESTS } from "../../client/src/data/epicQuestsData";
import { questData } from "../../client/src/data/questData";
import { seasonalQuestsData } from "../../client/src/data/seasonalQuestsData";
import { toSlug } from "../../client/src/utils/songSlug";
import { APP_ROUTE_PATTERNS } from "@shared/appRoutes";
import { SEASON_DESCRIPTIONS } from "@shared/eventSeries";
import { songFromSlug } from "@shared/hymns";
import { liveMultiplayerQuests } from "@shared/multiplayerQuests";
import { hasSessionBoard } from "@shared/sessionBoard";
import { isYoutubeVideoId } from "@shared/youtubeVideoId";
import type { DatabaseFamily } from "./recordQuestions";

export type RecordStanding = "exists" | "missing" | "unknown";

/**
 * A record's standing, and the name the database holds for it where the page's
 * title may carry it: only with "exists", and only for the families whose
 * question reads one (server/lib/recordQuestions.ts). It is the text as
 * somebody wrote it, to be escaped by whoever prints it.
 */
export type RecordAnswer = { standing: RecordStanding; name?: string };

const known = (exists: boolean): RecordAnswer => ({ standing: exists ? "exists" : "missing" });

/**
 * Every name the quests on /quest go by: the slug, the number or id, a crew
 * quest's stable key (`questId`), and the title. The page at /quest/:slug draws
 * the whole quest board whatever the slug says, and no page of the site links
 * there, so the lists the board is drawn from say which names are a quest's.
 */
const QUEST_NAMES: ReadonlySet<string> = new Set(
  (
    [
      ...Object.values(questData).flat(),
      ...seasonalQuestsData,
      ...EPIC_QUESTS,
      ...liveMultiplayerQuests(),
    ] as ReadonlyArray<{ id?: number | string; questId?: string; slug?: string; title: string }>
  ).flatMap((quest) => [
    ...(quest.slug ? [quest.slug] : []),
    ...(quest.id === undefined ? [] : [String(quest.id), `quest-${quest.id}`]),
    ...(quest.questId ? [quest.questId] : []),
    toSlug(quest.title),
  ]),
);

/** Asked of the database. The questions are loaded on first use. */
const inTheDatabase =
  (route: DatabaseFamily) =>
  async (name: string): Promise<RecordAnswer> =>
    (await import("./recordQuestions")).databaseAnswer(route, name);

/**
 * One line for each family of addresses with an answer: the route as
 * shared/appRoutes.ts writes it, and the question, asked with the part of the
 * address that stands in the parameter's place. Where the page has a check of
 * its own, the question is that same function.
 */
export const RECORD_FAMILIES: Readonly<
  Record<string, (name: string) => RecordAnswer | Promise<RecordAnswer>>
> = {
  "/season2/week/:week": (week) => known(hasSessionBoard(Number(week))),
  // The form of an id. Whether YouTube has the video, and what it is called, is YouTube's to say.
  "/watch/:videoId": (id) => known(isYoutubeVideoId(id)),
  "/hymn-book/:slug": (slug) => known(songFromSlug(slug) !== null),
  "/quest/:slug": (slug) => known(QUEST_NAMES.has(slug.toLowerCase())),
  // A post that no file holds may be an article in the database. An address
  // with a preview token is not asked about (server/_core/vite.ts).
  "/blog/:slug": (slug) => (getBlogPost(slug) ? known(true) : inTheDatabase("/blog/:slug")(slug)),
  // A series the page describes is there before its first event is.
  "/series/:season": (season) =>
    Object.hasOwn(SEASON_DESCRIPTIONS, decodeURIComponent(season)) ? known(true) : inTheDatabase("/series/:season")(season),
  "/bounties/:id": inTheDatabase("/bounties/:id"),
  "/events/:id": inTheDatabase("/events/:id"),
  "/tools/:slug": inTheDatabase("/tools/:slug"),
  "/plays/:slug": inTheDatabase("/plays/:slug"),
  "/community/post/:id": inTheDatabase("/community/post/:id"),
  "/community/c/:slug": inTheDatabase("/community/c/:slug"),
  "/community/user/:id": inTheDatabase("/community/user/:id"),
  "/gov/:slug": inTheDatabase("/gov/:slug"),
  "/ship/inventory/:slug": inTheDatabase("/ship/inventory/:slug"),
  "/ship/log/:slug": inTheDatabase("/ship/log/:slug"),
  "/project/:key": inTheDatabase("/project/:key"),
  "/campaign/:id": inTheDatabase("/campaign/:id"),
  "/profile/:handle": inTheDatabase("/profile/:handle"),
};

/**
 * Families whose standing is always "unknown", each with its reason.
 * scripts/llm-audit/facts.json lists the same routes, so the audit asks no
 * made-up address in them. server/record-exists.test.ts holds the two together.
 */
export const NEVER_JUDGED: Readonly<Record<string, string>> = {
  "/checkin/:token": "A status of its own for a real token would tell a stranger which tokens are real.",
  "/bridge/hypha/:bridgeKey": "A status of its own for a real key would tell a stranger which keys are real.",
  "/community/tag/:tag": "A tag is a search, and a search with no results is still a page.",
};

/**
 * The form of a family's addresses, read the way the app's router (wouter)
 * reads them: capital letters in the fixed part count as small ones, and one
 * slash may close the address.
 */
const FORMS = Object.entries(RECORD_FAMILIES).map(
  ([route, ask]) => [new RegExp(`^${route.replace(/:\w+/, "([^/]+?)")}/?$`, "i"), ask] as const,
);

/** Pages with an address of their own, such as /plays/submit, which a family's form fits as well. */
const PAGES: ReadonlySet<string> = new Set(APP_ROUTE_PATTERNS.filter((route) => !route.includes(":")));

/** `path` is the address as the request carries it, without the query. */
export async function recordAnswer(path: string): Promise<RecordAnswer> {
  let address: string;
  try {
    // The router's own decoding: once, over the whole path, leaving %2F and its like as they are.
    address = decodeURI(path);
  } catch {
    return { standing: "unknown" };
  }
  if (PAGES.has(address.replace(/\/$/, "").toLowerCase())) return { standing: "unknown" };
  for (const [form, ask] of FORMS) {
    const name = form.exec(address)?.[1];
    if (name === undefined) continue;
    try {
      return await ask(name);
    } catch {
      // /series decodes its name a second time, and a name may not survive that.
      return { standing: "unknown" };
    }
  }
  return { standing: "unknown" };
}

/** The standing alone. */
export const recordStanding = async (path: string): Promise<RecordStanding> => (await recordAnswer(path)).standing;
