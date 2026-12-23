/**
 * The example bounties: rows with githubRepo "__demo__", made on 2 July 2026 to
 * fill the board. Until 2026-12-23 every public read returned them, so /bounties
 * and the crawler page offered 2,000 $ReGen for work nobody had asked for, with
 * quotes from calls that never happened, and anyone signed in could claim one.
 * They stay in the database, and admins still see them, marked as examples.
 *
 * The real queries run against a stand-in for MySQL that holds one real bounty
 * and one example, and applies a filter only when the SQL carries it.
 * server/bounties.examples.db.test.ts runs the same reads on MySQL in CI.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const REAL_ID = 41;
const EXAMPLE_ID = 5;
const CALL_ID = 7;
const EXAMPLE_REPO = "__demo__";
const h = vi.hoisted(() => {
  process.env.DATABASE_URL = "mysql://nowhere.invalid/none"; // db.ts builds a pool only with one; the pool is the stand-in below
  return { rolePay: "unfilled", onlyExamples: false, writes: [] as string[], answer: (_sql: string, _params: unknown[]): unknown => [] };
});

vi.mock("mysql2/promise", () => ({
  default: { createPool: () => ({ query: async (q: { sql: string }, params: unknown[] = []) => [h.answer(q.sql, params), []] }) },
}));

const bounty = (id: number, githubRepo: string | null, title: string): Record<string, unknown> => ({
  id, githubRepo, title, sourceType: "call_task", recordingId: CALL_ID, body: "What needs doing.", tokenType: "regen", tier: "small",
  workStatus: "accepted", priorityBoost: 0, createdAt: "2026-07-02 17:59:12", updatedAt: "2026-07-02 17:59:12",
});
const TABLES: Record<string, () => Record<string, unknown>[]> = {
  bounties: () => [
    ...(h.onlyExamples ? [] : [bounty(REAL_ID, null, "Translate the welcome guide")]),
    bounty(EXAMPLE_ID, EXAMPLE_REPO, "An invented bounty"),
  ],
  bounty_roles: () => [REAL_ID, EXAMPLE_ID].map((bountyId) => ({
    id: bountyId * 10, bountyId, role: "doer", userId: h.rolePay === "unfilled" ? null : 9, amount: 250, payStatus: h.rolePay,
    paidAt: "2026-07-05 12:00:00", createdAt: "2026-07-02 17:59:12", updatedAt: "2026-07-02 17:59:12",
  })),
  bounty_permissions: () => [{ userId: 1, canAccept: 1, canReverse: 0 }],
  recordings: () => [{ id: CALL_ID, title: "S2E4 The call it came from", aiSummary: "We went through the water plan.", season: "Season 2", episodeNumber: 4 }],
};

/** Just enough SQL to be fooled only by a filter that isn't there. */
h.answer = (sql, params) => {
  if (!/^\s*select/i.test(sql)) {
    h.writes.push(sql);
    return { insertId: 1, affectedRows: 1 };
  }
  const leavesExamplesOut = /`githubRepo` is null or `bounties`\.`githubRepo` <> \?/i.test(sql) && params.includes(EXAMPLE_REPO);
  if (/ AS committed\b/.test(sql)) return [{ committed: leavesExamplesOut ? 250 : 500 }]; // both roles are 250
  const [, cols, table] = sql.match(/^select (.+?) from `(\w+)`/is) ?? [];
  if (!table) return []; // the gratitude tally, a raw query
  let rows = TABLES[table]?.() ?? [];
  if (leavesExamplesOut) rows = rows.filter((r) => r[table === "bounties" ? "id" : "bountyId"] !== EXAMPLE_ID);
  if (/where `\w+`\.`id` = \?/i.test(sql)) rows = rows.filter((r) => r.id === params[0]);
  return rows.map((r) => cols!.split(", ").map((c) => r[c.match(/`(\w+)`$/)?.[1] ?? ""] ?? null));
};

import * as db from "./db";
import { getCommittedEmission } from "./db/bountyValuation";
import { loadRecapDigest } from "./lib/recapForEmail";
import { loadWeekRecap } from "./lib/weekRecap";
import { bountiesRouter } from "./routes/bounties";

let ip = 0;
const as = (user: { id: number; role: string } | null) =>
  bountiesRouter.createCaller({
    user: user as never,
    authMethod: user ? "legacy" : null,
    req: { protocol: "https", ip: `10.90.0.${++ip}`, headers: {} } as never,
    res: {} as never,
  });

beforeEach(() => {
  h.rolePay = "unfilled";
  h.onlyExamples = false;
  h.writes.length = 0;
});
afterAll(() => { delete process.env.DATABASE_URL; });

describe("what the public sees", () => {
  it("the board lists the real bounty and no example, however it is sorted", async () => {
    for (const sort of ["newest", "reward", "closing"] as const) {
      const rows = await as(null).listBoard({ sort });
      expect(rows.map((b) => b.id)).toEqual([REAL_ID]);
    }
  });

  it("the page search engines and AI assistants read lists the same ones", async () => {
    const rows = await db.getOpenBountiesSnapshot(15);
    expect(rows.map((b) => b.id)).toEqual([REAL_ID]);
  });

  it("an example's own page is not there; the real one's is", async () => {
    await expect(as(null).get({ bountyId: EXAMPLE_ID })).resolves.toBeNull();
    await expect(as(null).get({ bountyId: REAL_ID })).resolves.toMatchObject({ id: REAL_ID });
  });

  it("recently completed leaves examples out", async () => {
    h.rolePay = "paid";
    const rows = await as(null).recentCompleted({});
    expect(rows.map((r) => r.bounty?.id)).toEqual([REAL_ID]);
  });

  it("the recap of a call lists the real task from it, on the week's page and in the letter", async () => {
    const page = await loadWeekRecap(4);
    const letter = await loadRecapDigest({ recordingId: CALL_ID, origin: "https://regencivics.earth" });
    expect(page.gist).toHaveLength(1); // the read came back, so the steps below are what it found
    expect(page.steps.map((s) => s.text)).toEqual(["Translate the welcome guide"]);
    expect(letter.steps.map((s) => s.text)).toEqual(["Translate the welcome guide"]);
  });

  it("the committed total on the mechanics page counts real work only", async () => {
    expect(await getCommittedEmission()).toBe(250);
    expect(await getCommittedEmission("water")).toBe(250);
  });
});

describe("claiming", () => {
  it("refuses an example, says why, and writes nothing", async () => {
    await expect(as({ id: 9, role: "user" }).claimRole({ roleId: EXAMPLE_ID * 10 })).rejects.toMatchObject({
      code: "CONFLICT",
      message: "This bounty was an example, so it can't be claimed.",
    });
    expect(h.writes).toEqual([]);
  });

  it("still lets a member claim a real one", async () => {
    await expect(as({ id: 9, role: "user" }).claimRole({ roleId: REAL_ID * 10 })).resolves.toEqual({ ok: true });
  });
});

describe("the admin board", () => {
  const board = () => as({ id: 1, role: "admin" }).adminCallTaskBoard({});

  it("shows the examples apart, and never counts them as work that needs people", async () => {
    const { rows, counts, examples } = await board();
    expect(rows.map((r) => r.id)).toEqual([REAL_ID]);
    expect(counts.needs_people).toBe(1);
    expect(examples).toEqual([expect.objectContaining({ id: EXAMPLE_ID, title: "An invented bounty" })]);
  });

  it("still shows them when they are all there is", async () => {
    h.onlyExamples = true;
    const { rows, counts, examples } = await board();
    expect(rows).toEqual([]);
    expect(counts.needs_people).toBe(0);
    expect(examples).toHaveLength(1);
  });
});
