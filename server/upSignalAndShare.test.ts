/**
 * Two promises that need the database: a second signal never wipes the note
 * already left on an Upgrade, and a shared link names the Upgrade it opens.
 * Runs against the SCRATCH database, never production.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { appRouter } from "./routers";
import { createContext } from "./_core/context";
import { getDb } from "./db";
import { upPassports, upSignals, upStarLedger, upUpgrades } from "../drizzle/schema";
import { upUpgradeShare } from "./lib/upUpgradeShare";

const skipIfNoDb = !process.env.DATABASE_URL;
const USER = 987_654_777;
const LIVE = "test-signal-note-live";
const GONE = "test-signal-note-retired";

async function caller() {
  const req = { cookies: {}, headers: {}, ip: "127.0.0.1" } as unknown as Request;
  const res = { cookie: vi.fn(), clearCookie: vi.fn() } as unknown as Response;
  const ctx = await createContext({ req, res } as unknown as Parameters<typeof createContext>[0]);
  (ctx as unknown as { user: unknown }).user = { id: USER, role: "user", name: "Test Gaian" };
  return appRouter.createCaller(ctx);
}

async function cleanup() {
  const db = (await getDb())!;
  for (const slug of [LIVE, GONE]) {
    const row = (await db.select({ id: upUpgrades.id }).from(upUpgrades).where(eq(upUpgrades.slug, slug)).limit(1))[0];
    if (row) await db.delete(upSignals).where(eq(upSignals.upgradeId, row.id));
    await db.delete(upUpgrades).where(eq(upUpgrades.slug, slug));
  }
  await db.delete(upStarLedger).where(eq(upStarLedger.userId, USER));
  await db.delete(upPassports).where(eq(upPassports.userId, USER));
}

describe.skipIf(skipIfNoDb)("signals and shared Upgrade links", () => {
  beforeAll(async () => {
    await cleanup();
    const db = (await getDb())!;
    await db.insert(upUpgrades).values([
      { slug: LIVE, title: "A test future", story: "It came true.", questSlugs: ["nutritious-food"], status: "curated" },
      { slug: GONE, title: "A withdrawn future", story: "It was taken down.", questSlugs: ["nutritious-food"], status: "retired" },
    ]);
  });
  afterAll(cleanup);

  it("keeps the note when the same person signals again without one", async () => {
    const db = (await getDb())!;
    const up = (await caller()).upGame;
    const note = async () => {
      const id = (await db.select({ id: upUpgrades.id }).from(upUpgrades).where(eq(upUpgrades.slug, LIVE)).limit(1))[0]!.id;
      const rows = await db.select({ note: upSignals.note }).from(upSignals).where(and(eq(upSignals.upgradeId, id), eq(upSignals.userId, USER)));
      expect(rows).toHaveLength(1);
      return rows[0]!.note;
    };
    await up.signal({ upgradeSlug: LIVE, note: "I run a school kitchen" });
    await up.signal({ upgradeSlug: LIVE });
    expect(await note()).toBe("I run a school kitchen");
    // Clearing it on purpose still works: the Upgrade's own form sends null.
    await up.signal({ upgradeSlug: LIVE, note: null });
    expect(await note()).toBeNull();
  });

  it("names a live Upgrade, and never a retired or unknown one", async () => {
    expect(await upUpgradeShare(`/upgrades/${LIVE}`)).toEqual({ title: "A test future", story: "It came true." });
    expect(await upUpgradeShare(`/upgrades/${GONE}`)).toBe("missing");
    expect(await upUpgradeShare("/upgrades/no-such-upgrade")).toBe("missing");
  });
});

describe("upUpgradeShare without a database question to ask", () => {
  it("leaves every other page alone", async () => {
    for (const p of ["/", "/quests/nutritious-food", "/upgrades", "/upgrades/", "/upgrades/a/b", "/upgrades/UPPER", "/upgrades/x%27--"]) {
      expect(await upUpgradeShare(p)).toBeNull();
    }
  });
});
