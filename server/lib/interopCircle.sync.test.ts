/**
 * Who waits for the Circle sync, and who does not.
 *
 * The reminder timer and the admin buttons force a run, which waits up to ten
 * seconds for its turn behind another server. The event lists, the Circle page
 * and the vote call the same function while someone is looking at the screen.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fakeLocks } from "../test-job-lock";

const getDb = vi.hoisted(() => vi.fn());
vi.mock("mysql2/promise", async () => ({ default: (await import("../test-job-lock")).fakeLockMysql }));
vi.mock("../db", () => ({ getDb, getSiteSetting: async () => null, setSiteSetting: async () => undefined }));
vi.mock("../_core/email", () => ({ APP_BASE_URL: "https://regencivics.earth", sendEmail: vi.fn() }));

import { syncInteropCircle } from "./interopCircle";

beforeEach(() => {
  fakeLocks.reset();
  getDb.mockReset().mockResolvedValue(null);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("answers a page load at once while a forced run waits its turn", async () => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
  fakeLocks.leaveUnanswered(/GET_LOCK/); // MySQL answers when the other server lets go
  let forced: unknown = "still waiting";
  let page: unknown = "still waiting";
  void syncInteropCircle({ force: true }).then((result) => { forced = result; });
  // Two minutes on, so it is the run in progress that answers, not the once a minute.
  void syncInteropCircle({ now: new Date(Date.now() + 120_000) }).then((result) => { page = result; });

  await vi.advanceTimersByTimeAsync(0);
  expect(page).toBeNull();
  expect(forced).toBe("still waiting");

  await vi.advanceTimersByTimeAsync(20_000);
  expect(forced).toBeNull();
});

it("runs for page loads once a minute, so a list is at most a minute behind the vote", async () => {
  const start = Date.now() + 60 * 60_000;
  const runsAt = async (ms: number) => {
    getDb.mockClear();
    await syncInteropCircle({ now: new Date(start + ms) });
    return getDb.mock.calls.length > 0;
  };
  expect(await runsAt(0)).toBe(true);
  expect(await runsAt(59_999)).toBe(false);
  expect(await runsAt(60_000)).toBe(true);
});
