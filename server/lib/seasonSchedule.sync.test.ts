/**
 * When the Season sync runs, and who waits for it.
 *
 * It carries the land projects' vote into the session rows, and writes to the
 * cohort when the time changes. The reminder timer forces a run, which waits up
 * to ten seconds for its turn behind another server. The Season Schedule and
 * the event lists call the same function while someone is looking at the screen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeLocks } from "../test-job-lock";

const h = vi.hoisted(() => ({
  rows: [] as unknown[],
  votes: [] as unknown[],
  paused: false,
  saved: new Map<string, string>(),
  moves: [] as { startTime: Date }[],
  getDb: vi.fn(),
}));
vi.mock("mysql2/promise", async () => ({ default: (await import("../test-job-lock")).fakeLockMysql }));
vi.mock("../db", () => ({
  getDb: h.getDb,
  getSiteSetting: async (key: string) => h.saved.get(key) ?? null,
  setSiteSetting: async (key: string, value: string) => { h.saved.set(key, value); },
}));
vi.mock("./siteSettings", () => ({
  getSiteSettings: async (keys: string[]) => new Map(keys.flatMap((k) => (h.saved.has(k) ? [[k, h.saved.get(k)!] as const] : []))),
}));
vi.mock("../_core/email", () => ({ APP_BASE_URL: "https://regencivics.earth", sendEmail: vi.fn() }));
vi.mock("./livePause", () => ({ isSeriesPaused: async (series: string) => series === "season2" && h.paused }));

import { activeSeasonPhase, syncSeasonSchedules } from "./seasonSchedule";

const answering = (result: unknown) => {
  const node: Record<string, unknown> = {};
  for (const m of ["from", "where", "orderBy", "limit"]) node[m] = () => node;
  node.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return node;
};
/** The session rows have a week and the votes have slots. Nobody has a reminder. */
const database = {
  select: (columns: object) => answering("week" in columns ? h.rows : "slots" in columns ? h.votes : []),
  update: () => ({ set: (row: { startTime: Date }) => ({ where: async () => { h.moves.push(row); } }) }),
};

const week = (n: number, start: string, status: string) => ({
  id: 100 + n,
  week: n,
  title: `Week ${n}`,
  startTime: new Date(start),
  endTime: new Date(Date.parse(start) + 2 * 3_600_000),
  status,
  manualOverride: 0,
});
const RAN = [
  "2026-09-26T18:00:00Z", "2026-10-07T17:00:00Z", "2026-10-14T17:00:00Z",
  "2026-10-21T17:00:00Z", "2026-10-28T17:00:00Z", "2026-11-04T18:00:00Z",
].map((start, i) => week(i + 1, start, "completed"));
const later = (status: string) =>
  Array.from({ length: 7 }, (_, i) => week(i + 7, new Date(Date.UTC(2026, 10, 11 + i * 7, 18)).toISOString(), status));

beforeEach(() => {
  fakeLocks.reset();
  h.rows = [];
  h.votes = [];
  h.paused = false;
  h.saved.clear();
  h.moves.length = 0;
  h.getDb.mockReset().mockResolvedValue(null);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("what the sync has to do", () => {
  const APPLIED = "season_schedule:season-2:applied";
  const run = async (day: string) => (await syncSeasonSchedules({ force: true, now: new Date(day) }))![0];

  beforeEach(() => {
    h.getDb.mockResolvedValue(database);
    // The Season met on Saturdays, and Wednesday has held the lead since.
    h.saved.set(APPLIED, JSON.stringify({ key: "sat", hourPT: 11 }));
    h.saved.set("season_schedule:season-2:decided", "2026-10-02T00:00:00.000Z");
    h.saved.set("season_schedule:season-2:leader", JSON.stringify({ slot: "wed", since: Date.parse("2026-11-05T18:00:00Z") }));
    h.votes = [{ slots: "wed", displayName: null, projectName: "Hill Farm", projectUrl: null, userId: null }];
  });

  it.each([
    ["during a pause", "2026-11-10T18:00:00Z", true],
    ["between dates", "2026-12-24T18:00:00Z", false],
    ["between dates, after the planned weeks have gone by", "2027-01-05T18:00:00Z", false],
  ])("%s, nothing: the time the vote picked waits to be applied", async (_when, day, paused) => {
    h.paused = paused;
    h.rows = [...RAN, ...later("cancelled")];
    expect(await run(day)).toMatchObject({ slot: { key: "wed" }, moved: 0, notified: 0 });
    expect(JSON.parse(h.saved.get(APPLIED)!)).toEqual({ key: "sat", hourPT: 11 });
  });

  it("with sessions ahead again, moves them to it", async () => {
    h.rows = [...RAN, week(8, "2026-11-21T19:00:00Z", "upcoming")];
    expect(await run("2026-11-10T18:00:00Z")).toMatchObject({ slot: { key: "wed" }, moved: 1 });
    expect(h.moves[0].startTime.toISOString()).toBe("2026-11-18T18:00:00.000Z");
    expect(JSON.parse(h.saved.get(APPLIED)!)).toEqual({ key: "wed", hourPT: 10 });
  });

  it("with a session dated after the planned weeks have gone by, follows the vote again", async () => {
    h.rows = [...RAN, week(7, "2027-01-20T18:00:00Z", "upcoming")];
    await run("2027-01-05T18:00:00Z");
    expect(JSON.parse(h.saved.get(APPLIED)!)).toEqual({ key: "wed", hourPT: 10 });
  });
});

describe("who waits", () => {
  it("answers a page load at once while a forced run waits its turn", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    fakeLocks.leaveUnanswered(/GET_LOCK/); // MySQL answers when the other server lets go
    let forced: unknown = "still waiting";
    let page: unknown = "still waiting";
    void syncSeasonSchedules({ force: true }).then((result) => { forced = result; });
    // Two minutes on, so it is the run in progress that answers, not the once a minute.
    void syncSeasonSchedules({ now: new Date(Date.now() + 120_000) }).then((result) => { page = result; });

    await vi.advanceTimersByTimeAsync(0);
    expect(page).toBeNull();
    expect(forced).toBe("still waiting");

    await vi.advanceTimersByTimeAsync(20_000);
    expect(forced).toEqual([]);
  });

  it("runs for page loads once a minute, so the page is at most a minute behind the vote", async () => {
    const start = Date.now() + 60 * 60_000;
    const runsAt = async (ms: number) => {
      h.getDb.mockClear();
      await syncSeasonSchedules({ now: new Date(start + ms) });
      return h.getDb.mock.calls.length > 0;
    };
    expect(await runsAt(0)).toBe(true);
    expect(await runsAt(59_999)).toBe(false);
    expect(await runsAt(60_000)).toBe(true);
  });
});

describe("activeSeasonPhase, for the letters", () => {
  it("reads the rows and the pause, never the planned dates", async () => {
    h.getDb.mockResolvedValue(database);
    h.rows = [...RAN, ...later("cancelled")];
    expect(await activeSeasonPhase(new Date("2027-01-05T18:00:00Z"))).toBe("between");
    h.paused = true;
    expect(await activeSeasonPhase(new Date("2027-01-05T18:00:00Z"))).toBe("paused");
  });

  it("is unknown when the database cannot be read, so the letter still goes", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await activeSeasonPhase()).toBe("unknown");
    h.getDb.mockRejectedValue(new Error("down"));
    expect(await activeSeasonPhase()).toBe("unknown");
  });
});
