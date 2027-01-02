/**
 * The records only the database knows: does a signed-out reader see one at this address?
 *
 * server/lib/recordExists.ts loads this file the first time somebody opens such
 * an address. Each family reads the name the way its page does, asks for the
 * same record, and holds it to the same rule as the public query the page asks,
 * named beside each one. So a hidden post, a draft campaign or an example
 * bounty reads exactly like a record that never existed.
 *
 * The public queries themselves cannot be asked. Most of them answer null for a
 * missing record and for a missing database alike, and a page would then
 * answer 404 while the database is away. Here "missing" means the database
 * answered. No database, an error, or more questions out than MOST_OUT is
 * "unknown", and a late answer is the caller's to give up on.
 *
 * The question about an event, a tool, a play and a forum topic reads the name
 * in the same SELECT, for the page's title (server/lib/pageHead.ts). The name
 * comes back only with a record the site lists for everybody at the time of the
 * question, and is held as long as that answer (HOLD_MS). Nothing else of a
 * record leaves this file.
 */
import { and, eq, exists, sql } from "drizzle-orm";
import {
  applications,
  bounties,
  campaigns,
  events,
  forumCategories,
  forumPosts,
  governanceTenants,
  playerProfiles,
  plays,
  publishedArticles,
  regenTools,
  shipBookings,
  shipInventoryItems,
  users,
} from "../../drizzle/schema";
import { parseProjectKey, parseProjectRef, projectRefFromKey } from "@shared/projectKey";
import { isPublicProject } from "@shared/projectStatus";
import { getDb } from "../db";
import { isExampleBounty } from "./exampleBounties";
import { isPublicCampaign, publicCampaignSql } from "./project-steward";
import type { RecordAnswer } from "./recordExists";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Whether a signed-out reader sees the record, with its name where the title may carry it. */
type Shown = boolean | { name: string };

/** What to look for, and the one SELECT that says whether a signed-out reader sees it. */
type Question = { key: string | number; shown: (db: Db) => Promise<Shown> };

/** `reads` gives null for a name the page itself calls no record, so nothing is asked about it. */
const family =
  <Key extends string | number>(reads: (name: string) => Key | null, shown: (db: Db, key: Key) => Promise<Shown>) =>
  (name: string): Question | null => {
    const key = reads(name);
    return key === null ? null : { key, shown: (db) => shown(db, key) };
  };

/** The number of a row, which is an INT that starts at 1. */
const rowId = (id: number): number | null => (Number.isInteger(id) && id > 0 && id <= 2_147_483_647 ? id : null);
/** A name within the lengths the page's query takes. It refuses any other, and the page says "not found". */
const within = (least: number, most: number) => (name: string) => (name.length >= least && name.length <= most ? name : null);

/** Whether the project has a campaign the public may see. */
const hasPublicCampaign = (db: Db, applicationId: number | typeof applications.id) =>
  sql<number>`${exists(
    db.select({ one: sql`1` }).from(campaigns).where(and(eq(campaigns.applicationId, applicationId), publicCampaignSql)),
  )}`;

/** One line of the table for each route, as shared/appRoutes.ts writes it. */
export const DATABASE_FAMILIES = {
  // bounties.get
  "/bounties/:id": family((name) => rowId(parseInt(name, 10)), async (db, id) => {
    const [row] = await db.select({ id: bounties.id, githubRepo: bounties.githubRepo }).from(bounties).where(eq(bounties.id, id)).limit(1);
    return !!row && !isExampleBounty(row);
  }),
  // events.getById: every event has its page, a cancelled one too. The
  // schedule lists no cancelled event (events.list), so that one gives no name.
  "/events/:id": family((name) => rowId(parseInt(name, 10)), async (db, id) => {
    const [row] = await db.select({ id: events.id, status: events.status, name: events.title }).from(events).where(eq(events.id, id)).limit(1);
    return !!row && (row.status === "cancelled" || { name: row.name });
  }),
  // tools.getBySlug
  "/tools/:slug": family((name) => name, async (db, slug) => {
    const [row] = await db.select({ id: regenTools.id, status: regenTools.status, name: regenTools.name }).from(regenTools).where(eq(regenTools.slug, slug)).limit(1);
    return row?.status === "approved" && { name: row.name };
  }),
  // plays.getBySlug
  "/plays/:slug": family((name) => name, async (db, slug) => {
    const [row] = await db.select({ id: plays.id, status: plays.status, name: plays.name }).from(plays).where(eq(plays.slug, slug)).limit(1);
    return row?.status === "approved" && { name: row.name };
  }),
  // forum.postById
  "/community/post/:id": family((name) => rowId(parseInt(name)), async (db, id) => {
    const [row] = await db.select({ id: forumPosts.id, isHidden: forumPosts.isHidden }).from(forumPosts).where(eq(forumPosts.id, id)).limit(1);
    return !!row && !row.isHidden;
  }),
  // forum.categoryBySlug. Every topic is listed for everybody (forum.categories).
  "/community/c/:slug": family((name) => name, async (db, slug) => {
    const [row] = await db.select({ id: forumCategories.id, name: forumCategories.name }).from(forumCategories).where(eq(forumCategories.slug, slug)).limit(1);
    return !!row && { name: row.name };
  }),
  // forum.userProfile
  "/community/user/:id": family((name) => rowId(parseInt(name)), async (db, id) => {
    const [row] = await db.select({ id: users.id }).from(users).where(eq(users.id, id)).limit(1);
    return !!row;
  }),
  // governance.getTenantBySlug
  "/gov/:slug": family(within(2, 80), async (db, slug) => {
    const [row] = await db.select({ id: governanceTenants.id }).from(governanceTenants).where(eq(governanceTenants.slug, slug)).limit(1);
    return !!row;
  }),
  // ship.inventory.get
  "/ship/inventory/:slug": family(within(1, 160), async (db, slug) => {
    const [row] = await db
      .select({ id: shipInventoryItems.id, isVisible: shipInventoryItems.isVisible })
      .from(shipInventoryItems)
      .where(eq(shipInventoryItems.slug, slug))
      .limit(1);
    return !!row && row.isVisible;
  }),
  // ship.log.recap
  "/ship/log/:slug": family(within(4, 80), async (db, slug) => {
    const [row] = await db
      .select({ id: shipBookings.id, status: shipBookings.status, homecomingHidden: shipBookings.homecomingHidden })
      .from(shipBookings)
      .where(eq(shipBookings.publicSlug, slug))
      .limit(1);
    return row?.status === "completed" && !row.homecomingHidden;
  }),
  // projects.getPublic (server/lib/project-page.ts). Any words may follow the
  // number in the key, so an old name still finds its project. The page is
  // there once the application passed review, or once one of the project's
  // campaigns is public.
  "/project/:key": family(
    (key) => {
      const parsed = parseProjectKey(key);
      return parsed && rowId(parsed.id) ? projectRefFromKey(parsed) : null;
    },
    async (db, ref) => {
      const { kind, id } = parseProjectRef(ref)!;
      if (kind === "application") {
        const [row] = await db
          .select({ id: applications.id, status: applications.status, hasCampaign: hasPublicCampaign(db, id) })
          .from(applications)
          .where(eq(applications.id, id))
          .limit(1);
        return !!row && (isPublicProject(row.status) || !!row.hasCampaign);
      }
      // A campaign with an application has the application's page.
      const [row] = await db
        .select({
          id: campaigns.id,
          status: campaigns.status,
          startedAt: campaigns.startedAt,
          publishedAt: campaigns.publishedAt,
          linkedTo: campaigns.applicationId,
          applicationId: applications.id,
          applicationStatus: applications.status,
          hasCampaign: hasPublicCampaign(db, applications.id),
        })
        .from(campaigns)
        .leftJoin(applications, eq(applications.id, campaigns.applicationId))
        .where(eq(campaigns.id, id))
        .limit(1);
      if (!row) return false;
      if (!row.linkedTo) return isPublicCampaign(row);
      return row.applicationId !== null && (isPublicProject(row.applicationStatus) || !!row.hasCampaign);
    },
  ),
  // campaigns.getById. A public campaign answers a 301 before this is asked (server/lib/campaign-redirect.ts).
  "/campaign/:id": family((name) => rowId(Number(name)), async (db, id) => {
    const [row] = await db
      .select({ id: campaigns.id, status: campaigns.status, startedAt: campaigns.startedAt, publishedAt: campaigns.publishedAt })
      .from(campaigns)
      .where(eq(campaigns.id, id))
      .limit(1);
    return !!row && isPublicCampaign(row);
  }),
  // playerProfiles.getByHandle: a member with a handle and a player profile
  "/profile/:handle": family(
    (name) => within(3, 40)(name.startsWith("@") ? name.slice(1) : name)?.toLowerCase() ?? null,
    async (db, handle) => {
      const [row] = await db
        .select({ id: users.id, profileId: playerProfiles.id })
        .from(users)
        .innerJoin(playerProfiles, eq(playerProfiles.userId, users.id))
        .where(eq(users.handle, handle))
        .limit(1);
      return !!row;
    },
  ),
  // events.getBySeason. The page decodes the name once more than the router does.
  "/series/:season": family((name) => decodeURIComponent(name), async (db, season) => {
    const [row] = await db.select({ id: events.id }).from(events).where(eq(events.season, season)).limit(1);
    return !!row;
  }),
  // blog.getPublished, for an address without a preview token
  "/blog/:slug": family(within(1, 200), async (db, slug) => {
    const [row] = await db
      .select({ id: publishedArticles.id, status: publishedArticles.status })
      .from(publishedArticles)
      .where(eq(publishedArticles.slug, slug))
      .limit(1);
    return row?.status === "public";
  }),
} satisfies Record<string, (name: string) => Question | null>;

export type DatabaseFamily = keyof typeof DATABASE_FAMILIES;

/** At most this many questions are out at once for each server process. One more is "unknown". */
export const MOST_OUT = 4;
/** At most this many addresses are held in memory. */
export const MOST_HELD = 500;
/** A record made a moment ago is found soon, and a record that is there is seldom asked about again. */
export const HOLD_MS = { exists: 10 * 60_000, missing: 30_000 } as const;
/** No slug is longer than its column, and the widest column holds 300. */
const LONGEST_NAME = 300;

const held = new Map<string, { answer: RecordAnswer; until: number }>();
/** The questions out now. A question keeps its place until the database answers it, however late. */
const out = new Map<string, Promise<RecordAnswer>>();

async function ask(route: DatabaseFamily, question: Question, address: string): Promise<RecordAnswer> {
  try {
    const db = await getDb();
    if (!db) return { standing: "unknown" };
    const shown = await question.shown(db);
    const standing = shown ? "exists" : "missing";
    const answer: RecordAnswer = typeof shown === "object" ? { standing, name: shown.name } : { standing };
    held.delete(address);
    held.set(address, { answer, until: Date.now() + HOLD_MS[standing] });
    if (held.size > MOST_HELD) held.delete(held.keys().next().value!);
    return answer;
  } catch (err) {
    // The family and the code only: the message repeats the name the visitor typed.
    const { code, cause } = err as { code?: string; cause?: { code?: string } };
    console.warn(`[record-questions] ${route} not answered:`, cause?.code ?? code ?? "error");
    return { standing: "unknown" };
  }
}

/** For a record that was changed a moment ago: the next visitor's question is asked anew. */
export function forgetStanding(route: DatabaseFamily, name: string): void {
  const question = DATABASE_FAMILIES[route](name);
  if (question) held.delete(`${route} ${question.key}`);
}

/** The answer about the record `name` in one family: as held, as being asked, or asked now. */
export async function databaseAnswer(route: DatabaseFamily, name: string): Promise<RecordAnswer> {
  const question = DATABASE_FAMILIES[route](name);
  if (!question) return { standing: "missing" };
  if (String(question.key).length > LONGEST_NAME) return { standing: "unknown" };

  const address = `${route} ${question.key}`;
  const known = held.get(address);
  if (known && Date.now() < known.until) return known.answer;

  const asked = out.get(address);
  if (asked) return asked;
  if (out.size >= MOST_OUT) return { standing: "unknown" };
  const answer = ask(route, question, address).finally(() => out.delete(address));
  out.set(address, answer);
  return answer;
}
