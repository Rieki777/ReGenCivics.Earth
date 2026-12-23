/**
 * Who a call counts for, and for how long: checkRateLimit (server/rate-limit.ts),
 * which runs inside a procedure, and rateLimited (server/_core/trpc.ts), which
 * goes on one. Everything here holds with Redis connected and without it.
 *
 * No database. Redis is played in memory (server/test-redis.ts).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { KeyedLimitRedis } from "./cache";
import type { TrpcContext } from "./_core/context";

const seams = vi.hoisted(() => ({ redis: null as unknown }));

vi.mock("./cache", async (original) => {
  const real = await original<typeof import("./cache")>();
  return {
    ...real,
    isCacheAvailable: () => seams.redis !== null,
    redisKeyedLimit: (key: string, max: number, windowMs: number) =>
      real.redisKeyedLimit(key, max, windowMs, seams.redis as KeyedLimitRedis),
  };
});

import { publicProcedure, rateLimited, router } from "./_core/trpc";
import { __resetKeyedLimitsForTests, checkRateLimit } from "./rate-limit";
import { redisInMemory } from "./test-redis";

let addresses = 0;
let accounts = 0;
const newAddress = () => `198.51.${100 + Math.floor(++addresses / 250)}.${(addresses % 250) + 1}`;
const newAccount = () => ++accounts;

function from(address: string, account?: number): TrpcContext {
  return {
    req: { headers: { "cf-connecting-ip": address }, cookies: {}, socket: { remoteAddress: "10.0.0.1" } },
    res: {},
    user: account ? { id: account, role: "user" } : null,
    authMethod: null,
  } as unknown as TrpcContext;
}

/** What the person sees: "ok", or the sentence they are given. */
const answer = (call: Promise<unknown>) => call.then(() => "ok", (e: Error) => e.message);
async function several(n: number, call: () => Promise<unknown>): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < n; i++) seen.push(await answer(call()));
  return seen;
}
const ok = (n: number) => Array<string>(n).fill("ok");
const wait = (minutes: number) => `Please try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`;
/** Signed in, the count is theirs. Signed out, it belongs to a connection others may share. */
const theirs = (minutes: number) => `That was a lot in a short time. ${wait(minutes)}`;
const shared = (minutes: number) => `We've had a lot of these from your connection just now. ${wait(minutes)}`;
const at = (clock: string) => vi.setSystemTime(new Date(`2027-01-04T${clock}Z`));

afterEach(() => {
  vi.useRealTimers();
  seams.redis = null;
});

describe.each([
  ["counting in this process", () => null],
  ["counting in Redis", () => redisInMemory().client],
])("%s", (_where, redis) => {
  beforeEach(() => {
    seams.redis = redis();
    __resetKeyedLimitsForTests();
    vi.useFakeTimers({ toFake: ["Date"] });
    at("10:00:00");
  });

  describe("checkRateLimit", () => {
    it.each(["apply_create", "application_submit", "newsletter_subscribe", "general_inquiry"])(
      "%s: twelve people signed in on one Wi-Fi all get through",
      async (action) => {
        const wifi = newAddress();
        const room = Array.from({ length: 12 }, () => from(wifi, newAccount()));
        const seen: string[] = [];
        for (const person of room) seen.push(await answer(checkRateLimit(person, action)));
        expect(seen).toEqual(ok(12));
      },
    );

    it("one account stops at its number, whichever connection it is on", async () => {
      const me = newAccount();
      expect(await several(4, () => checkRateLimit(from(newAddress(), me), "application_submit"))).toEqual(ok(4));
      const phone = from(newAddress(), me);
      expect(await several(3, () => checkRateLimit(phone, "application_submit"))).toEqual(ok(3));
      expect(await answer(checkRateLimit(phone, "application_submit"))).toBe(theirs(15));
    });

    it("each action keeps the number it has", async () => {
      const me = from(newAddress(), newAccount());
      const seen = await several(61, () => checkRateLimit(me, "companion_turn"));
      expect(seen.slice(0, 60)).toEqual(ok(60));
      expect(seen[60]).toBe(theirs(15));
      expect(await answer(checkRateLimit(me, "guide_save"))).toBe("ok");
    });

    it("signed out, a connection has one count, and members on it keep their own", async () => {
      const wifi = newAddress();
      expect(await several(7, () => checkRateLimit(from(wifi), "general_inquiry"))).toEqual(ok(7));
      expect(await answer(checkRateLimit(from(wifi), "general_inquiry"))).toBe(shared(15));
      expect(await answer(checkRateLimit(from(newAddress()), "general_inquiry"))).toBe("ok");
      expect(await answer(checkRateLimit(from(wifi, newAccount()), "general_inquiry"))).toBe("ok");
    });

    it("an account and a connection never share a count, whatever their numbers", async () => {
      const wifi = newAddress();
      const me = newAccount();
      await several(7, () => checkRateLimit(from(wifi, me), "general_inquiry"));
      expect(await answer(checkRateLimit(from(wifi), "general_inquiry"))).toBe("ok");
    });

    it("trying again while waiting does not make the wait longer", async () => {
      const me = from(newAddress(), newAccount());
      expect(await several(7, () => checkRateLimit(me, "application_submit"))).toEqual(ok(7));
      for (let minute = 1; minute <= 14; minute++) {
        at(`10:${String(minute).padStart(2, "0")}:00`);
        expect(await answer(checkRateLimit(me, "application_submit"))).toBe(theirs(15 - minute));
      }
      at("10:15:01");
      expect(await answer(checkRateLimit(me, "application_submit"))).toBe("ok");
    });
  });

  describe("rateLimited", () => {
    const site = router({
      ping: publicProcedure.use(rateLimited({ windowMs: 60_000, max: 2 })).mutation(() => "pong"),
      digest: publicProcedure.use(rateLimited({ windowMs: 60 * 60_000, max: 1 })).mutation(() => "sent"),
    });

    it("says how long to wait, and whose count it is", async () => {
      const wifi = newAddress();
      const visitor = site.createCaller(from(wifi));
      const member = site.createCaller(from(wifi, newAccount()));
      expect(await several(3, () => visitor.ping())).toEqual([...ok(2), shared(1)]);
      expect(await several(3, () => member.ping())).toEqual([...ok(2), theirs(1)]);

      expect(await answer(member.digest())).toBe("ok");
      at("10:20:00");
      expect(await answer(member.digest())).toBe(theirs(40));
    });

    it("trying again while waiting does not make the wait longer", async () => {
      const me = site.createCaller(from(newAddress(), newAccount()));
      expect(await several(2, () => me.ping())).toEqual(ok(2));
      for (const second of [10, 20, 30, 40, 50, 59]) {
        at(`10:00:${second}`);
        expect(await answer(me.ping())).not.toBe("ok");
      }
      at("10:01:01");
      expect(await several(2, () => me.ping())).toEqual(ok(2));
    });

    it("a call counts for one whole minute from when it was made", async () => {
      const me = site.createCaller(from(newAddress(), newAccount()));
      expect(await answer(me.ping())).toBe("ok");
      at("10:00:50");
      expect(await answer(me.ping())).toBe("ok");
      at("10:01:01"); // the first has left the count, the second has not
      expect(await answer(me.ping())).toBe("ok");
      expect(await answer(me.ping())).not.toBe("ok");
    });
  });
});
