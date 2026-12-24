/**
 * What the catalogue sync writes, on rows that are missing, changed, edited by
 * hand and paused.
 *
 * It used to read each date on its own, about 25 questions in a row. It now
 * reads them together. Everything here except the count of reads passed on the
 * old code too, so what it writes did not change.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("mysql2/promise", async () => ({ default: (await import("../test-stand-in-db")).standInMysql }));
vi.mock("../_core/googlecal", () => ({ removeSeriesFromGoogleCalendar: async () => undefined }));

import { eq } from "drizzle-orm";
import { countRounds, resetStandIn, standInDb } from "../test-stand-in-db";
import { eventAutoReminders, events, siteSettings } from "../../drizzle/schema";
import { SEASON2_CURRICULUM, episodeTitle } from "@shared/season2Curriculum";
import { OPEN_ACCESS_TITLE, SEASON2_EPISODE_DATES, catalogOpenAccessRows, sessionEndUtc, sessionStartUtc } from "@shared/sessionClock";
import { openAccessDescription } from "@shared/openAccess";
import { LIVE_PAUSE_SETTING, parseLivePause } from "@shared/livePause";
import { syncCatalogEvents } from "./syncCatalogEvents";

const NOW = new Date("2026-10-20T20:00:00Z");
const CATALOG = catalogOpenAccessRows();
type NewEvent = typeof events.$inferInsert;

const put = (rows: NewEvent[]) => standInDb().insert(events).values(rows);
const all = () => standInDb().select().from(events).orderBy(events.id);

const openAccess = (i: number, over: Partial<NewEvent> = {}): NewEvent => ({
  title: OPEN_ACCESS_TITLE, description: openAccessDescription(CATALOG[i]!.date), type: "open", season: "Open", status: "upcoming",
  startTime: CATALOG[i]!.startTime, endTime: CATALOG[i]!.endTime, timezone: CATALOG[i]!.timezone, ...over,
});
const episode = (i: number, over: Partial<NewEvent> = {}): NewEvent => ({
  title: episodeTitle(SEASON2_CURRICULUM[i]!), description: SEASON2_CURRICULUM[i]!.description, type: "episode", season: "Season 2",
  episodeNumber: SEASON2_CURRICULUM[i]!.week, startTime: sessionStartUtc(SEASON2_EPISODE_DATES[i]!),
  endTime: sessionEndUtc(SEASON2_EPISODE_DATES[i]!), timezone: "PDT", status: "upcoming", ...over,
});
const everything = () => [...CATALOG.map((_, i) => openAccess(i)), ...SEASON2_CURRICULUM.map((_, i) => episode(i))];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  resetStandIn();
});
afterEach(() => { vi.useRealTimers(); });

describe("syncCatalogEvents", () => {
  it("adds every Open Access date that has no row, and no weeks: the seed and the admin make those", async () => {
    expect(await syncCatalogEvents()).toEqual({ updated: 0, inserted: CATALOG.length });
    expect((await all()).map((r) => ({ ...r, id: 0, createdAt: 0, updatedAt: 0 }))).toEqual(
      CATALOG.map((_, i) => expect.objectContaining({ ...openAccess(i), manualOverride: 0, episodeNumber: null, reminderSent: 0 })),
    );
    expect(await syncCatalogEvents()).toEqual({ updated: 0, inserted: 0 });
  });

  it("puts back a changed time, title, words or time zone, and nothing else on the row", async () => {
    const moved = new Date(CATALOG[8]!.startTime.getTime() - 5 * 3_600_000); // the old 1pm Eastern stamp
    await put([
      openAccess(8, { startTime: moved, zoomUrl: "https://zoom.example/kept", maxAttendees: 40 }),
      openAccess(9, { title: "open access with an old name" }),
      openAccess(10, { description: "Old words" }),
      openAccess(11, { timezone: "UTC", endTime: null }),
      episode(6, { title: "Week 7: an old name" }),
      episode(7, { description: "Old words" }),
      // Its time follows the vote, never this file.
      episode(8, { startTime: new Date("2026-11-18T18:00:00Z") }),
    ]);
    expect(await syncCatalogEvents()).toEqual({ updated: 6, inserted: 8 });
    const rows = await all();
    expect(rows.slice(0, 7)).toEqual([
      expect.objectContaining({ ...openAccess(8), zoomUrl: "https://zoom.example/kept", maxAttendees: 40 }),
      expect.objectContaining(openAccess(9)),
      expect.objectContaining(openAccess(10)),
      expect.objectContaining(openAccess(11)),
      expect.objectContaining(episode(6)),
      expect.objectContaining(episode(7)),
      expect.objectContaining(episode(8, { startTime: new Date("2026-11-18T18:00:00Z") })),
    ]);
  });

  it("moves a session still on its published date off the Season's Saturday", async () => {
    const clash = CATALOG.findIndex((r) => r.date !== r.publishedDate);
    await put([openAccess(clash, { startTime: sessionStartUtc(CATALOG[clash]!.publishedDate) })]);
    expect(await syncCatalogEvents()).toEqual({ updated: 1, inserted: CATALOG.length - 1 });
    expect((await all())[0]).toMatchObject(openAccess(clash));
  });

  it("leaves a row an admin edited alone, and doesn't add a second one beside it", async () => {
    const mine = [
      openAccess(8, { title: "Open Access, with a guest", description: "By hand", manualOverride: 1 }),
      episode(6, { title: "Week 7, by hand", description: "By hand", manualOverride: 1 }),
    ];
    await put(mine);
    expect(await syncCatalogEvents()).toEqual({ updated: 0, inserted: CATALOG.length - 1 });
    expect((await all()).slice(0, 2)).toEqual(mine.map((r) => expect.objectContaining(r)));
  });

  it("only touches the first of two rows on one date or one week", async () => {
    await put([openAccess(8), openAccess(8, { title: "Open Access, a second one" }), episode(6), episode(6, { title: "Week 7 again" })]);
    expect(await syncCatalogEvents()).toEqual({ updated: 0, inserted: CATALOG.length - 1 });
    expect((await all()).slice(0, 4).map((r) => r.title)).toEqual([
      OPEN_ACCESS_TITLE, "Open Access, a second one", episodeTitle(SEASON2_CURRICULUM[6]!), "Week 7 again",
    ]);
  });

  it("ignores rows that only look like the catalogue's", async () => {
    const others = [openAccess(8, { type: "special" }), openAccess(8, { title: "Another open call" }), episode(6, { season: "Season 1", title: "Old" })];
    await put(others);
    expect(await syncCatalogEvents()).toEqual({ updated: 0, inserted: CATALOG.length });
    expect((await all()).slice(0, 3)).toEqual(others.map((r) => expect.objectContaining(r)));
  });

  it("while a series is paused, cancels what it just added and remembers it", async () => {
    const db = standInDb();
    const rows = everything();
    await put([...rows.slice(0, 9), ...rows.slice(12)]); // the last three Open Access dates are missing
    const january = (await all())[8]!;
    await db.insert(eventAutoReminders).values({ eventId: january.id, enabled: 1, audienceMode: "open_access", offsetsJson: [60] });
    await db.insert(siteSettings).values({ key: LIVE_PAUSE_SETTING.open_access, value: JSON.stringify({ pausedAt: "2026-10-01T00:00:00.000Z", cancelledIds: [900] }) });

    const ahead = CATALOG.filter((r) => r.startTime > NOW).length;
    expect(await syncCatalogEvents()).toEqual({ updated: ahead, inserted: 3 });
    const after = await all();
    const open = after.filter((r) => r.type === "open");
    expect(open.filter((r) => r.startTime > NOW).map((r) => r.status)).toEqual(Array(ahead).fill("cancelled"));
    expect(open.filter((r) => r.startTime <= NOW).every((r) => r.status === "upcoming")).toBe(true);
    expect(after.filter((r) => r.type === "episode").every((r) => r.status === "upcoming")).toBe(true);
    expect((await db.select().from(eventAutoReminders)).map((r) => r.enabled)).toEqual([0]);
    const [saved] = await db.select().from(siteSettings).where(eq(siteSettings.key, LIVE_PAUSE_SETTING.open_access));
    expect(parseLivePause(saved!.value)!.cancelledIds).toEqual([900, ...open.filter((r) => r.startTime > NOW).map((r) => r.id)]);

    expect(await syncCatalogEvents()).toEqual({ updated: 0, inserted: 0 });
  });

  it("with nothing to change, asks for the rows once and then about the two pauses", async () => {
    await put(everything());
    const { value, rounds, questions } = await countRounds(syncCatalogEvents);
    expect(value).toEqual({ updated: 0, inserted: 0 });
    expect(questions.filter((q) => /from `events`/.test(q)).length).toBeLessThanOrEqual(2);
    expect(rounds).toBeLessThanOrEqual(3);
  });

  it("asked twice at once, adds each date once", async () => {
    const both = await Promise.all([syncCatalogEvents(), syncCatalogEvents()]);
    expect(both.map((r) => r.inserted)).toEqual([CATALOG.length, 0]);
    expect(await all()).toHaveLength(CATALOG.length);
  });
});

describe("catalog used by event sync", () => {
  it("gives the auto-create path the same April 2027 instant as the public calendar", () => {
    const april = catalogOpenAccessRows().find((r) => r.publishedDate === "2027-04-06");
    expect(april?.startTime.toISOString()).toBe("2027-04-06T18:00:00.000Z");
    expect(april?.timezone).toMatch(/PDT|GMT-7/);
  });
});
