/**
 * The limits on named procedures (server/_core/procedure-limits.ts).
 *
 * They are checked inside tRPC, where the procedure's own name is known, so
 * each call counts once whether it travels alone or in a bundle. This runs the
 * real thing end to end: an Express app, tRPC's Express adapter, the procedure
 * kinds from server/_core/trpc.ts and the same client links the site uses
 * (client/src/main.tsx). The router is a small one with the site's own names,
 * so a call that gets through can be seen running.
 * server/procedure-limits-names.test.ts checks the table against the whole
 * site's router.
 *
 * No database. No Redis, except in the block that plays Redis in memory.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import superjson from "superjson";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createTRPCClient, httpBatchLink, httpLink, splitLink, TRPCClientError } from "@trpc/client";
import type { AnyTRPCRouter } from "@trpc/server";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import type { KeyedLimitRedis } from "./cache";
import type { TrpcContext } from "./_core/context";

const seams = vi.hoisted(() => ({
  /** Set to play a connected Redis; null is the site without one. */
  redis: null as unknown,
  permissionLookups: 0,
}));

vi.mock("./cache", async (original) => {
  const real = await original<typeof import("./cache")>();
  return {
    ...real,
    isCacheAvailable: () => seams.redis !== null,
    redisKeyedLimit: (key: string, max: number, windowMs: number) =>
      real.redisKeyedLimit(key, max, windowMs, seams.redis as KeyedLimitRedis),
  };
});

// The bounty kinds read this from the database before they answer.
vi.mock("./db/bounties", () => ({
  getBountyPermission: async () => {
    seams.permissionLookups++;
    return null;
  },
}));

import {
  adminProcedure,
  maintainerProcedure,
  ownerProcedure,
  protectedProcedure,
  publicProcedure,
  rateLimited,
  reverserProcedure,
  router,
  superadminProcedure,
} from "./_core/trpc";
import { __resetKeyedLimitsForTests } from "./rate-limit";
import { redisInMemory } from "./test-redis";

const MINUTE = 60_000;

/** How many times each procedure's own work ran. */
const ran: Record<string, number> = {};
const work = (name: string) => () => {
  ran[name] = (ran[name] ?? 0) + 1;
  return `${name} done`;
};

const site = router({
  newsletter: router({
    subscribe: publicProcedure.mutation(work("subscribe")), // 5 in 15 minutes
    unsubscribe: publicProcedure.mutation(work("unsubscribe")), // no limit in the table
  }),
  forum: router({
    createPost: protectedProcedure.mutation(work("createPost")), // 5 a minute
    toggleLike: protectedProcedure.mutation(work("toggleLike")), // 30 a minute
    // The table allows 10 a minute; this one also carries a tighter limit of its own.
    createReply: protectedProcedure.use(rateLimited({ windowMs: MINUTE, max: 2 })).mutation(work("createReply")),
  }),
});

type Caller = { address: string; account?: number };

function appFor(served: AnyTRPCRouter) {
  const app = express();
  app.set("trust proxy", 1); // as in server/_core/index.ts
  app.use(express.json());
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: served,
      // The site reads the account from the session cookie; here a header names it.
      createContext: ({ req, res }) => {
        const id = Number(req.headers["x-test-account"]);
        return { req, res, user: id ? { id, role: "user" } : null, authMethod: null } as unknown as TrpcContext;
      },
    }),
  );
  return app;
}

let base = "";
const servers: Server[] = [];
async function listen(served: AnyTRPCRouter): Promise<string> {
  const server = appFor(served).listen(0, "127.0.0.1");
  servers.push(server);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/trpc`;
}

const headersFor = (who: Caller) => ({
  "x-forwarded-for": who.address,
  ...(who.account ? { "x-test-account": String(who.account) } : {}),
});

/** The site's own links: calls made together share a request, unless one asks to go alone. */
function open(who: Caller, url = base) {
  const headers = headersFor(who);
  return createTRPCClient<typeof site>({
    links: [
      splitLink({
        condition: (op) => op.context.skipBatch === true,
        true: httpLink({ url, transformer: superjson, headers }),
        false: httpBatchLink({ url, transformer: superjson, headers }),
      }),
    ],
  });
}

let addresses = 0;
let accounts = 0;
const newAddress = () => `198.51.${Math.floor(++addresses / 250)}.${(addresses % 250) + 1}`;
const visitor = (): Caller => ({ address: newAddress() });
const member = (address = newAddress()): Caller => ({ address, account: ++accounts });

/** What the page sees for each call: "ok", or the error's code. */
async function outcomes(calls: Array<Promise<unknown>>): Promise<string[]> {
  return (await Promise.allSettled(calls)).map((r) =>
    r.status === "fulfilled" ? "ok" : String((r.reason as TRPCClientError<typeof site>).data?.code ?? `unreadable: ${r.reason}`),
  );
}
const times = (n: number, value: string) => Array<string>(n).fill(value);
const WAIT = "TOO_MANY_REQUESTS";

beforeAll(async () => {
  base = await listen(site);
});
beforeEach(() => {
  for (const key of Object.keys(ran)) delete ran[key];
  seams.redis = null;
  seams.permissionLookups = 0;
  __resetKeyedLimitsForTests();
});
afterEach(() => {
  vi.useRealTimers();
});
afterAll(async () => {
  await Promise.all(servers.map((s) => new Promise<void>((resolve) => s.close(() => resolve()))));
});

describe("each call counts once", () => {
  it("sent alone", async () => {
    const p = open(visitor());
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      seen.push(...(await outcomes([p.newsletter.subscribe.mutate(undefined, { context: { skipBatch: true } })])));
    }
    expect(seen).toEqual([...times(5, "ok"), WAIT]);
  });

  it("sent one after another", async () => {
    const p = open(visitor());
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) seen.push(...(await outcomes([p.newsletter.subscribe.mutate()])));
    expect(seen).toEqual([...times(5, "ok"), WAIT]);
  });

  it("sent in a bundle with another call, which still gets its own answer", async () => {
    const p = open(visitor());
    const seen: string[][] = [];
    for (let i = 0; i < 6; i++) {
      seen.push(await outcomes([p.newsletter.unsubscribe.mutate(), p.newsletter.subscribe.mutate()]));
    }
    expect(seen).toEqual([...Array(5).fill(["ok", "ok"]), ["ok", WAIT]]);
  });

  it("ten in one bundle count as ten", async () => {
    const p = open(visitor());
    const seen = await outcomes(Array.from({ length: 10 }, () => p.newsletter.subscribe.mutate()));
    expect(seen).toEqual([...times(5, "ok"), ...times(5, WAIT)]);
    expect(ran.subscribe).toBe(5);
  });

  it("under the procedure's own name, however the address is written", async () => {
    const who = visitor();
    const post = async (path: string) =>
      (await fetch(`${base}/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", ...headersFor(who) },
        body: "{}",
      })).status;
    const seen: number[] = [];
    for (const path of ["newsletter.subscribe", "newsletter%2Esubscribe", "newsletter.subscribe/", "newsletter.subscribe?x=1", "newslette%72.subscribe"]) {
      seen.push(await post(path));
    }
    const answered = seen.filter((s) => s === 200).length;
    for (let i = answered; i < 5; i++) expect(await post("newsletter.subscribe")).toBe(200);
    expect(await post("newsletter%2Esubscribe")).toBe(429);
    expect(await post("newsletter.subscribe")).toBe(429);
    expect(ran.subscribe).toBe(5);
  });

  it("a procedure that is not in the table has no limit here", async () => {
    const p = open(visitor());
    expect(await outcomes(Array.from({ length: 80 }, () => p.newsletter.unsubscribe.mutate()))).toEqual(times(80, "ok"));
  });
});

describe("the refusal", () => {
  async function refusal(who: Caller): Promise<TRPCClientError<typeof site>> {
    const p = open(who);
    await outcomes(Array.from({ length: 5 }, () => p.forum.createPost.mutate()));
    return p.forum.createPost.mutate().then(
      () => { throw new Error("the sixth call was answered"); },
      (err) => err,
    );
  }

  it("reaches the page as an ordinary procedure error, in words", async () => {
    const err = await refusal(member());
    expect(err).toBeInstanceOf(TRPCClientError);
    expect(err.data).toMatchObject({ code: WAIT, httpStatus: 429, path: "forum.createPost" });
    expect(err.message).toBe("That was a lot in a short time. Please try again in about 1 minute.");
  });

  it("speaks of the connection to someone who is not signed in", async () => {
    const err = await refusal(visitor());
    expect(err.message).toBe("We've had a lot of these from your connection just now. Please try again in about 1 minute.");
  });

  it("names the wait in minutes, which the site's toast reads", async () => {
    const err = await refusal(member());
    expect(err.message.match(/(\d+) minute/)?.[1]).toBe("1"); // the pattern in client/src/main.tsx
  });

  it("says how long is left, and asking again does not make it longer", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-04T10:00:00Z") });
    const p = open(visitor());
    const ask = () => p.newsletter.subscribe.mutate().then(() => "ok", (e: Error) => e.message);
    for (let i = 0; i < 5; i++) expect(await ask()).toBe("ok");
    expect(await ask()).toMatch(/about 15 minutes\.$/);
    vi.setSystemTime(new Date("2027-01-04T10:10:30Z"));
    for (let i = 0; i < 20; i++) expect(await ask()).toMatch(/about 5 minutes\.$/);
    vi.setSystemTime(new Date("2027-01-04T10:15:01Z"));
    expect(await ask()).toBe("ok");
  });
});

describe("who a call counts for", () => {
  it("sixty signed-in people on one connection each have their own count", async () => {
    const wifi = newAddress();
    const room = await Promise.all(
      Array.from({ length: 60 }, () => {
        const p = open(member(wifi));
        return outcomes(Array.from({ length: 5 }, () => p.forum.createPost.mutate()));
      }),
    );
    expect(room.flat()).toEqual(times(300, "ok"));
  });

  it("one account has one count, wherever it connects from", async () => {
    const home = member();
    const phone: Caller = { address: newAddress(), account: home.account };
    expect(await outcomes([1, 2, 3].map(() => open(home).forum.createPost.mutate()))).toEqual(times(3, "ok"));
    const p = open(phone);
    expect(await outcomes([1, 2, 3].map(() => p.forum.createPost.mutate()))).toEqual(["ok", "ok", WAIT]);
  });

  it("signed out, each visitor has their own count, apart from the members beside them", async () => {
    const a = visitor();
    const p = open(a);
    expect(await outcomes(Array.from({ length: 6 }, () => p.newsletter.subscribe.mutate()))).toEqual([...times(5, "ok"), WAIT]);
    expect(await outcomes([open(visitor()).newsletter.subscribe.mutate()])).toEqual(["ok"]);
    expect(await outcomes([open(member(a.address)).newsletter.subscribe.mutate()])).toEqual(["ok"]);
  });

  it("each procedure keeps its own count", async () => {
    const p = open(member());
    expect(await outcomes(Array.from({ length: 6 }, () => p.forum.createPost.mutate()))).toEqual([...times(5, "ok"), WAIT]);
    expect(await outcomes(Array.from({ length: 31 }, () => p.forum.toggleLike.mutate()))).toEqual([...times(30, "ok"), WAIT]);
  });

  it("a call answered with 'please sign in' counts too", async () => {
    const p = open(visitor());
    expect(await outcomes(Array.from({ length: 6 }, () => p.forum.createPost.mutate()))).toEqual([...times(5, "UNAUTHORIZED"), WAIT]);
    expect(ran.createPost).toBeUndefined();
  });
});

describe("every kind of procedure", () => {
  const kinds = {
    publicProcedure,
    protectedProcedure,
    adminProcedure,
    superadminProcedure,
    ownerProcedure,
    maintainerProcedure,
    reverserProcedure,
  };

  it.each(Object.entries(kinds))("%s checks the table before anything else", async (_name, kind) => {
    // One of the site's limited names (5 in 15 minutes), made with this kind.
    const url = await listen(router({ newsletter: router({ subscribe: (kind as unknown as typeof publicProcedure).mutation(work("kind")) }) }));
    const p = open(member(), url);
    const seen = await outcomes(Array.from({ length: 8 }, () => p.newsletter.subscribe.mutate()));
    expect(seen.slice(0, 5)).not.toContain(WAIT);
    expect(seen.slice(5)).toEqual(times(3, WAIT));
    // A refused call stops before the procedure's work and before any lookup.
    expect(ran.kind ?? 0).toBeLessThanOrEqual(5);
    expect(seams.permissionLookups).toBeLessThanOrEqual(5);
  });

  it("a limit written on the procedure itself still applies", async () => {
    const p = open(member());
    const settled = await Promise.allSettled(Array.from({ length: 3 }, () => p.forum.createReply.mutate()));
    expect(settled.map((s) => s.status)).toEqual(["fulfilled", "fulfilled", "rejected"]);
    expect((settled[2] as PromiseRejectedResult).reason.message).toBe("That was a lot in a short time. Please try again in about 1 minute.");
  });
});

describe("a call made by the server itself", () => {
  const user = { id: 990_001, role: "user" } as unknown as NonNullable<TrpcContext["user"]>;

  it.each([
    ["no request, signed in", { user }],
    ["no request, signed out", { user: null }],
    ["a stand-in request with no connection behind it", { user, req: { headers: {} } }],
  ])("is never limited: %s", async (_name, ctx) => {
    const caller = site.createCaller(ctx as unknown as TrpcContext);
    for (let i = 0; i < 12; i++) await expect(caller.newsletter.subscribe()).resolves.toBe("subscribe done");
  });
});

describe("with Redis connected", () => {
  it("counts the same way, in Redis", async () => {
    const redis = redisInMemory();
    seams.redis = redis.client;
    const who = member();
    const p = open(who);
    const seen = await outcomes(Array.from({ length: 10 }, () => p.newsletter.subscribe.mutate()));
    expect(seen).toEqual([...times(5, "ok"), ...times(5, WAIT)]);
    expect(await outcomes([open(member(who.address)).newsletter.subscribe.mutate()])).toEqual(["ok"]);
    expect(redis.keys()).toHaveLength(2);
    expect(redis.keys().every((k) => k.includes("newsletter.subscribe"))).toBe(true);
  });
});
