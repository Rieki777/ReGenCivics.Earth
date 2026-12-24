/**
 * The member's own feeds on a real database. Runs only with a local
 * DATABASE_URL (server/test-db-guard.ts), so CI's integration job runs it.
 * Both failed on MySQL with "Illegal mix of collations" and nothing here
 * noticed: no test asked the database (see server/routes/forumFeed.ts).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { getDb } from "./db";
import { forumPosts, userFollows, users } from "../drizzle/schema";
import { forumFeedRouter } from "./routes/forumFeed";

const skipIfNoDb = !process.env.DATABASE_URL;
const STAMP = `feed-fixture-${Date.now()}`;

describe.skipIf(skipIfNoDb)("a member's feeds on a real database", () => {
  const people: Array<typeof users.$inferSelect> = [];
  let post = 0;
  const feed = (tab: "for_you" | "following" | "my_threads") =>
    forumFeedRouter.createCaller({
      user: people[0], authMethod: "legacy",
      req: { protocol: "https", ip: "10.92.0.4", headers: {} } as never, res: {} as never,
    }).feed({ tab, limit: 50 });

  beforeAll(async () => {
    const database = (await getDb())!;
    for (const name of ["reader", "writer"]) {
      const [made] = await database.insert(users).values({ openId: `${STAMP}-${name}`, name: `${STAMP} ${name}` });
      const [person] = await database.select().from(users).where(eq(users.id, made.insertId));
      people.push(person);
    }
    const [made] = await database.insert(forumPosts).values({ categoryId: 1, authorId: people[1].id, title: STAMP, content: "Words." });
    post = made.insertId;
    await database.insert(userFollows).values({ userId: people[0].id, targetType: "user", targetId: String(people[1].id) });
  });
  afterAll(async () => {
    const database = await getDb();
    if (!database) return;
    if (post) await database.delete(forumPosts).where(eq(forumPosts.id, post));
    if (people.length) {
      await database.delete(userFollows).where(inArray(userFollows.userId, people.map((p) => p.id)));
      await database.delete(users).where(inArray(users.id, people.map((p) => p.id)));
    }
  });

  it("For You ranks a new thread, and knows its writer is followed", async () => {
    const mine = (await feed("for_you")).posts.find((p) => p.id === post);
    expect(mine).toBeTruthy();
    expect(Number(mine.whyFollowed)).toBe(1);
  });

  it("Following shows what somebody they follow wrote", async () => {
    expect((await feed("following")).posts.map((p) => p.id)).toContain(post);
  });

  it("My Threads leaves out a thread they took no part in", async () => {
    expect((await feed("my_threads")).posts.map((p) => p.id)).not.toContain(post);
  });
});
