/**
 * The Circle and Season syncs email everyone signed up when a session time
 * moves. They run from the reminder timer on every server and from page loads,
 * so two servers can both read the old time, both move the sessions and both
 * write to the group. One at a time, and the second reads the new time.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeLocks } from "../test-job-lock";

const getDb = vi.hoisted(() => vi.fn());
vi.mock("mysql2/promise", async () => ({ default: (await import("../test-job-lock")).fakeLockMysql }));
vi.mock("../db", async (original) => ({ ...(await original<object>()), getDb }));

import { syncInteropCircle } from "./interopCircle";
import { syncSeasonSchedules } from "./seasonSchedule";

describe.each([
  ["interop-circle", syncInteropCircle, null],
  ["season-schedules", syncSeasonSchedules, []],
] as const)("%s", (lock, sync, nothing) => {
  beforeEach(() => {
    fakeLocks.reset();
    getDb.mockReset().mockResolvedValue(null);
  });

  it("stands aside while another server is syncing", async () => {
    fakeLocks.holdElsewhere(lock);
    expect(await sync({ force: true })).toEqual(nothing);
    expect(getDb).not.toHaveBeenCalled();
  });

  it("holds the lock while it syncs, and gives it back", async () => {
    let held = false;
    getDb.mockImplementation(async () => {
      held = fakeLocks.isHeld(lock);
      return null;
    });
    await sync({ force: true });
    expect(held).toBe(true);
    expect(fakeLocks.isHeld(lock)).toBe(false);
  });
});
