/**
 * One letter a week: two servers at once, one server for weeks, and a restart.
 *
 * Railway starts the new server before it stops the old one, and both carry
 * this timer. On 16 November and 23 December 2026 each of two servers read
 * "nothing sent this week", and everyone got the round-up twice.
 *
 * Each server here is its own copy of digestJob.ts (its own in-memory flag),
 * sharing one database, one mail provider and one MySQL lock.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeLocks } from "../test-job-lock";

const world = vi.hoisted(() => ({
  people: ["ada@example.com", "bob@example.com", "cam@example.com"],
  letters: [] as string[],
  /** When each letter was logged. MySQL rounds a time to the second, and its own now() rounds down. */
  loggedAt: [] as number[],
  letterTakesMs: 5,
  waitingForMail: false,
  digests: [] as { generatedAt: Date }[],
  stewardRuns: 0,
  reads: 0,
  onLetter: null as null | ((letters: string[]) => void | Promise<void>),
  sentLogFails: false,
}));

vi.mock("mysql2/promise", async () => ({ default: (await import("../test-job-lock")).fakeLockMysql }));
vi.mock("../db", () => ({
  getLatestDigest: async () => {
    world.reads += 1;
    return world.digests.at(-1) ?? null;
  },
  saveDigest: async () => world.digests.push({ generatedAt: new Date(Math.floor(Date.now() / 1000) * 1000) }),
  getRecentForumPostsForDigest: async () => [],
  getDb: async () => ({ execute: async () => [[]] }),
}));
vi.mock("../_core/email", () => ({
  getAppBaseUrl: () => "https://regencivics.earth",
  msUntilStartupEmailGuardEnds: () => 0,
  sendEmail: async ({ to }: { to: string }) => {
    world.waitingForMail = true;
    await new Promise((r) => setTimeout(r, world.letterTakesMs));
    world.waitingForMail = false;
    world.letters.push(to);
    world.loggedAt.push(Math.round(Date.now() / 1000) * 1000);
    await world.onLetter?.(world.letters);
    return { id: `re_${world.letters.length}`, status: "sent" };
  },
}));
vi.mock("../lib/emailPrefs", () => ({
  audienceForTopic: async () => {
    world.reads += 1;
    return world.people.map((email) => ({ email, name: null }));
  },
  managePreferencesUrl: async () => "https://regencivics.earth/email-preferences?token=t",
}));
vi.mock("../emailTracking", () => ({
  emailsAcceptedSince: async (_template: string, since: Date) => {
    if (world.sentLogFails) throw new Error("read timed out");
    return new Set(world.letters.filter((_, i) => world.loggedAt[i]! >= since.getTime()));
  },
}));
vi.mock("./stewardDigestJob", () => ({
  sendStewardWeeklyDigest: async () => {
    world.stewardRuns += 1;
    return { sent: 0, skippedQuiet: 0, skippedFrequency: 0, campaigns: 0 };
  },
}));

async function bootServer() {
  vi.resetModules();
  return import("./digestJob");
}
function resetWorld(letterTakesMs: number) {
  fakeLocks.reset();
  Object.assign(world, {
    letters: [], loggedAt: [], letterTakesMs, waitingForMail: false,
    digests: [], stewardRuns: 0, reads: 0, onLetter: null, sentLogFails: false,
  });
}

// The first load is slow on a busy machine and is not what these measure.
beforeAll(async () => { await bootServer(); }, 120_000);

describe("the weekly round-up while two servers overlap", { timeout: 30_000 }, () => {
  beforeEach(() => resetWorld(5));

  it("sends one letter each and records one week when both servers run at once", async () => {
    const oldServer = await bootServer();
    const newServer = await bootServer();

    const results = await Promise.all([oldServer.runDigestJob(), newServer.runDigestJob()]);

    expect([...world.letters].sort()).toEqual(world.people);
    expect(world.digests).toHaveLength(1);
    expect(world.stewardRuns).toBe(1);
    expect(results.map((r) => r.status).sort()).toEqual(["sent", "skipped_elsewhere"]);
    expect(fakeLocks.openSessions()).toBe(0);
  });

  it("leaves the server that lost with nothing sent, nothing recorded and no wait", async () => {
    const letGo = fakeLocks.holdElsewhere("weekly-digest");
    const server = await bootServer();

    const result = await server.runDigestJob();

    expect(result).toEqual({ status: "skipped_elsewhere" });
    expect(world.reads).toBe(0);
    expect(world.letters).toEqual([]);
    expect(world.digests).toEqual([]);
    letGo();
  });

  it("looks again later, finds the week done, and sends nothing", async () => {
    const letGo = fakeLocks.holdElsewhere("weekly-digest");
    const server = await bootServer();
    const lost = await server.runDigestJob();
    expect(server.digestFollowUpDelayMs(lost)).toBe(server.DIGEST_PARTIAL_RETRY_MS);

    world.digests.push({ generatedAt: new Date() }); // the other server finished
    letGo();
    const later = await server.runDigestJob();

    expect(later.status).toBe("skipped_recent");
    expect(server.digestFollowUpDelayMs(later)).toBeGreaterThan(7 * 24 * 60 * 60 * 1000);
    expect(world.letters).toEqual([]);
    expect(world.digests).toHaveLength(1);
  });

  it("stops when it loses the lock mid-send, and the other server writes only to the rest", async () => {
    const oldServer = await bootServer();
    const newServer = await bootServer();
    world.onLetter = (letters) => {
      if (letters.length === 1) fakeLocks.dropHolder("weekly-digest");
    };

    const cut = await oldServer.runDigestJob();
    expect(cut).toEqual({ status: "partial", reason: "lock_lost" });
    expect(world.letters).toHaveLength(1);
    expect(world.digests).toEqual([]);
    expect(oldServer.digestFollowUpDelayMs(cut)).toBe(oldServer.DIGEST_PARTIAL_RETRY_MS);

    expect(await newServer.runDigestJob()).toEqual({ status: "sent" });
    expect([...world.letters].sort()).toEqual(world.people);
    expect(world.digests).toHaveLength(1);
  });

  it("does not record the week when the lock goes with the last letter", async () => {
    const server = await bootServer();
    world.onLetter = (letters) => {
      if (letters.length === world.people.length) fakeLocks.dropHolder("weekly-digest");
    };
    expect(await server.runDigestJob()).toEqual({ status: "partial", reason: "lock_lost" });
    expect(world.digests).toEqual([]);
    expect(world.stewardRuns).toBe(0);
  });

  it("sends nothing while the database is down, and tries again", async () => {
    fakeLocks.setDown(true);
    const server = await bootServer();
    const result = await server.runDigestJob();
    expect(result).toEqual({ status: "skipped_no_database" });
    expect(server.digestFollowUpDelayMs(result)).toBe(server.DIGEST_PARTIAL_RETRY_MS);
    expect(world.letters).toEqual([]);
  });

  it("sends nothing when it cannot read who already has this week's letter", async () => {
    world.sentLogFails = true;
    const server = await bootServer();
    expect(await server.runDigestJob()).toEqual({ status: "partial", reason: "provider_error" });
    expect(world.letters).toEqual([]);
    expect(world.digests).toEqual([]);
  });
});

describe("the weekly round-up from week to week", { timeout: 60_000 }, () => {
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;
  const WEEK = 7 * 24 * HOUR;

  beforeEach(() => resetWorld(20_000));
  afterEach(() => { vi.useRealTimers(); });

  /** Two copies of the job, loaded before the clock is taken over, because loading takes real time. */
  async function twoServers() {
    const servers = [await bootServer(), await bootServer()] as const;
    vi.useFakeTimers({
      now: new Date("2026-12-26T17:00:00.600Z"),
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
    });
    return servers;
  }

  /**
   * The clock goes from one timer to the next, and stands still while the job
   * loads a file. A week at a time: no timer holds more than 24 days.
   */
  async function pass(ms: number) {
    for (let left = ms; left > 0; left -= WEEK) {
      let there = false;
      setTimeout(() => { there = true; }, Math.min(left, WEEK));
      while (!there) {
        await vi.advanceTimersToNextTimerAsync();
        while (fakeLocks.isHeld("weekly-digest") && !world.waitingForMail) await new Promise((r) => setImmediate(r));
      }
    }
  }

  /** Its timers are gone, and MySQL frees the lock of a connection that has died. */
  function stopServer() {
    const now = Date.now();
    vi.clearAllTimers(); // which also puts the clock back to where it started
    vi.setSystemTime(now);
    fakeLocks.dropHolder("weekly-digest");
    world.waitingForMail = false;
  }

  /** Everyone has had this many letters, each a week after the last, give or take the sending. */
  function expectWeekly(count: number) {
    for (const person of world.people) {
      const at = world.loggedAt.filter((_, i) => world.letters[i] === person);
      expect(at, person).toHaveLength(count);
      for (const [i, time] of at.slice(1).entries()) {
        expect(time - at[i]!, `${person}, letter ${i + 2}`).toBeGreaterThanOrEqual(WEEK);
        expect(time - at[i]!, `${person}, letter ${i + 2}`).toBeLessThan(WEEK + 5 * MINUTE);
      }
    }
    expect(world.digests).toHaveLength(count);
  }

  it("goes out every week from a server that stays up", async () => {
    const [server] = await twoServers();
    server.startWeeklyDigest();
    await pass(6 * WEEK + HOUR);
    expectWeekly(7);
  });

  it("goes out on time when the server restarts shortly before the week is up", async () => {
    const [before, after] = await twoServers();
    before.startWeeklyDigest();
    await pass(WEEK - HOUR);
    stopServer();
    after.startWeeklyDigest();
    await pass(2 * HOUR);
    expectWeekly(2);
    await pass(4 * WEEK);
    expectWeekly(6);
  });

  it("finishes a week that a restart cut short, writes to nobody twice, and stays weekly", async () => {
    const [before, after] = await twoServers();
    before.startWeeklyDigest();
    await pass(35_000);
    expect(world.letters).toHaveLength(1);
    stopServer();
    after.startWeeklyDigest();
    await pass(HOUR);
    expectWeekly(1);
    await pass(5 * WEEK);
    expectWeekly(6);
  });
});
