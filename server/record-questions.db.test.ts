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
import { inArray } from "drizzle-orm";
import { applications, bounties, campaigns, forumPosts } from "../drizzle/schema";
import { getDb } from "./db";
import { EXAMPLE_BOUNTY_REPO } from "./lib/exampleBounties";
import { recordStanding } from "./lib/recordExists";
import { RECORDS, addressOf } from "./test-fixtures/record-database";
import { createApprovedApplication } from "./test-fixtures/crowdpool";

const OWNER = 986_451;
const insertedId = (result: unknown) => Number((result as Array<{ insertId: number }>)[0].insertId);

describe.skipIf(!process.env.DATABASE_URL)("the questions on a real schema", () => {
  const made = { bounties: [] as number[], posts: [] as number[], campaigns: [] as number[], applications: [] as number[] };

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

  beforeAll(async () => {
    // A name for the error, where there would only be a "missing" that never comes.
    expect(await getDb()).toBeTruthy();
  });
  afterAll(async () => {
    const db = await getDb();
    if (!db) return;
    if (made.bounties.length) await db.delete(bounties).where(inArray(bounties.id, made.bounties));
    if (made.posts.length) await db.delete(forumPosts).where(inArray(forumPosts.id, made.posts));
    if (made.campaigns.length) await db.delete(campaigns).where(inArray(campaigns.id, made.campaigns));
    if (made.applications.length) await db.delete(applications).where(inArray(applications.id, made.applications));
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
