/**
 * The Season Schedule's server side, through the real procedures with no
 * database behind them.
 *
 * Votes on the weekly time are taken while sessions are ahead and between
 * dates, when they pick the time the next ones will use. During a pause, and
 * once every week has run, the answer says why not.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ rows: [] as unknown[], paused: false, saved: [] as Record<string, unknown>[], sync: vi.fn() }));

vi.mock("./db", () => {
  const answering = (result: unknown) => {
    const node: Record<string, unknown> = {};
    for (const m of ["from", "where", "orderBy", "limit"]) node[m] = () => node;
    node.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
    return node;
  };
  const fake = {
    // The session rows have a start. No votes and no notes.
    select: (columns: object) => answering("startTime" in columns ? h.rows : []),
    insert: () => ({
      values: (row: Record<string, unknown>) => ({ onDuplicateKeyUpdate: async () => { h.saved.push(row); } }),
    }),
  };
  return { getDb: async () => fake, getSiteSetting: async () => null, setSiteSetting: async () => undefined };
});
vi.mock("./lib/livePause", () => ({ isSeriesPaused: async (series: string) => series === "season2" && h.paused }));
vi.mock("./lib/seasonSchedule", async (original) => ({
  ...(await original<typeof import("./lib/seasonSchedule")>()),
  syncSeasonSchedules: h.sync,
}));

const { seasonScheduleRouter } = await import("./routes/seasonSchedule");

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

const visitor = seasonScheduleRouter.createCaller({ user: null, authMethod: null, req: { headers: {}, socket: {} }, res: {} } as never);
const vote = (slots: ("tue" | "wed")[] = ["wed"]) => visitor.setSlots({ voterKey: "s0123456789", slots, projectName: "Hill Farm" });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T18:00:00Z") });
  h.rows = [...RAN, ...later("cancelled")];
  h.paused = false;
  h.saved.length = 0;
  h.sync.mockReset().mockResolvedValue(null);
});
afterEach(() => { vi.useRealTimers(); });

describe("voting on the weekly time", () => {
  // The last planned week is over on December 26. Seven weeks are still to come.
  it.each(["2026-12-24T18:00:00Z", "2027-01-05T18:00:00Z"])("is taken on %s, between dates", async (day) => {
    vi.setSystemTime(new Date(day));
    await expect(vote()).resolves.toEqual({ ok: true });
    expect(h.saved).toEqual([expect.objectContaining({ season: "Season 2", slots: "wed", projectName: "Hill Farm" })]);
  });

  it("is taken while sessions are ahead", async () => {
    vi.setSystemTime(new Date("2026-11-05T18:00:00Z"));
    h.rows = [...RAN, ...later("upcoming")];
    await expect(vote()).resolves.toEqual({ ok: true });
  });

  it("is taken before the first session", async () => {
    vi.setSystemTime(new Date("2026-09-20T18:00:00Z"));
    h.rows = [week(1, "2026-09-26T18:00:00Z", "upcoming"), ...later("upcoming")];
    await expect(vote()).resolves.toEqual({ ok: true });
  });

  it("waits while the calls are paused, and says so", async () => {
    h.paused = true;
    await expect(vote()).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Season Two is on pause, so there is no call time to vote on right now. The picks you saved before are kept.",
    });
    // Taking a hand down is a vote too: the picks stay as they were.
    await expect(vote([])).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(h.saved).toEqual([]);
  });

  it("is over once every week has run", async () => {
    h.rows = [...RAN, ...later("completed")];
    await expect(vote()).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Season Two has finished." });
    expect(h.saved).toEqual([]);
  });
});

describe("opening the Season Schedule", () => {
  it("shows the sessions while the sync it started is still writing to people", async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ now: new Date("2026-12-24T18:00:00Z") });
    h.sync.mockImplementation(() => new Promise(() => {}));
    let page: unknown = "still waiting";
    void visitor.state().then((state) => { page = state; });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(page).toMatchObject({ name: "Season Two", sessions: RAN.map((r) => expect.objectContaining({ week: r.week })) });
  });
});
