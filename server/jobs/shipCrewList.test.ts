/**
 * The crew list writes "told on this day" only when the letter went. That date
 * keeps the next one a fortnight away, so a letter that never left must not set it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName } from "drizzle-orm";

const sendEmail = vi.hoisted(() => vi.fn());
const world = vi.hoisted(() => ({
  signups: [] as Array<{ id: number; email: string; interests: string[]; unsubscribeToken: string }>,
  stamps: 0,
}));

vi.mock("../_core/email", () => ({ sendEmail: (...args: unknown[]) => sendEmail(...args) }));
vi.mock("../lib/jobLock", () => ({
  withJobLock: async (_job: string, work: (lock: { stillHeld: () => Promise<boolean> }) => Promise<unknown>) => ({
    ran: true,
    value: await work({ stillHeld: async () => true }),
  }),
}));
vi.mock("../db", () => {
  const read = (table: string) => {
    const node: Record<string, unknown> = {};
    node.where = () => node;
    node.limit = () => node;
    node.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve(table === "ship_crew_list_signups" ? world.signups : []).then(resolve, reject);
    return node;
  };
  return {
    getDb: async () => ({
      select: () => ({ from: (t: Parameters<typeof getTableName>[0]) => read(getTableName(t)) }),
      update: () => ({ set: () => ({ where: async () => { world.stamps += 1; } }) }),
    }),
  };
});

import { runShipCrewListJob } from "./shipCrewList";

const signup = (id: number) => ({ id, email: `sailor${id}@example.com`, interests: ["any_week"], unsubscribeToken: `t${id}` });

afterEach(() => { vi.useRealTimers(); });
beforeEach(() => {
  world.signups = [signup(1), signup(2)];
  world.stamps = 0;
  sendEmail.mockReset();
});

describe("the crew list's fortnight", () => {
  it("starts for the person whose letter was accepted, and not for the one whose letter failed", async () => {
    sendEmail
      .mockResolvedValueOnce({ id: null, status: "provider_error" })
      .mockResolvedValueOnce({ id: "re_2", status: "sent" });
    expect(await runShipCrewListJob()).toMatchObject({ notified: 1, scanned: 2 });
    expect(world.stamps).toBe(1);
  });

  it.each(["held", "rate_limited"] as const)("does not start for anyone when mail is %s, and the run stops there", async (status) => {
    sendEmail.mockResolvedValue({ id: null, status });
    expect(await runShipCrewListJob()).toMatchObject({ notified: 0, scanned: 2 });
    expect(world.stamps).toBe(0);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("starts for an address the provider will never take, and does not count it as told", async () => {
    sendEmail
      .mockResolvedValueOnce({ id: null, status: "provider_error", addressRefused: true })
      .mockResolvedValueOnce({ id: null, status: "provider_error" });
    expect(await runShipCrewListJob()).toMatchObject({ notified: 0, scanned: 2 });
    expect(world.stamps).toBe(1);
  });

  it("tries at most 50 letters in a run, even when none of them go", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    world.signups = Array.from({ length: 120 }, (_, i) => signup(i + 1));
    sendEmail.mockResolvedValue({ id: null, status: "provider_error" });
    const run = runShipCrewListJob();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await run).toMatchObject({ notified: 0, scanned: 120 });
    expect(sendEmail).toHaveBeenCalledTimes(50);
  });
});
