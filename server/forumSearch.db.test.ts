/**
 * forum.search on a real database. MySQL reads + - < > ( ) ~ * " and @ as
 * commands in this kind of search, and refused an email address or a word that
 * ends in a dash every time (2026-12-24). Runs only with a local DATABASE_URL
 * (server/test-db-guard.ts), in CI's integration job.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { forumPosts } from "../drizzle/schema";
import { forumRouter } from "./routes/forum";

const WORD = `mulberry${Date.now()}`;
const search = (q: string) => forumRouter.createCaller({
  user: null, authMethod: null,
  req: { protocol: "https", ip: "10.92.0.2", headers: {} } as never, res: {} as never,
}).search({ q });

describe.skipIf(!process.env.DATABASE_URL)("searching the forum", () => {
  let id = 0;
  beforeAll(async () => {
    const [res] = await (await getDb())!.insert(forumPosts).values({ categoryId: 1, authorId: 1, title: `Planting a ${WORD} hedge`, content: "Write to seeds@meadow.example first." });
    id = (res as unknown as { insertId: number }).insertId;
  });
  afterAll(async () => { await (await getDb())!.delete(forumPosts).where(eq(forumPosts.id, id)); });

  it.each([WORD, `${WORD}-`, `${WORD}+`, `"${WORD}`, `(${WORD}`, `@${WORD}`, `*${WORD}*`, `${WORD} seeds@meadow.example`, `-${WORD}`, `~<${WORD}>`])("finds the thread for %s", async (q) => {
    expect((await search(q)).map((p) => p.id)).toContain(id);
  });

  it("keeps words in quotes together, in their order", async () => {
    expect((await search(`"${WORD} hedge"`)).map((p) => p.id)).toContain(id);
    expect((await search(`"hedge ${WORD}"`)).map((p) => p.id)).not.toContain(id);
    expect((await search(`"" ${WORD} " "`)).map((p) => p.id)).toContain(id);
  });

  it("answers a search made of signs alone with nothing", async () => {
    await expect(search('+-@"')).resolves.toEqual([]);
  });
});
