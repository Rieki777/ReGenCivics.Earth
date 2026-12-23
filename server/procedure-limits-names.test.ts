/**
 * The table of limits (server/_core/procedure-limits.ts) against the site's
 * whole router. A limit is looked up by the procedure's name, so a procedure
 * that is renamed or removed has to take its line in the table with it.
 *
 * No Redis, no database: each call here stops at "please sign in" or at its
 * input before it would reach one. The x-test-account header says who is
 * signed in.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import express from "express";
import superjson from "superjson";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createTRPCUntypedClient, httpBatchLink, type TRPCClientError } from "@trpc/client";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import type { TrpcContext } from "./_core/context";

// The two contact forms stop where they would save, so nothing is written.
vi.mock("./db", async (original) => {
  const reached = async () => { throw new Error("reached the save"); };
  return { ...(await original<typeof import("./db")>()), createGeneralInquiry: reached, createInvestorInquiry: reached };
});

import { PROCEDURE_LIMITS } from "./_core/procedure-limits";
import { publicProcedure } from "./_core/trpc";
import { getRateLimitStats } from "./rate-limit";
import { appRouter } from "./routers";

type Built = { _def: { type: string; middlewares: unknown[] } };
const procedures = (appRouter as unknown as { _def: { procedures: Record<string, Built> } })._def.procedures;

let server: Server;
let url = "";

beforeAll(async () => {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json());
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext: ({ req, res }) => {
        const id = Number(req.headers["x-test-account"]);
        return { req, res, user: id ? { id, role: "user" } : null, authMethod: null } as unknown as TrpcContext;
      },
    }),
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/trpc`;
});
afterAll(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
});

describe("the table of limits", () => {
  it("names only procedures the site has", () => {
    expect(Object.keys(PROCEDURE_LIMITS).filter((name) => !procedures[name])).toEqual([]);
  });

  it("holds a whole number of calls and a window of an hour at most", () => {
    for (const [name, { max, windowMs }] of Object.entries(PROCEDURE_LIMITS)) {
      expect(Number.isInteger(max) && max > 0, name).toBe(true);
      expect(windowMs >= 60_000 && windowMs <= 60 * 60_000, name).toBe(true);
    }
  });

  it.each(Object.entries(PROCEDURE_LIMITS))("%s stops at its number", async (name, { max }) => {
    const client = createTRPCUntypedClient<typeof appRouter>({
      links: [httpBatchLink({ url, transformer: superjson, headers: { "x-forwarded-for": "192.0.2.77" } })],
    });
    const call = () => (procedures[name]._def.type === "query" ? client.query(name) : client.mutation(name));
    // One bundle holding the whole allowance and one more.
    const settled = await Promise.allSettled(Array.from({ length: max + 1 }, call));
    const codes = settled.map((s) => (s.status === "rejected" ? (s.reason as TRPCClientError<typeof appRouter>).data?.code : "ok"));
    expect(codes.slice(0, max)).not.toContain("TOO_MANY_REQUESTS");
    expect(codes[max]).toBe("TOO_MANY_REQUESTS");
  });
});

describe("the forum's limits, for a member", () => {
  it.each(["forum.createPost", "forum.createReply", "forum.toggleLike", "forum.deletePost", "forum.deleteReply"])(
    "%s stops at the table's number, counted once",
    async (name) => {
      const { max } = PROCEDURE_LIMITS[name];
      const client = createTRPCUntypedClient<typeof appRouter>({
        links: [httpBatchLink({ url, transformer: superjson, headers: { "x-forwarded-for": "192.0.2.78", "x-test-account": "990201" } })],
      });
      const settled = await Promise.allSettled(Array.from({ length: max + 1 }, () => client.mutation(name)));
      const errors = settled.map((s) => (s as PromiseRejectedResult).reason as TRPCClientError<typeof appRouter>);
      // Sent empty, so a call that is let through stops at its input.
      expect(errors.slice(0, max).map((e) => e.data?.code)).toEqual(Array(max).fill("BAD_REQUEST"));
      expect(errors[max].message).toBe("That was a lot in a short time. Please try again in about 1 minute.");

      const counts = getRateLimitStats().entries.filter(({ key }) => key.includes(name) && key.includes("u:990201"));
      expect(counts.map(({ count }) => count)).toEqual([max]);
    },
  );
});

describe("a form that counts its own callers", () => {
  const sharedConnection = "We've had a lot of these from your connection just now. Please try again in about 15 minutes.";

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["generalInquiries.submit", "192.0.2.81", { pathType: "something_else", email: "a@example.com", fullName: "A" }],
    ["investorInquiries.submit", "192.0.2.82", { email: "a@example.com", fullName: "A" }],
  ])("%s: seven people on one Wi-Fi get through, and nobody after them is asked to wait more than 15 minutes", async (name, address, form) => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-04T10:00:00Z") });
    const client = createTRPCUntypedClient<typeof appRouter>({
      links: [httpBatchLink({ url, transformer: superjson, headers: { "x-forwarded-for": address } })],
    });
    const send = async (people: number) => {
      const told: string[] = [];
      for (let i = 0; i < people; i++) told.push(await client.mutation(name, form).then(() => "sent", (e: Error) => e.message));
      return told;
    };
    const through = Array(7).fill("reached the save");

    expect(await send(7)).toEqual(through);
    expect(await send(10)).toEqual(Array(10).fill(sharedConnection));

    // A quarter of an hour later there is room for the next seven, and again after that.
    vi.setSystemTime(new Date("2027-01-04T10:15:01Z"));
    expect(await send(7)).toEqual(through);
    expect(await send(10)).toEqual(Array(10).fill(sharedConnection));
    vi.setSystemTime(new Date("2027-01-04T10:30:02Z"));
    expect(await send(7)).toEqual(through);
  }, 30_000);
});

describe("the site's router", () => {
  it("runs every procedure through the table first, whatever kind it is", () => {
    const first = (publicProcedure as unknown as Built)._def.middlewares[0];
    const skipping = Object.entries(procedures).filter(([, p]) => p._def.middlewares[0] !== first).map(([name]) => name);
    expect(skipping).toEqual([]);
  });
});

describe("server/_core/index.ts", () => {
  it("leaves the limits on named procedures to the table", () => {
    const source = readFileSync(path.resolve(import.meta.dirname, "_core/index.ts"), "utf8");
    const mounted = source.split("\n").filter((line) => /\/api\/trpc/.test(line) && /rateLimitMiddleware/.test(line));
    expect(mounted).toEqual([]);
  });
});
