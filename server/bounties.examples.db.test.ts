/**
 * The public bounty reads on a real database, with an example row and a real one
 * side by side. Runs only with a local DATABASE_URL (server/test-db-guard.ts),
 * so CI's integration job is where it earns its keep. The rules one by one:
 * server/bounties.examples.test.ts.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import { getDb, getOpenBountiesSnapshot } from "./db";
import { bounties, bountyRoles, roles } from "../drizzle/schema";
import { getCommittedEmission, roleOfBounty } from "./db/bountyValuation";
import { EXAMPLE_BOUNTY_REPO } from "./lib/exampleBounties";
import { bountiesRouter } from "./routes/bounties";

const skipIfNoDb = !process.env.DATABASE_URL;
const as = (user: { id: number } | null) => bountiesRouter.createCaller({
  user: user as never, authMethod: user ? "legacy" : null,
  req: { protocol: "https", ip: "10.93.0.1", headers: {} } as never, res: {} as never,
});

describe.skipIf(skipIfNoDb)("example bounties on a real database", () => {
  const made: number[] = [];
  let real = 0, coded = 0, example = 0, taken = 0;

  async function add(title: string, githubRepo: string | null, payStatus: "unfilled" | "filled" = "unfilled") {
    const database = (await getDb())!;
    const [res] = await database.insert(bounties).values({ sourceType: "call_task", title, body: "What needs doing.", tier: "small", workStatus: "accepted", githubRepo });
    const id = (res as unknown as { insertId: number }).insertId;
    made.push(id);
    await database.insert(bountyRoles).values({ bountyId: id, role: "doer", amount: 100, payStatus });
    return id;
  }
  beforeAll(async () => {
    real = await add("Real, from a call", null);
    coded = await add("Real, from a repo", "Rieki777/ReGenCivics.Earth");
    example = await add("An example", EXAMPLE_BOUNTY_REPO);
    taken = await add("Real, already claimed", null, "filled");
  });
  afterAll(async () => {
    const database = await getDb();
    if (!database || !made.length) return;
    await database.delete(bountyRoles).where(inArray(bountyRoles.bountyId, made));
    await database.delete(bounties).where(inArray(bounties.id, made));
  });

  it("the board and the crawler page hold the real ones and never the example", async () => {
    const board = (await as(null).listBoard({ limit: 100 })).map((b) => b.id);
    expect(board).toEqual(expect.arrayContaining([real, coded, taken]));
    expect(board).not.toContain(example);

    const snapshot = (await getOpenBountiesSnapshot(100)).map((b) => b.id);
    expect(snapshot).toEqual(expect.arrayContaining([real, coded]));
    expect(snapshot).not.toContain(example);
    expect(snapshot, "a claimed bounty is not open for claiming").not.toContain(taken);
  });

  it("the example has no page, can't be claimed, and stays unclaimed", async () => {
    await expect(as(null).get({ bountyId: example })).resolves.toBeNull();
    const database = (await getDb())!;
    const roleOf = async () => (await database.select().from(bountyRoles).where(eq(bountyRoles.bountyId, example)))[0]!;
    await expect(as({ id: 1 }).claimRole({ roleId: (await roleOf()).id })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await roleOf()).toMatchObject({ payStatus: "unfilled", userId: null });
  });

  // One circle of its own, so another suite's bounties can't change the total.
  it("the total committed to a circle counts its claimed bounty and leaves the example out", async () => {
    const database = (await getDb())!;
    const circle = `examples-test-${Date.now()}`;
    await database.insert(roles).values({ slug: circle, title: "Examples test", circle });
    try {
      const claimedExample = await add("An example someone claimed", EXAMPLE_BOUNTY_REPO, "filled");
      await database.update(bounties).set({ roleSlug: circle }).where(inArray(bounties.id, [taken, claimedExample]));
      expect(await getCommittedEmission(circle)).toBe(100);
      // The nightly demand job joins the same two tables, whose slugs MySQL
      // won't compare with a plain "=".
      const [rows] = await database.execute(sql`SELECT ro.circle AS circle FROM bounties b LEFT JOIN roles ro ON ${roleOfBounty("b")} WHERE b.id = ${taken}`);
      expect(rows).toEqual([{ circle }]);
    } finally {
      await database.delete(roles).where(eq(roles.slug, circle));
    }
  });
});
