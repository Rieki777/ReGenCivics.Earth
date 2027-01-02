/**
 * Every SELECT of server/lib/recordQuestions.ts on a real schema. Runs only
 * with a local DATABASE_URL (server/test-db-guard.ts), so CI's integration job
 * is where it earns its keep.
 *
 * A SELECT the schema refuses makes its question "unknown", and the page would
 * answer 200 for ever with nobody told. So each question here has to come back
 * as "missing" or "exists". The rules one by one are in
 * server/record-questions.test.ts.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { applications, bounties, campaigns, events, forumCategories, forumPosts, playerProfiles, regenTools, users } from "../drizzle/schema";
import { getDb } from "./db";
import { EXAMPLE_BOUNTY_REPO } from "./lib/exampleBounties";
import { recordAnswer, recordStanding } from "./lib/recordExists";
import { RECORDS, addressOf } from "./test-fixtures/record-database";
import { createApprovedApplication } from "./test-fixtures/crowdpool";

const OWNER = 986_451;
const insertedId = (result: unknown) => Number((result as Array<{ insertId: number }>)[0].insertId);

describe.skipIf(!process.env.DATABASE_URL)("the questions on a real schema", () => {
  const made = { bounties: [] as number[], posts: [] as number[], campaigns: [] as number[], applications: [] as number[], users: [] as number[], events: [] as number[], tools: [] as number[], topics: [] as number[] };

  async function bounty(githubRepo: string | null) {
    const id = insertedId(await (await getDb())!.insert(bounties).values({ sourceType: "call_task", title: "A record question", body: "What needs doing.", tier: "small", workStatus: "accepted", githubRepo }));
    made.bounties.push(id);
    return id;
  }
  async function post(isHidden: boolean) {
    const id = insertedId(await (await getDb())!.insert(forumPosts).values({ categoryId: 1, authorId: OWNER, title: "A record question", content: "Words.", isHidden }));
    made.posts.push(id);
    return id;
  }
  async function campaign(status: "draft" | "active", applicationId: number | null) {
    const id = insertedId(await (await getDb())!.insert(campaigns).values({
      userId: OWNER, applicationId, status, title: "Test record question", description: "Words.", projectName: "Test record question", financialTarget: 1, totalValue: 1,
    } as typeof campaigns.$inferInsert));
    made.campaigns.push(id);
    return id;
  }
  async function application(status: "under_review" | "approved") {
    const id = await createApprovedApplication(OWNER, { status });
    made.applications.push(id);
    return id;
  }
  async function member(handle: string) {
    const id = insertedId(await (await getDb())!.insert(users).values({ openId: handle, name: "A record question", handle }));
    made.users.push(id);
    return id;
  }
  const profile = async (userId: number) =>
    insertedId(await (await getDb())!.insert(playerProfiles).values({ userId, displayName: "A record question" }));

  beforeAll(async () => {
    // Without a database every question is "unknown". This says so first.
    expect(await getDb()).toBeTruthy();
  });
  afterAll(async () => {
    const db = await getDb();
    if (!db) return;
    if (made.bounties.length) await db.delete(bounties).where(inArray(bounties.id, made.bounties));
    if (made.posts.length) await db.delete(forumPosts).where(inArray(forumPosts.id, made.posts));
    if (made.campaigns.length) await db.delete(campaigns).where(inArray(campaigns.id, made.campaigns));
    if (made.applications.length) await db.delete(applications).where(inArray(applications.id, made.applications));
    if (made.events.length) await db.delete(events).where(inArray(events.id, made.events));
    if (made.tools.length) await db.delete(regenTools).where(inArray(regenTools.id, made.tools));
    if (made.topics.length) await db.delete(forumCategories).where(inArray(forumCategories.id, made.topics));
    if (made.users.length) {
      await db.delete(playerProfiles).where(inArray(playerProfiles.userId, made.users));
      await db.delete(users).where(inArray(users.id, made.users));
    }
  });

  it.each(RECORDS)("$route from $table runs, and finds nobody by a made-up name", async ({ route, madeUp }) => {
    expect(await recordStanding(addressOf(route, madeUp(Date.now() % 1_000_000)))).toBe("missing");
  });

  it("tells a bounty from an example, and a post from a hidden one", async () => {
    expect(await recordStanding(`/bounties/${await bounty(null)}`)).toBe("exists");
    expect(await recordStanding(`/bounties/${await bounty(EXAMPLE_BOUNTY_REPO)}`)).toBe("missing");
    expect(await recordStanding(`/community/post/${await post(false)}`)).toBe("exists");
    expect(await recordStanding(`/community/post/${await post(true)}`)).toBe("missing");
  });

  it("gives the name of a public event, tool and topic, and none of a cancelled event or a tool in review", async () => {
    const db = (await getDb())!;
    const startTime = new Date("2031-01-07T19:00:00Z");
    for (const status of ["upcoming", "cancelled"] as const) made.events.push(insertedId(await db.insert(events).values({ title: `Record question ${status}`, startTime, status })));
    expect(await recordAnswer(`/events/${made.events[0]}`)).toEqual({ standing: "exists", name: "Record question upcoming" });
    expect(await recordAnswer(`/events/${made.events[1]}`)).toEqual({ standing: "exists" });

    const slug = `record-question-${Date.now()}`;
    for (const status of ["approved", "pending"] as const) made.tools.push(insertedId(await db.insert(regenTools).values({ name: `Record question ${status}`, slug: `${slug}-${status}`, websiteUrl: "https://example.com", status })));
    expect(await recordAnswer(`/tools/${slug}-approved`)).toEqual({ standing: "exists", name: "Record question approved" });
    expect(await recordAnswer(`/tools/${slug}-pending`)).toEqual({ standing: "missing" });

    made.topics.push(insertedId(await db.insert(forumCategories).values({ name: "Record question topic", slug })));
    expect(await recordAnswer(`/community/c/${slug}`)).toEqual({ standing: "exists", name: "Record question topic" });
  });

  it("finds a member by their handle once they have a player profile, whatever its own number", async () => {
    const handle = `record-question-${Date.now()}`;
    const id = await member(handle);
    const number = await profile(id);
    // Were the two numbers the same, a join by the wrong one would pass.
    if (number === id) {
      await (await getDb())!.delete(playerProfiles).where(eq(playerProfiles.id, number));
      expect(await profile(id)).not.toBe(id);
    }
    await member(`${handle}-new`);
    for (const name of [handle, `@${handle.toUpperCase()}`]) expect(await recordStanding(`/profile/${name}`), name).toBe("exists");
    expect(await recordStanding(`/profile/${handle}-new`)).toBe("missing");
  });

  it("finds a project by its application and by its campaign, once one of them is public", async () => {
    const quiet = await application("under_review");
    const draft = await campaign("draft", quiet);
    for (const key of [`${quiet}-quiet`, `c${draft}-quiet`]) expect(await recordStanding(`/project/${key}`), key).toBe("missing");
    expect(await recordStanding(`/campaign/${draft}`)).toBe("missing");

    const open = await application("under_review");
    const live = await campaign("active", open);
    const secondDraft = await campaign("draft", open); // the project's page is there by its other campaign
    for (const key of [`${open}`, `c${live}-open`, `c${secondDraft}`]) expect(await recordStanding(`/project/${key}`), key).toBe("exists");
    expect(await recordStanding(`/campaign/${secondDraft}`)).toBe("missing");

    const accepted = await application("approved");
    expect(await recordStanding(`/project/${accepted}-any-words`)).toBe("exists");
    const alone = await campaign("active", null);
    expect(await recordStanding(`/project/c${alone}`)).toBe("exists");
    expect(await recordStanding(`/project/c${await campaign("draft", null)}`)).toBe("missing");
  });
});
