/**
 * forum.posts "latest" on a real database: page by page, every thread once,
 * newest activity first, pinned or not. Runs only with a local DATABASE_URL
 * (server/test-db-guard.ts), so CI's integration job is where it earns its
 * keep. What went wrong before: server/forum.latest.test.ts.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import { getDb } from "./db";
import { forumPosts } from "../drizzle/schema";
import { forumRouter } from "./routes/forum";

const skipIfNoDb = !process.env.DATABASE_URL;
const STAMP = `latest-fixture-${Date.now()}`;
const day = (n: number) => new Date(Date.UTC(2020, 0, n, 12));

/** Title suffix, in the order they should come back. */
const NEWEST_FIRST = ["unanswered", "answered-today", "tie-second", "tie-first", "pinned-old"];
const FIXTURES = [
  { title: "pinned-old", isPinned: 1, createdAt: day(1), lastReplyAt: day(2) },
  { title: "tie-first", isPinned: 0, createdAt: day(1), lastReplyAt: day(5) },
  { title: "tie-second", isPinned: 1, createdAt: day(4), lastReplyAt: day(5) },
  { title: "answered-today", isPinned: 0, createdAt: day(1), lastReplyAt: day(8) },
  { title: "unanswered", isPinned: 0, createdAt: day(9), lastReplyAt: null },
];

const visitor = () => forumRouter.createCaller({
  user: null, authMethod: null,
  req: { protocol: "https", ip: "10.92.0.1", headers: {} } as never, res: {} as never,
});

describe.skipIf(skipIfNoDb)("forum.posts latest on a real database", () => {
  const made: number[] = [];
  beforeAll(async () => {
    const database = (await getDb())!;
    for (const f of FIXTURES) {
      const [res] = await database.insert(forumPosts).values({ categoryId: 1, authorId: 1, content: "Words.", replyCount: 90000, ...f, title: `${STAMP} ${f.title}` });
      made.push((res as unknown as { insertId: number }).insertId);
    }
  });
  afterAll(async () => {
    const database = await getDb();
    if (database && made.length) await database.delete(forumPosts).where(inArray(forumPosts.id, made));
  });

  it("walks the whole forum two at a time and meets every thread once", async () => {
    const titles: string[] = [];
    const ids: number[] = [];
    let cursor: number | string | undefined;
    do {
      const page = await visitor().posts({ order: "latest", limit: 2, cursor });
      ids.push(...page.posts.map((p) => p.id));
      titles.push(...page.posts.map((p) => p.title));
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
    expect(new Set(ids).size).toBe(ids.length);
    expect(titles.filter((t) => t.startsWith(STAMP))).toEqual(NEWEST_FIRST.map((t) => `${STAMP} ${t}`));
  });

  it("finds the most replied threads wherever they sit", async () => {
    const { posts, nextCursor } = await visitor().posts({ order: "popular", limit: 5 });
    expect(posts.map((p) => p.id).sort()).toEqual([...made].sort());
    expect(nextCursor).toBeNull();
  });
});
