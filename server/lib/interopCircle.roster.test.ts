/**
 * Who is in the Circle during a long break, without a database.
 *
 * A pause cancels the weeks ahead and adds none, so after a month no Circle
 * week is left in the future, and the first week back copies its people from
 * the last week anyone signed up for. Until 2026-12-23 "Leave the Circle"
 * only reached future weeks: pressed on a long break it changed nothing, and
 * the person would have been signed up again the day the Circle returned.
 * The same thing end to end, on real tables, is in server/interopCircle.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";

const selects: unknown[][] = [];
const updates: Array<{ set: Record<string, unknown>; params: unknown[] }> = [];

function chain() {
  const node: Record<string, unknown> = {};
  for (const m of ["from", "where", "innerJoin", "orderBy", "limit"]) node[m] = () => node;
  node.then = (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) =>
    Promise.resolve(selects.shift() ?? []).then(ok, no);
  return node;
}
const fakeDb = {
  select: () => chain(),
  update: () => ({
    set: (set: Record<string, unknown>) => ({
      where: async (cond: SQL) => { updates.push({ set, params: new MySqlDialect().sqlToQuery(cond).params }); },
    }),
  }),
};

vi.mock("../db", () => ({ getDb: async () => fakeDb, getSiteSetting: async () => null, setSiteSetting: async () => undefined }));
vi.mock("../_core/email", () => ({ APP_BASE_URL: "https://regencivics.earth", sendEmail: vi.fn() }));

const { circleRosterIds, leaveCircle } = await import("./interopCircle");
type Db = Parameters<typeof leaveCircle>[0];
const db = fakeDb as unknown as Db;
const NOW = new Date("2026-12-23T18:00:00Z");

beforeEach(() => {
  selects.length = 0;
  updates.length = 0;
});

describe("circleRosterIds", () => {
  it("is the weeks ahead when the last sign-ups are on one of them", async () => {
    selects.push([{ id: 301 }, { id: 302 }], [{ eventId: 302 }]);
    expect(await circleRosterIds(db, NOW)).toEqual([301, 302]);
  });

  it("is the last week anyone signed up for when no week is left ahead", async () => {
    selects.push([], [{ eventId: 244 }]);
    expect(await circleRosterIds(db, NOW)).toEqual([244]);
  });

  it("is empty when nobody has ever signed up", async () => {
    selects.push([], []);
    expect(await circleRosterIds(db, NOW)).toEqual([]);
  });
});

describe("leaveCircle on a break with no week left ahead", () => {
  it("takes the person off the week the first one back would copy them from", async () => {
    selects.push([], [{ eventId: 244 }]);
    await leaveCircle(db, "ana@seed.org", NOW);
    expect(updates).toHaveLength(1);
    expect(updates[0].set).toEqual({ cancelledAt: NOW });
    expect(updates[0].params).toEqual([244, "ana@seed.org"]);
  });
});
