/**
 * forum.posts, read the way /community reads it: newest activity first, a page
 * at a time.
 *
 * The topic order (pinned first, then the next page by "id smaller than the last
 * one") is right for one topic and wrong for the whole forum. Followed page by
 * page on the live site on 2026-12-23 it ended after 35 of 80 threads, showed
 * the pinned ones up to three times, and never reached a member's own writing.
 *
 * The real queries run against a stand-in for MySQL that sorts and cuts the way
 * the SQL it is given says. server/forum.latest.db.test.ts does it on MySQL in CI.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  process.env.DATABASE_URL = "mysql://nowhere.invalid/none"; // db.ts builds a pool only with one; the pool is the stand-in below
  return { answer: (_sql: string, _params: unknown[]): unknown => [] };
});
vi.mock("mysql2/promise", () => ({
  default: { createPool: () => ({ query: async (q: { sql: string }, params: unknown[] = []) => [h.answer(q.sql, params), []] }) },
}));

type Row = { id: number; isPinned: number; replyCount: number; createdAt: string; lastReplyAt: string | null } & Record<string, unknown>;
const at = (day: number) => new Date(Date.UTC(2026, 8, day)).toISOString().slice(0, 19).replace("T", " ");
const active = (r: Row) => Date.parse(`${r.lastReplyAt ?? r.createdAt}Z`) / 1000;

/** Old pinned threads, newer unpinned ones, and one nobody has answered yet. */
const THREADS: Row[] = Array.from({ length: 23 }, (_, i) => {
  const id = i + 1;
  return {
    id, categoryId: 1, authorId: 1, title: `Thread ${id}`, content: "Words.", isPinned: id <= 9 ? 1 : 0,
    // Threads 12 and 13 were last active in the same second.
    createdAt: at(id === 13 ? 12 : id), lastReplyAt: id % 4 === 0 ? at(id === 12 ? 12 : id) : null, replyCount: (id * 7) % 10, updatedAt: at(id),
  };
});

h.answer = (sql, params) => {
  if (!/from `forumPosts`/.test(sql)) return [];
  const [where = "", order = ""] = (sql.split(/ where /i)[1] ?? "").split(/ order by /i);
  let rows = [...THREADS];
  const nums = params.map(Number);
  if (/UNIX_TIMESTAMP.+ < \?/is.test(where)) {
    // (active < s OR (active = s AND id < i)), after the "not hidden" param.
    const [s, , i] = nums.slice(1);
    rows = rows.filter((r) => active(r) < s! || (active(r) === s && r.id < i!));
  } else if (/`id` < \?/.test(where)) {
    rows = rows.filter((r) => r.id < nums.find((n) => n > 1)!);
  }
  const by: ((a: Row, b: Row) => number)[] = [];
  if (/`isPinned` DESC/i.test(order)) by.push((a, b) => b.isPinned - a.isPinned);
  if (/`replyCount` DESC/i.test(order)) by.push((a, b) => b.replyCount - a.replyCount);
  if (/UNIX_TIMESTAMP/i.test(order)) by.push((a, b) => active(b) - active(a), (a, b) => b.id - a.id);
  else by.push((a, b) => Date.parse(b.lastReplyAt ?? "1970") - Date.parse(a.lastReplyAt ?? "1970"), (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  rows.sort((a, b) => by.map((f) => f(a, b)).find((n) => n !== 0) ?? 0);
  const cols = sql.match(/^select (.+?) from `forumPosts`/is)![1]!.split(/, (?=`)|, (?=UNIX)/);
  return rows.slice(0, nums[nums.length - 1]).map((r) => cols.map((c) => (/UNIX_TIMESTAMP/.test(c) ? active(r) : r[c.replace(/.*\.?`(\w+)`$/, "$1")] ?? null)));
};

import { forumRouter } from "./routes/forum";

let ip = 0;
const visitor = () => forumRouter.createCaller({
  user: null, authMethod: null,
  req: { protocol: "https", ip: `10.91.0.${++ip}`, headers: {} } as never, res: {} as never,
});

type PostsInput = Parameters<ReturnType<typeof visitor>["posts"]>[0];
async function everyPage(input: PostsInput) {
  const ids: number[] = [];
  let cursor: number | string | undefined;
  for (let page = 0; page < 20; page++) {
    const { posts, nextCursor } = await visitor().posts({ ...input, cursor });
    ids.push(...posts.map((p) => p.id));
    if (nextCursor === null) return ids;
    cursor = nextCursor;
  }
  throw new Error("the pages never ended");
}

beforeEach(() => { vi.useRealTimers(); });
afterAll(() => { delete process.env.DATABASE_URL; });

describe("forum.posts, latest first", () => {
  const newestFirst = [...THREADS].sort((a, b) => active(b) - active(a) || b.id - a.id).map((r) => r.id);

  it("page by page, shows every thread once, newest activity first", async () => {
    await expect(everyPage({ order: "latest", limit: 5 })).resolves.toEqual(newestFirst);
  });

  it("puts a new thread nobody has answered where it belongs, ahead of old pinned ones", async () => {
    const { posts } = await visitor().posts({ order: "latest", limit: 3 });
    expect(posts.map((p) => p.id)).toEqual([23, 22, 21]);
    expect(posts[0]).toMatchObject({ lastReplyAt: null });
  });

  it("refuses a cursor it never handed out", async () => {
    await expect(visitor().posts({ order: "latest", cursor: "1; drop" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("forum.posts, most replied", () => {
  it("counts replies across the whole forum, on one page", async () => {
    const { posts, nextCursor } = await visitor().posts({ order: "popular", limit: 3 });
    expect(posts.map((p) => p.replyCount)).toEqual([9, 9, 8]);
    expect(nextCursor).toBeNull();
  });
});

describe("forum.posts, a topic's own order", () => {
  it("still puts pinned threads first, and still pages by id for pages already open", async () => {
    const first = await visitor().posts({ limit: 5 });
    expect(first.posts.every((p) => p.isPinned)).toBe(true);
    expect(first.nextCursor).toBe(first.posts[4]!.id);
    const next = await visitor().posts({ limit: 5, cursor: first.nextCursor! });
    expect(next.posts.every((p) => p.id < Number(first.nextCursor))).toBe(true);
  });
});
