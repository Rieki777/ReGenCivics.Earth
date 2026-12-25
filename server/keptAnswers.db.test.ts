/**
 * What the two application forms rely on, on a real database: one application
 * for one account however many first saves arrive together, a save that writes
 * only what it brings, and an answer that can be taken back (2026-12-24). Runs
 * only with a local DATABASE_URL (server/test-db-guard.ts), in CI's
 * integration job.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { allianceApplications, applications, users } from "../drizzle/schema";
import { allianceApplicationsRouter } from "./routes/allianceApplications";
import { applicationsRouter } from "./routes/applications";

const STAMP = `kept-${Date.now()}`;

describe.skipIf(!process.env.DATABASE_URL)("answers that are kept", () => {
  let person: typeof users.$inferSelect;
  const context = () => ({ user: person, authMethod: "legacy" as const, req: { protocol: "https", ip: "10.92.0.3", headers: {} } as never, res: {} as never });
  const partner = () => allianceApplicationsRouter.createCaller(context());
  const steward = () => applicationsRouter.createCaller(context());
  const db = async () => (await getDb())!;

  beforeAll(async () => {
    const [made] = await (await db()).insert(users).values({ openId: STAMP, name: "Aiko", email: `${STAMP}@example.com` });
    [person] = await (await db()).select().from(users).where(eq(users.id, made.insertId)) as [typeof person];
  });
  afterAll(async () => {
    const d = await db();
    await d.delete(allianceApplications).where(eq(allianceApplications.userId, person.id));
    await d.delete(applications).where(eq(applications.userId, person.id));
    await d.delete(users).where(eq(users.id, person.id));
  });

  it("three first saves that arrive together make one application, with all their answers", async () => {
    await Promise.all([
      partner().save({ organizationName: "Seed Commons" }),
      partner().save({ location: "Kyoto" }),
      partner().save({ supportDescription: "We teach soil." }),
    ]);
    const rows = await (await db()).select().from(allianceApplications).where(eq(allianceApplications.userId, person.id));
    expect(rows).toEqual([expect.objectContaining({ organizationName: "Seed Commons", location: "Kyoto", supportDescription: "We teach soil.", status: "draft", contactName: "Aiko" })]);
  });

  it("a land project's answers can be taken back, and the rest stays", async () => {
    const { id } = await steward().create({ projectName: "Quinta do Vale", projectType: "mature", location: "Coimbra" });
    await steward().update({ id, data: { vision: "A farm.", additionalNotes: "Call Ana.", currentPeopleCount: 6, meetingFrequency: "weekly", latitude: 40.2, longitude: -8.4 } });
    const after = await steward().update({ id, data: { additionalNotes: "", currentPeopleCount: null, meetingFrequency: null, latitude: null, longitude: null } });
    expect(after).toMatchObject({ projectName: "Quinta do Vale", vision: "A farm.", additionalNotes: "", currentPeopleCount: null, meetingFrequency: null, latitude: null, longitude: null });
    expect(new Date(after.updatedAt).getTime()).toBeGreaterThan(0);
  });
});
