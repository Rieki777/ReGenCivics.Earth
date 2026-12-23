/**
 * The event lists and the two votes that set session times.
 *
 * A list waits for the syncs it starts, so the first page load after a vote
 * moves a session shows the new time. It does not wait for long: a sync that
 * moves a session goes on to write to everyone signed up for it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const OLD_TIME = new Date("2030-01-08T18:00:00Z");
const NEW_TIME = new Date("2030-01-10T18:00:00Z");
const h = vi.hoisted(() => ({ startTime: new Date(0), circle: vi.fn(), season: vi.fn() }));

/** One session, read at whatever time it has when the question is asked. */
function answer(cols?: Record<string, unknown>) {
  const node: Record<string, unknown> = {};
  for (const m of ["from", "where", "orderBy", "limit"]) node[m] = () => node;
  node.then = (ok: (rows: unknown) => unknown, no: (err: unknown) => unknown) =>
    Promise.resolve(cols ? [{ count: 1 }] : [{ id: 1, title: "Circle", status: "upcoming", startTime: h.startTime }]).then(ok, no);
  return node;
}
vi.mock("./db", async (original) => ({
  ...(await original<object>()),
  getDb: async () => ({ select: (cols?: Record<string, unknown>) => answer(cols) }),
}));
vi.mock("./lib/syncCatalogEvents", () => ({ syncCatalogEvents: async () => ({ updated: 0, inserted: 0 }) }));
vi.mock("./lib/eventStatusSweep", () => ({ sweepEventStatuses: async () => undefined }));
vi.mock("./lib/interopCircle", async (original) => ({ ...(await original<object>()), syncInteropCircle: h.circle }));
vi.mock("./lib/seasonSchedule", async (original) => ({ ...(await original<object>()), syncSeasonSchedules: h.season }));

import { eventsRouter } from "./routes/events";

const caller = eventsRouter.createCaller({
  user: null, authMethod: null, req: { protocol: "https", ip: "10.94.0.1", headers: {} } as never, res: {} as never,
});
const lists: Array<[string, () => Promise<Array<{ startTime: Date }>>]> = [
  ["events.list", () => caller.list()],
  ["events.getBySeason", () => caller.getBySeason({ season: "Interop Circle" })],
];

describe.each(lists)("%s", (_name, list) => {
  beforeEach(() => {
    h.startTime = OLD_TIME;
    h.circle.mockReset().mockResolvedValue(null);
    h.season.mockReset().mockResolvedValue([]);
    vi.useFakeTimers();
  });
  afterEach(() => { vi.useRealTimers(); });

  /** The session's time on the page, or null when the list has not answered within `ms`. */
  async function shownWithin(ms: number): Promise<Date | null> {
    let shown: Date | null = null;
    void list().then((rows) => { shown = rows[0]!.startTime; });
    await vi.advanceTimersByTimeAsync(ms);
    return shown;
  }
  const after = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it("shows the new time on the first load after a vote moves the session", async () => {
    h.circle.mockImplementation(async () => { await after(300); h.startTime = NEW_TIME; });
    expect(await shownWithin(1_000)).toEqual(NEW_TIME);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([["the Circle", h.circle], ["a Season", h.season]])(
    "answers while the sync for %s is still writing to people",
    async (_who, sync) => {
      sync.mockImplementation(async () => {
        await after(300);
        h.startTime = NEW_TIME;
        await after(5 * 60_000);
      });
      expect(await shownWithin(2_000)).toEqual(NEW_TIME);
      expect(h.circle).toHaveBeenCalledTimes(1);
      expect(h.season).toHaveBeenCalledTimes(1);
    },
  );
});
