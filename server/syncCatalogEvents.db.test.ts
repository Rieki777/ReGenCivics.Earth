/**
 * The catalogue sync matches sessions by the day the database says they are on.
 * On real MySQL that day has to arrive as "YYYY-MM-DD", or every run would add
 * every Open Access date again. The rest is in server/lib/syncCatalogEvents.test.ts.
 */
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { events } from "../drizzle/schema";
import { getDb } from "./db";
import { openAccessSessions } from "./lib/syncCatalogEvents";

const TITLE = "Open Access day test";

describe.skipIf(!process.env.DATABASE_URL)("openAccessSessions", () => {
  afterAll(async () => { await (await getDb())!.delete(events).where(eq(events.title, TITLE)); });

  it("says which day each session is on", async () => {
    const db = (await getDb())!;
    await db.insert(events).values({ title: TITLE, type: "special", startTime: new Date("2031-01-07T19:00:00Z") });
    await db.insert(events).values({ title: TITLE, type: "open", startTime: new Date("2031-01-07T19:00:00Z") });
    const mine = (await openAccessSessions(db)).filter((r) => r.title === TITLE);
    expect(mine).toEqual([expect.objectContaining({ day: "2031-01-07", startTime: new Date("2031-01-07T19:00:00Z") })]);
  });
});
