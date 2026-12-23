/**
 * The per-email sign-in limit with Redis connected (security review
 * 2026-09-28, the lockout finding).
 *
 * checkKeyedLimit counts sign-in links per inbox, 3 per 15 minutes, and
 * anyone can ask for a link to someone else's address. redisKeyedLimit
 * (server/cache.ts) takes a refused request back out, so it never extends the
 * window and the owner still gets a link. This runs it against a small
 * in-memory stand-in for the sorted-set commands it uses, on a simulated
 * clock. No Redis, no database. The limits on procedures count through it too:
 * server/rate-limit-counting.test.ts.
 */
import { describe, expect, it } from "vitest";
import { redisKeyedLimit, type KeyedLimitRedis } from "./cache";
import { redisInMemory } from "./test-redis";

const MIN = 60_000;
const WINDOW = 15 * MIN;
const MAX = 3;

describe("redisKeyedLimit", () => {
  it("never counts a refused request, so asking over and over can't keep an address locked", async () => {
    const { client, size } = redisInMemory();
    const key = "authmail:victim";
    const t0 = Date.parse("2026-09-28T10:00:00Z");
    const ask = (at: number) => redisKeyedLimit(key, MAX, WINDOW, client, at);

    for (let i = 0; i < 3; i++) expect((await ask(t0 + i * 1000)).allowed).toBe(true);
    // Refused every minute for 14 minutes: none of these counts.
    for (let m = 1; m <= 14; m++) {
      const r = await ask(t0 + m * MIN);
      expect(r.allowed, `minute ${m}`).toBe(false);
      expect(size(key)).toBe(3);
    }
    // The advice is honest: one more passes when the oldest counted request leaves.
    const late = await ask(t0 + 10 * MIN);
    expect(late.allowed).toBe(false);
    expect(late.resetAt - (t0 + 10 * MIN)).toBe(5 * MIN);
    // 15 minutes after the first allowed request, one more passes.
    expect((await ask(t0 + WINDOW + 1)).allowed).toBe(true);
  });

  it("under the review's attack schedule, new links keep being issued and the owner gets through", async () => {
    const { client } = redisInMemory();
    const key = "authmail:victim2";
    const t0 = Date.parse("2026-09-28T10:00:00Z");
    const issued: number[] = [];
    const ask = async (at: number) => {
      const r = await redisKeyedLimit(key, MAX, WINDOW, client, at);
      if (r.allowed) issued.push(at);
      return r;
    };
    // The stranger: 3 quick requests, then one every 4 minutes for 2 hours.
    const events: Array<{ at: number; who: "stranger" | "owner" }> = [];
    for (let i = 0; i < 3; i++) events.push({ at: t0 + i * 1000, who: "stranger" });
    for (let m = 4; m <= 120; m += 4) events.push({ at: t0 + m * MIN, who: "stranger" });
    // The owner tries at the times the review measured.
    for (const m of [20, 45, 90, 121]) events.push({ at: t0 + m * MIN + 30_000, who: "owner" });
    events.sort((a, b) => a.at - b.at);
    const ownerResults: boolean[] = [];
    for (const e of events) {
      const r = await ask(e.at);
      if (e.who === "owner") ownerResults.push(r.allowed);
    }
    // Before the fix: 0 links after minute 2, and every owner attempt refused.
    expect(issued.filter((at) => at > t0 + 2 * MIN).length).toBeGreaterThan(10);
    expect(ownerResults.some(Boolean)).toBe(true);
    // A fresh link always sits in the inbox: no gap between links reaches the 15-minute expiry plus a request's spacing.
    for (let i = 1; i < issued.length; i++) expect(issued[i] - issued[i - 1]).toBeLessThanOrEqual(WINDOW + 4 * MIN);
  });

  it("counts two requests in the same millisecond as two", async () => {
    const { client, size } = redisInMemory();
    const at = Date.parse("2026-09-28T10:00:00Z");
    await Promise.all([1, 2, 3].map(() => redisKeyedLimit("authmail:same-ms", MAX, WINDOW, client, at)));
    expect(size("authmail:same-ms")).toBe(3);
    expect((await redisKeyedLimit("authmail:same-ms", MAX, WINDOW, client, at)).allowed).toBe(false);
  });

  it("fails open with no client or a Redis error", async () => {
    expect((await redisKeyedLimit("k", 1, WINDOW, null)).allowed).toBe(true);
    const broken: KeyedLimitRedis = {
      multi() {
        throw new Error("connection lost");
      },
      async zRem() {
        return 0;
      },
    };
    expect((await redisKeyedLimit("k", 1, WINDOW, broken)).allowed).toBe(true);
  });
});
