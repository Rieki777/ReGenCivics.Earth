/**
 * The record of contributions, against a real database: who can read one, who
 * can confirm one, and that nobody confirms their own or words that changed.
 * Runs against the SCRATCH database, never production.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { eq, inArray, sql } from "drizzle-orm";
import { appRouter } from "./routers";
import { createContext } from "./_core/context";
import { getDb } from "./db";
import { upContributions, upCouncilMembers, upCouncils, upCurators, upPassports, upStarLedger, upUpgrades, users } from "../drizzle/schema";
import { UP_CONTRIBUTIONS_WAITING_MAX } from "@shared/upContribution";

const skipIfNoDb = !process.env.DATABASE_URL;
const [ANA, BEN, STEWARD, OTHER_STEWARD, BIO_STEWARD, CURATOR, BUSY] = [987_654_811, 987_654_812, 987_654_813, 987_654_814, 987_654_815, 987_654_816, 987_654_817];
/** BUSY takes the runs of attempts, so nobody else meets the limit of 20 saves a minute. */
const PEOPLE = [ANA, BEN, STEWARD, OTHER_STEWARD, BIO_STEWARD, CURATOR, BUSY];
const NAMES: Record<number, string> = { [ANA]: "Ana Test Ribeiro", [BEN]: "ben@example.test", [STEWARD]: "Kenji Test", [CURATOR]: "Cora Test" };
const QUEST = "gender-harmony";
const OTHER = "ocean-stewardship";
const MISSION = "test-contribution-mission";
const DAY = "2026-12-01";

async function caller(id: number | null) {
  const req = { cookies: {}, headers: {}, ip: "127.0.0.1" } as unknown as Request;
  const res = { cookie: vi.fn(), clearCookie: vi.fn() } as unknown as Response;
  const ctx = await createContext({ req, res } as unknown as Parameters<typeof createContext>[0]);
  (ctx as unknown as { user: unknown }).user = id === null ? null : { id, role: "user", name: NAMES[id] ?? "Test Gaian" };
  return appRouter.createCaller(ctx);
}
const as = async (id: number | null) => (await caller(id)).upContributions;
const entry = (more: Record<string, unknown> = {}) => ({ name: "Ana Test Ribeiro", what: "I cooked lunch for forty people.", doneOn: DAY, questSlug: QUEST, upgradeSlug: null, ...more }) as { name: string; what: string; doneOn: string; questSlug: string; upgradeSlug: string | null; id?: number };

const councilIds: number[] = [];
async function cleanup(all: boolean) {
  const db = (await getDb())!;
  await db.delete(upContributions).where(inArray(upContributions.userId, PEOPLE));
  await db.delete(upPassports).where(inArray(upPassports.userId, PEOPLE));
  await db.delete(upStarLedger).where(inArray(upStarLedger.userId, PEOPLE));
  if (!all) return;
  await db.delete(upCouncilMembers).where(inArray(upCouncilMembers.userId, PEOPLE));
  if (councilIds.length > 0) await db.delete(upCouncils).where(inArray(upCouncils.id, councilIds));
  await db.delete(upCurators).where(inArray(upCurators.userId, PEOPLE));
  await db.delete(upUpgrades).where(eq(upUpgrades.slug, MISSION));
  await db.delete(users).where(inArray(users.id, PEOPLE));
}

describe.skipIf(skipIfNoDb)("the record of contributions", () => {
  beforeAll(async () => {
    await cleanup(true);
    const db = (await getDb())!;
    // Raw: the scratch database may lack columns the users table declares.
    for (const id of PEOPLE) await db.execute(sql`INSERT INTO users (id, openId, name, email) VALUES (${id}, ${`test-contribution-${id}`}, ${NAMES[id] ?? "Test Gaian"}, ${`contribution-${id}@example.test`})`);
    await db.insert(upUpgrades).values({ slug: MISSION, title: "A test future", story: "It came true.", questSlugs: [QUEST], status: "curated" });
    await db.insert(upCurators).values({ userId: CURATOR });
    const council = async (scopeKey: string, questSlug: string, bioregionId: number | null, userId: number) => {
      let [row] = await db.select({ id: upCouncils.id }).from(upCouncils).where(eq(upCouncils.scopeKey, scopeKey)).limit(1);
      if (!row) {
        await db.insert(upCouncils).values({ scopeKey, questSlug, bioregionId });
        [row] = await db.select({ id: upCouncils.id }).from(upCouncils).where(eq(upCouncils.scopeKey, scopeKey)).limit(1);
        councilIds.push(row!.id);
      }
      await db.insert(upCouncilMembers).values({ councilId: row!.id, userId, name: "Test", kind: "steward", status: "accepted", invitedBy: CURATOR });
    };
    await council(QUEST, QUEST, null, STEWARD);
    await council(OTHER, OTHER, null, OTHER_STEWARD);
    await council(`${QUEST}:999999`, QUEST, 999_999, BIO_STEWARD);
  });
  beforeEach(() => cleanup(false));
  afterAll(() => cleanup(true));

  const write = async (id: number, more: Record<string, unknown> = {}) => (await (await as(id)).save(entry(more))).id;
  const seenBy = async (id: number, wrote: number) => ((await (await as(id)).waiting())?.entries ?? []).find((e) => e.id === wrote);
  const status = async (id: number, wrote: number) => (await (await as(id)).mine()).entries.find((e) => e.id === wrote);

  it("needs a sign-in for all of it", async () => {
    const nobody = await as(null);
    for (const call of [nobody.mine(), nobody.waiting(), nobody.save(entry()), nobody.remove({ id: 1 }), nobody.decide({ decision: "confirm", id: 1, version: 1 })]) {
      await expect(call).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }
  });

  it("writes one down, waiting, with the passport it needs and no Stars", async () => {
    const id = await write(ANA, { upgradeSlug: MISSION });
    expect(await status(ANA, id)).toMatchObject({ what: "I cooked lunch for forty people.", doneOn: DAY, questSlug: QUEST, upgradeTitle: "A test future", status: "waiting", reviewedBy: null });
    const me = await (await caller(ANA)).upGame.me();
    expect(me.passport).not.toBeNull();
    expect(me.stars.total).toBe(0);
    // Writing for a Quest joins nobody to it.
    expect(me.quests).toEqual([]);
  });

  it("refuses a day to come, an unknown Quest, a mission from another Quest, and nothing to say", async () => {
    for (const bad of [{ doneOn: "2099-01-01" }, { doneOn: "2026-02-30" }, { questSlug: "no-such-quest" }, { questSlug: OTHER, upgradeSlug: MISSION }, { upgradeSlug: "no-such-mission" }, { what: "  " }, { what: "x".repeat(601) }, { what: "<b></b>   " }, { name: " " }, { name: "ana@example.test" }, { name: "<i></i>" }]) {
      await expect(write(BUSY, bad)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    expect((await (await as(BUSY)).mine()).entries).toEqual([]);
  });

  it("is read by its writer, that Quest's Steward and the curators, and by nobody else", async () => {
    const id = await write(ANA);
    expect(await seenBy(STEWARD, id)).toMatchObject({ who: "Ana Test Ribeiro", isYours: false });
    expect(await seenBy(CURATOR, id)).toBeDefined();
    expect(await seenBy(OTHER_STEWARD, id)).toBeUndefined();
    expect((await (await as(OTHER_STEWARD)).waiting())!.quests).toEqual([OTHER]);
    // A Steward for one bioregion doesn't look after the whole Quest.
    for (const other of [BIO_STEWARD, BEN]) {
      expect(await (await as(other)).waiting()).toBeNull();
      expect(await (await as(other)).mine()).toEqual({ entries: [], reviews: false, toConfirm: 0 });
    }
    const open = await caller(null);
    expect(JSON.stringify([await open.upGame.overview(), await open.upCouncil.council({ questSlug: QUEST })])).not.toContain("cooked lunch");
  });

  it("shows the name its writer gave, never the account's, which may be an email or change later", async () => {
    const id = await write(BEN, { name: "Ben Test Okafor" });
    expect((await seenBy(STEWARD, id))!.who).toBe("Ben Test Okafor");
    expect(JSON.stringify(await (await as(STEWARD)).waiting())).not.toContain("@");
  });

  it("counts what waits for each of them, leaving out their own", async () => {
    await write(ANA);
    await write(STEWARD);
    expect((await (await as(STEWARD)).mine()).toConfirm).toBe(1);
    expect((await (await as(OTHER_STEWARD)).mine()).toConfirm).toBe(0);
  });

  it("is confirmed by the Steward, by first name, and then keeps its words", async () => {
    const id = await write(ANA);
    await (await as(STEWARD)).decide({ decision: "confirm", id, version: 1 });
    expect(await status(ANA, id)).toMatchObject({ status: "confirmed", reviewedBy: "Kenji" });
    await expect(write(ANA, { id, what: "I built the whole village." })).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await status(ANA, id))!.what).toBe("I cooked lunch for forty people.");
    expect(await seenBy(STEWARD, id)).toBeUndefined();
  });

  it("is never confirmed by the person who wrote it, whoever they are", async () => {
    for (const me of [ANA, STEWARD, CURATOR]) {
      const id = await write(me);
      const mine = await as(me);
      for (const decision of ["confirm", "undo"] as const) {
        await expect(mine.decide({ decision, id, version: 1 })).rejects.toMatchObject({ code: me === ANA ? "NOT_FOUND" : "FORBIDDEN" });
      }
      expect((await status(me, id))!.status).toBe("waiting");
    }
    expect((await (await as(STEWARD)).waiting())!.entries.find((e) => e.isYours)).toBeDefined();
  });

  it("gives everyone else one answer, whether or not it exists", async () => {
    const id = await write(ANA);
    for (const other of [BEN, OTHER_STEWARD, BIO_STEWARD]) {
      await expect((await as(other)).decide({ decision: "confirm", id, version: 1 })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect((await as(other)).decide({ decision: "confirm", id: 2_000_000_000, version: 1 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    // Nor can anyone change or remove someone else's.
    await expect(write(BEN, { id, what: "Mine now" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await (await as(BEN)).remove({ id });
    expect((await status(ANA, id))!.status).toBe("waiting");
  });

  it("goes back with a note, is changed, and waits again", async () => {
    const id = await write(ANA);
    await expect((await as(STEWARD)).decide({ decision: "send_back", id, version: 1, note: " " })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await (await as(STEWARD)).decide({ decision: "send_back", id, version: 1, note: "Which farm was it?" });
    expect(await status(ANA, id)).toMatchObject({ status: "sent_back", reviewNote: "Which farm was it?", reviewedBy: "Kenji" });
    await write(ANA, { id, what: "I cooked lunch with Sol's farm." });
    expect(await status(ANA, id)).toMatchObject({ status: "waiting", reviewNote: null, reviewedBy: null, version: 3 });
  });

  it("isn't confirmed once its words have changed since they were read", async () => {
    const id = await write(ANA);
    const read = (await seenBy(STEWARD, id))!;
    await write(ANA, { id, what: "I built the whole village." });
    await expect((await as(STEWARD)).decide({ decision: "confirm", id, version: read.version })).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await status(ANA, id))!.status).toBe("waiting");
  });

  it("is decided once when two people press together, and undone only by whoever decided", async () => {
    const id = await write(ANA);
    const both = await Promise.allSettled([STEWARD, CURATOR].map(async (p) => (await as(p)).decide({ decision: "confirm", id, version: 1 })));
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const first = both[0]!.status === "fulfilled" ? STEWARD : CURATOR;
    const second = first === STEWARD ? CURATOR : STEWARD;
    await expect((await as(second)).decide({ decision: "undo", id, version: 2 })).rejects.toMatchObject({ code: "CONFLICT" });
    await (await as(first)).decide({ decision: "undo", id, version: 2 });
    expect(await status(ANA, id)).toMatchObject({ status: "waiting", reviewedBy: null, version: 3 });
  });

  it("stops at a sensible number waiting", async () => {
    const db = (await getDb())!;
    await db.insert(upContributions).values(Array.from({ length: UP_CONTRIBUTIONS_WAITING_MAX }, (_, i) => ({ userId: BUSY, name: "Busy Test", questSlug: QUEST, what: `Work ${i}`, doneOn: DAY })));
    await expect(write(BUSY)).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("waiting to be confirmed") });
  });

  it("goes with the passport, and what they confirmed for others stays without their name", async () => {
    const mine = await write(STEWARD);
    const id = await write(ANA);
    await (await as(STEWARD)).decide({ decision: "confirm", id, version: 1 });
    await (await caller(STEWARD)).upGame.deletePassport();
    expect(await status(STEWARD, mine)).toBeUndefined();
    expect(await status(ANA, id)).toMatchObject({ status: "confirmed", reviewedBy: null });
    // A note is the words of whoever wrote it, so it goes with them too.
    const sentBack = await write(ANA);
    await (await as(CURATOR)).decide({ decision: "send_back", id: sentBack, version: 1, note: "Which farm? Cora" });
    await (await caller(CURATOR)).upGame.deletePassport();
    expect(await status(ANA, sentBack)).toMatchObject({ status: "sent_back", reviewNote: null, reviewedBy: null });
    // And a confirmed one can still be taken away by the person whose words they are.
    await (await as(ANA)).remove({ id });
    expect((await (await as(ANA)).mine()).entries.map((e) => e.id)).toEqual([sentBack]);
  });
});
