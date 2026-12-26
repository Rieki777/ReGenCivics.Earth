/**
 * Joining a Quest, against a real database: once per person, counted and never
 * named, joined by a mission picked on its page, and gone with the passport.
 * Runs against the SCRATCH database, never production.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { eq, inArray } from "drizzle-orm";
import { appRouter } from "./routers";
import { createContext } from "./_core/context";
import { getDb } from "./db";
import { upPassports, upQuestJoins, upSignals, upStarLedger, upUpgrades } from "../drizzle/schema";

const skipIfNoDb = !process.env.DATABASE_URL;
const ANA = 987_654_801;
const BEN = 987_654_802;
const PEOPLE = [ANA, BEN];
const MISSION = "test-quest-join-mission";
const QUEST = "gender-harmony";
const OTHER = "ocean-stewardship";

async function caller(id: number | null) {
  const req = { cookies: {}, headers: {}, ip: "127.0.0.1" } as unknown as Request;
  const res = { cookie: vi.fn(), clearCookie: vi.fn() } as unknown as Response;
  const ctx = await createContext({ req, res } as unknown as Parameters<typeof createContext>[0]);
  (ctx as unknown as { user: unknown }).user = id === null ? null : { id, role: "user", name: "Test Gaian" };
  return appRouter.createCaller(ctx).upGame;
}

async function clearPeople() {
  const db = (await getDb())!;
  await db.delete(upQuestJoins).where(inArray(upQuestJoins.userId, PEOPLE));
  await db.delete(upSignals).where(inArray(upSignals.userId, PEOPLE));
  await db.delete(upStarLedger).where(inArray(upStarLedger.userId, PEOPLE));
  await db.delete(upPassports).where(inArray(upPassports.userId, PEOPLE));
}

describe.skipIf(skipIfNoDb)("joining a Quest", () => {
  /** Whoever else is in the scratch database. */
  let before = 0;
  const count = async () => ((await (await caller(null)).overview()).questJoins[QUEST] ?? 0) - before;
  const mine = async (id: number) => (await (await caller(id)).me()).quests.map((q) => q.slug).sort();

  beforeAll(async () => {
    await clearPeople();
    const db = (await getDb())!;
    await db.delete(upUpgrades).where(eq(upUpgrades.slug, MISSION));
    await db.insert(upUpgrades).values({ slug: MISSION, title: "A test future", story: "It came true.", questSlugs: [QUEST], status: "curated" });
    before = (await (await caller(null)).overview()).questJoins[QUEST] ?? 0;
  });
  beforeEach(clearPeople);
  afterAll(async () => {
    await clearPeople();
    await (await getDb())!.delete(upUpgrades).where(eq(upUpgrades.slug, MISSION));
  });

  it("needs a sign-in, and a Quest that exists", async () => {
    await expect((await caller(null)).joinQuest({ questSlug: QUEST })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect((await caller(null)).leaveQuest({ questSlug: QUEST })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect((await caller(ANA)).joinQuest({ questSlug: "no-such-quest" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("joins once however often it is pressed, makes the passport, and gives no Stars", async () => {
    const ana = await caller(ANA);
    await ana.joinQuest({ questSlug: QUEST });
    expect((await ana.joinQuest({ questSlug: QUEST })).joined - before).toBe(1);
    expect(await count()).toBe(1);
    const me = await ana.me();
    expect(me.quests.map((q) => q.slug)).toEqual([QUEST]);
    expect(me.passport).not.toBeNull();
    expect(me.stars.total).toBe(0);
  });

  it("tells everyone how many, and nobody who", async () => {
    await (await caller(ANA)).joinQuest({ questSlug: QUEST });
    await (await caller(BEN)).joinQuest({ questSlug: QUEST });
    const seen = await (await caller(null)).overview();
    expect((seen.questJoins[QUEST] ?? 0) - before).toBe(2);
    expect(JSON.stringify(seen)).not.toMatch(new RegExp(`${ANA}|${BEN}|Test Gaian`));
    // Someone else's Quests aren't in mine.
    expect(await mine(BEN)).toEqual([QUEST]);
    await (await caller(ANA)).joinQuest({ questSlug: OTHER });
    expect(await mine(BEN)).toEqual([QUEST]);
  });

  it("lets them leave, and only them", async () => {
    await (await caller(ANA)).joinQuest({ questSlug: QUEST });
    await (await caller(BEN)).joinQuest({ questSlug: QUEST });
    expect((await (await caller(ANA)).leaveQuest({ questSlug: QUEST })).joined - before).toBe(1);
    expect(await mine(ANA)).toEqual([]);
    expect(await mine(BEN)).toEqual([QUEST]);
  });

  it("joins the Quest with a mission picked on its page, and says so once", async () => {
    const ana = await caller(ANA);
    expect(await ana.signal({ upgradeSlug: MISSION, questSlug: QUEST })).toMatchObject({ joinedQuest: true });
    expect(await ana.signal({ upgradeSlug: MISSION, questSlug: QUEST })).toMatchObject({ joinedQuest: false });
    expect(await mine(ANA)).toEqual([QUEST]);
    // Taking the mission back leaves the Quest joined, and leaving the Quest keeps the mission.
    await ana.unsignal({ upgradeSlug: MISSION });
    expect(await mine(ANA)).toEqual([QUEST]);
    await ana.signal({ upgradeSlug: MISSION });
    await ana.leaveQuest({ questSlug: QUEST });
    expect((await ana.me()).signals.map((s) => s.slug)).toEqual([MISSION]);
  });

  it("joins no Quest from elsewhere, nor one the mission isn't in", async () => {
    const ana = await caller(ANA);
    expect(await ana.signal({ upgradeSlug: MISSION })).toMatchObject({ joinedQuest: false });
    expect(await ana.signal({ upgradeSlug: MISSION, questSlug: OTHER })).toMatchObject({ joinedQuest: false });
    expect(await mine(ANA)).toEqual([]);
    expect((await ana.me()).signals).toHaveLength(1);
  });

  it("goes with the passport", async () => {
    await (await caller(ANA)).joinQuest({ questSlug: QUEST });
    await (await caller(BEN)).joinQuest({ questSlug: QUEST });
    await (await caller(ANA)).deletePassport();
    expect(await count()).toBe(1);
    expect(await mine(ANA)).toEqual([]);
  });
});
