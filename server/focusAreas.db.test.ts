/**
 * Focus areas and the interests somebody writes by hand share one saved list
 * (shared/focusAreas.ts). Saving one, then the other, keeps both: the box used
 * to wipe the picks, and its page said "Profile updated" (2026-12-23). Needs a
 * local DATABASE_URL (server/test-db-guard.ts), so CI's integration job runs it.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { userProfiles, users } from "../drizzle/schema";
import { userProfilesRouter } from "./routes/auth";
import { playerProfilesRouter } from "./routes/players";

describe.skipIf(!process.env.DATABASE_URL)("interests and focus areas on a real database", () => {
  let user: typeof users.$inferSelect;
  const context = () => ({ user, authMethod: "legacy" as const, req: { protocol: "https", ip: "10.92.0.4", headers: {} } as never, res: {} as never });
  const profile = () => userProfilesRouter.createCaller(context());
  const player = () => playerProfilesRouter.createCaller(context());

  beforeAll(async () => {
    const db = (await getDb())!;
    const [made] = await db.insert(users).values({ openId: `focus-fixture-${Date.now()}`, name: "Focus fixture" });
    [user] = (await db.select().from(users).where(eq(users.id, made.insertId))) as [typeof user];
  });
  afterAll(async () => {
    const db = await getDb();
    if (!db || !user) return;
    await db.delete(userProfiles).where(eq(userProfiles.userId, user.id));
    await db.delete(users).where(eq(users.id, user.id));
  });

  it("keeps the picks when the interests are written after, and the words when the picks change", async () => {
    await player().updateFocusAreas({ focusAreas: ["water-systems"] });
    await profile().updateProfile({ questInterests: "beekeeping" });
    expect(await player().getFocusAreas()).toEqual(["water-systems"]);
    await player().updateFocusAreas({ focusAreas: ["education"] });
    expect((await profile().getMe())?.questInterests).toBe("beekeeping, Education");
  });

  it("leaves both alone when something else is saved", async () => {
    await profile().updateProfile({ location: "Coimbra" });
    expect((await profile().getMe())?.questInterests).toBe("beekeeping, Education");
  });
});
