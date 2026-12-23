import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeLocks } from "../test-job-lock";

vi.mock("mysql2/promise", async () => ({ default: (await import("../test-job-lock")).fakeLockMysql }));

import { withJobLock } from "./jobLock";

const JOB = "test-job";

describe("withJobLock", () => {
  const url = process.env.DATABASE_URL;
  beforeEach(() => {
    fakeLocks.reset();
    process.env.DATABASE_URL = "mysql://nobody@127.0.0.1:1/none";
  });
  afterEach(() => {
    vi.useRealTimers();
    if (url === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = url;
  });

  it("runs the work once when two runs overlap, and the other never starts", async () => {
    const work = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 10));
      return "done";
    });
    const runs = await Promise.all([withJobLock(JOB, work), withJobLock(JOB, work)]);
    expect(work).toHaveBeenCalledTimes(1);
    expect(runs).toContainEqual({ ran: true, value: "done" });
    expect(runs).toContainEqual({ ran: false, reason: "busy" });
  });

  it("lets different jobs run side by side", async () => {
    const inner = await withJobLock(JOB, () => withJobLock("other-job", async () => "both"));
    expect(inner).toEqual({ ran: true, value: { ran: true, value: "both" } });
  });

  it("frees the lock and its connection after the work, and after a throw", async () => {
    await withJobLock(JOB, async () => "ok");
    await expect(withJobLock(JOB, async () => { throw new Error("provider fell over"); })).rejects.toThrow("provider fell over");
    expect(fakeLocks.isHeld(JOB)).toBe(false);
    expect(fakeLocks.openSessions()).toBe(0);
    expect(await withJobLock(JOB, async () => "again")).toEqual({ ran: true, value: "again" });
  });

  it("never runs the work while the database is down or not set", async () => {
    const work = vi.fn(async () => "sent");
    fakeLocks.setDown(true);
    expect(await withJobLock(JOB, work)).toEqual({ ran: false, reason: "unavailable" });
    fakeLocks.setDown(false);
    delete process.env.DATABASE_URL;
    expect(await withJobLock(JOB, work)).toEqual({ ran: false, reason: "unavailable" });
    expect(work).not.toHaveBeenCalled();
  });

  it("says so when the lock is gone, and does not take it back", async () => {
    const answers: boolean[] = [];
    await withJobLock(JOB, async (lock) => {
      answers.push(await lock.stillHeld());
      fakeLocks.dropHolder(JOB);
      answers.push(await lock.stillHeld());
      answers.push(await lock.stillHeld());
    });
    expect(answers).toEqual([true, false, false]);
  });

  it("leaves another server's lock alone when its own was lost", async () => {
    await withJobLock(JOB, async () => {
      fakeLocks.dropHolder(JOB);
      fakeLocks.holdElsewhere(JOB);
    });
    expect(fakeLocks.isHeld(JOB)).toBe(true);
  });

  it("notices a lost lock on its own while the work is waiting on something slow", async () => {
    vi.useFakeTimers();
    let finish = () => {};
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const run = withJobLock(JOB, () => new Promise<void>((r) => { finish = r; }));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(spy).not.toHaveBeenCalled();
    fakeLocks.dropHolder(JOB);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(spy.mock.calls.flat().join(" ")).toContain("lost mid-job");
    finish();
    await run;
    spy.mockRestore();
  });

  describe("when the database takes the connection and stops answering", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.spyOn(console, "error").mockImplementation(() => {});
    });
    afterEach(() => { vi.restoreAllMocks(); });

    /** What a run came to, `ms` later. A run nobody hears from again says so and does not hang the test. */
    async function after<T>(ms: number, run: Promise<T>): Promise<T | "still waiting"> {
      let outcome: T | "still waiting" = "still waiting";
      void run.then((value) => { outcome = value; });
      await vi.advanceTimersByTimeAsync(ms);
      return outcome;
    }
    const expectNothingLeftBehind = () => {
      expect(fakeLocks.openSessions()).toBe(0);
      expect(fakeLocks.isHeld(JOB)).toBe(false);
      expect(vi.getTimerCount()).toBe(0);
    };

    it.each([
      ["any question", /./],
      ["the lock question", /GET_LOCK/],
    ])("does not run the work when %s gets no answer, and says so", async (_what, question) => {
      const work = vi.fn(async () => "sent");
      fakeLocks.leaveUnanswered(question);
      expect(await after(10_000, withJobLock(JOB, work))).toEqual({ ran: false, reason: "unavailable" });
      expect(work).not.toHaveBeenCalled();
      expectNothingLeftBehind();
    });

    it("allows for the wait it asked for", async () => {
      const run = withJobLock(JOB, async () => "sent", { waitSeconds: 10 });
      fakeLocks.leaveUnanswered(/GET_LOCK/);
      expect(await after(19_000, run)).toBe("still waiting");
      expect(await after(1_000, run)).toEqual({ ran: false, reason: "unavailable" });
      expectNothingLeftBehind();
    });

    it("lets the next run work once the database answers again", async () => {
      fakeLocks.leaveUnanswered(/./);
      await after(10_000, withJobLock(JOB, async () => "sent"));
      fakeLocks.leaveUnanswered(null);
      expect(await after(0, withJobLock(JOB, async () => "next"))).toEqual({ ran: true, value: "next" });
      expectNothingLeftBehind();
    });

    it("tells a job that asks while the heartbeat is waiting, with the same question", async () => {
      const run = withJobLock(JOB, async (lock) => {
        fakeLocks.leaveUnanswered(/IS_USED_LOCK/);
        await new Promise((r) => setTimeout(r, 25_000)); // the heartbeat asked at 20 seconds
        return lock.stillHeld();
      });
      expect(await after(30_000, run)).toEqual({ ran: true, value: false });
      expectNothingLeftBehind();
    });

    it("ends when the work is done and the heartbeat is still waiting", async () => {
      const run = withJobLock(JOB, async () => {
        fakeLocks.leaveUnanswered(/IS_USED_LOCK/);
        await new Promise((r) => setTimeout(r, 25_000));
        return "done";
      });
      expect(await after(35_000, run)).toEqual({ ran: true, value: "done" });
      expectNothingLeftBehind();
    });

    it("ends when giving the lock back gets no answer", async () => {
      fakeLocks.leaveUnanswered(/RELEASE_LOCK/);
      expect(await after(10_000, withJobLock(JOB, async () => "done"))).toEqual({ ran: true, value: "done" });
      expectNothingLeftBehind();
    });
  });
});
