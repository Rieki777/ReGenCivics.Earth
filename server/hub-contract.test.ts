// The contract version and its documented history must not drift apart. The
// number is what a village keys its wording on; the table is what a person
// reads to learn what the number means. If someone bumps one without the other,
// this is the test that notices.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { HUB_CONTRACT } from "../shared/hubContract";
import { metaRouter } from "./routes/meta";

const doc = readFileSync("docs/CROWDPOOL_HUB_CONTRACT.md", "utf8");

describe("hub contract version", () => {
  it("is a map of positive integers", () => {
    for (const [surface, version] of Object.entries(HUB_CONTRACT)) {
      expect(Number.isInteger(version), `${surface} must be an integer`).toBe(true);
      expect(version, `${surface} must be at least 1`).toBeGreaterThanOrEqual(1);
    }
  });

  it("has every current crowdpool version explained in the contract doc", () => {
    // The history table in section 6 has one row per version, `| 2 | ...`.
    for (let v = 1; v <= HUB_CONTRACT.crowdpool; v++) {
      expect(doc, `docs/CROWDPOOL_HUB_CONTRACT.md must carry a row for crowdpool version ${v}`)
        .toMatch(new RegExp(`^\\| ${v} \\|`, "m"));
    }
    // And no row promises a version the code does not serve yet.
    expect(doc).not.toMatch(new RegExp(`^\\| ${HUB_CONTRACT.crowdpool + 1} \\|`, "m"));
  });

  it("documents the need's capacityUnit field (version 3)", () => {
    expect(HUB_CONTRACT.crowdpool).toBeGreaterThanOrEqual(3);
    expect(doc).toMatch(/capacityUnit/);
    expect(doc).toMatch(/^\| 3 \|.*hours_per_week/m);
  });

  it("documents give or lend, the need window and verified routes (version 4)", () => {
    expect(HUB_CONTRACT.crowdpool).toBeGreaterThanOrEqual(4);
    expect(doc).toMatch(/^\| 4 \|.*acceptsLoan/m);
    for (const field of ["neededFrom", "neededUntil", "acceptsGift", "acceptsLoan", "workMode"]) {
      expect(doc, `the stable need fields must list ${field}`).toContain(field);
    }
    expect(doc).toMatch(/New needs never use kind `loan`/);
  });

  it("records every meaning version 4 changed, the offer value included", () => {
    const row = doc.split("\n").find((l) => l.startsWith("| 4 |")) ?? "";
    // An offer on a need now carries the need's own value, set by the server
    // (server/give-lend.test.ts pins it); villages read it through getActivity.
    expect(row).toMatch(/per-slot value times the slots as `estimatedValue`/);
    expect(row).toMatch(/freeform offer keeps the contributor's own figure/);
    expect(row).toMatch(/`gosteward`\) rows show only while ReGen Civics has loan routes switched on/);
  });

  it("documents the close date: closed, completed on its own, closedAt and closeOutcome (version 5)", () => {
    expect(HUB_CONTRACT.crowdpool).toBeGreaterThanOrEqual(5);
    expect(doc).toMatch(/^\| 5 \|.*closed/m);
    const row = doc.split("\n").find((l) => l.startsWith("| 5 |")) ?? "";
    expect(row).toMatch(/moves to `completed` on its own/);
    expect(row).toMatch(/`closedAt`/);
    expect(row).toMatch(/`closeOutcome` \(`complete`, `did_not_complete`, or null/);
    expect(row).toMatch(/accepted offers that had not started move to `released`/);
    // The published statuses list reads closed too.
    expect(doc).toMatch(/`active`, `funded`, `completed`, `closed` and `cancelled`/);
  });

  it("says which village share document it reads (crowdpoolShare, ADR-87), and reads exactly that version", async () => {
    const { SHARE_DOC_VERSION } = await import("../shared/villageShare");
    // A village serves a new document version only once this number says the hub reads it.
    expect(HUB_CONTRACT.crowdpoolShare).toBe(SHARE_DOC_VERSION);
    const section = doc.slice(doc.indexOf("## 11. The other direction"));
    expect(section.length, "docs/CROWDPOOL_HUB_CONTRACT.md must carry section 11").toBeGreaterThan(100);
    expect(section).toMatch(/share-contract\.md/);
    expect(section).toMatch(/\*\*crowdpoolShare\*\*/);
    for (let v = 1; v <= HUB_CONTRACT.crowdpoolShare; v++) {
      expect(section, `section 11 must carry a row for crowdpoolShare version ${v}`).toMatch(new RegExp(`^\\| ${v} \\|`, "m"));
    }
    expect(section).not.toMatch(new RegExp(`^\\| ${HUB_CONTRACT.crowdpoolShare + 1} \\|`, "m"));
  });

  it("serves the constant, with or without an input object", async () => {
    const caller = metaRouter.createCaller({} as never);
    expect(await caller.contract()).toEqual(HUB_CONTRACT);
    expect(await caller.contract({})).toEqual(HUB_CONTRACT);
  });
});

describe("a closed campaign on the village reads (version 5)", () => {
  const skipIfNoDb = !process.env.DATABASE_URL;

  it.skipIf(skipIfNoDb)("getById and list carry status closed, closedAt and closeOutcome", async () => {
    const { adminCaller, anonCaller, cleanupFixtureApplications } = await import("./test-fixtures/crowdpool");
    const { getDb } = await import("./db");
    const { campaigns, campaignItems } = await import("../drizzle/schema");
    const { eq, sql } = await import("drizzle-orm");
    const admin = adminCaller();
    const { id } = await admin.campaigns.create({
      title: "Test Contract Closed",
      description: "Contract fixture",
      projectName: "Test Contract Closed",
      financialTarget: 0,
      items: [{ category: "resource", resourceName: "Seed", resourceDescription: "Seed", estimatedValue: 1000 }],
    });
    const database = await getDb();
    try {
      await admin.campaigns.updateStatus({ id, status: "active" });
      // What the close job writes at the close date (server/lib/campaign-close.ts).
      await database!.execute(sql`
        UPDATE campaigns SET status = 'closed', closedAt = NOW(), closeOutcome = 'did_not_complete', closeNoticedAt = NOW()
        WHERE id = ${id}
      `);
      const view = await anonCaller().campaigns.getById({ id });
      expect(view).toMatchObject({ id, status: "closed", closeOutcome: "did_not_complete" });
      expect(view!.closedAt).toBeInstanceOf(Date);
      const listed = (await anonCaller().campaigns.list()).find((c) => c.id === id);
      expect(listed).toMatchObject({ status: "closed", closeOutcome: "did_not_complete" });
      expect(listed!.closedAt).toBeInstanceOf(Date);
    } finally {
      await database!.delete(campaignItems).where(eq(campaignItems.campaignId, id));
      await database!.delete(campaigns).where(eq(campaigns.id, id));
      await cleanupFixtureApplications();
    }
  }, 30_000);
});

describe("capacityUnit rides out on the village reads", () => {
  const skipIfNoDb = !process.env.DATABASE_URL;
  // The first test pays for importing the whole router (appRouter via the
  // fixtures), which can pass 5 seconds when other suites load in parallel.
  const DB_TEST_TIMEOUT = 30_000;

  it.skipIf(skipIfNoDb)("getItems and getById carry capacityUnit on a role need", async () => {
    const { adminCaller, anonCaller, cleanupFixtureApplications } = await import("./test-fixtures/crowdpool");
    const { getDb } = await import("./db");
    const { campaigns, campaignItems } = await import("../drizzle/schema");
    const { eq } = await import("drizzle-orm");
    const admin = adminCaller();
    const { id } = await admin.campaigns.create({
      title: "Test Contract Role",
      description: "Contract fixture",
      projectName: "Test Contract Role",
      financialTarget: 0,
      items: [{ category: "role", kind: "role", roleTitle: "Grower", hoursPerWeek: 40, estimatedValue: 8000 }],
    });
    try {
      await admin.campaigns.updateStatus({ id, status: "active" });
      const items = await anonCaller().campaigns.getItems({ campaignId: id });
      expect(items[0]).toMatchObject({ kind: "role", capacityUnit: "hours_per_week", quantityWanted: 40 });
      const view = await anonCaller().campaigns.getById({ id });
      expect(view!.items[0].capacityUnit).toBe("hours_per_week");
    } finally {
      const database = await getDb();
      await database!.delete(campaignItems).where(eq(campaignItems.campaignId, id));
      await database!.delete(campaigns).where(eq(campaigns.id, id));
      await cleanupFixtureApplications();
    }
  }, DB_TEST_TIMEOUT);

  it.skipIf(skipIfNoDb)("getItems carries the five version 4 fields on a thing need", async () => {
    const { adminCaller, anonCaller, cleanupFixtureApplications } = await import("./test-fixtures/crowdpool");
    const { getDb } = await import("./db");
    const { campaigns, campaignItems } = await import("../drizzle/schema");
    const { eq } = await import("drizzle-orm");
    const admin = adminCaller();
    const { id } = await admin.campaigns.create({
      title: "Test Contract Thing",
      description: "Contract fixture",
      projectName: "Test Contract Thing",
      financialTarget: 0,
      items: [{ category: "equipment", kind: "item", equipmentName: "Test trailer", estimatedValue: 3000 }],
    });
    try {
      await admin.campaigns.updateStatus({ id, status: "active" });
      const [need] = await anonCaller().campaigns.getItems({ campaignId: id });
      expect(need).toMatchObject({
        kind: "item",
        neededFrom: null,
        neededUntil: null,
        acceptsGift: 1,
        acceptsLoan: 0,
        workMode: null,
      });
      // Dates come back as YYYY-MM-DD strings, never shifted by a timezone.
      const database = await getDb();
      await database!.update(campaignItems)
        .set({ neededFrom: "2027-03-01", neededUntil: "2027-06-30", acceptsLoan: 1 })
        .where(eq(campaignItems.id, need.id));
      const [again] = await anonCaller().campaigns.getItems({ campaignId: id });
      expect(again).toMatchObject({ neededFrom: "2027-03-01", neededUntil: "2027-06-30", acceptsLoan: 1 });
      const view = await anonCaller().campaigns.getById({ id });
      expect(view!.items[0]).toMatchObject({ neededFrom: "2027-03-01", acceptsLoan: 1 });
    } finally {
      const database = await getDb();
      await database!.delete(campaignItems).where(eq(campaignItems.campaignId, id));
      await database!.delete(campaigns).where(eq(campaigns.id, id));
      await cleanupFixtureApplications();
    }
  }, DB_TEST_TIMEOUT);
});
