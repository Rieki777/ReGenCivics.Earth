/**
 * Being signed in costs one question to the database, not two. "Last seen" used
 * to be written, and waited for, on every single request (server/_core/sdk.ts).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ written: [] as Array<{ openId: string; at: number }>, fail: false, hang: false }));
vi.mock("./db", () => ({
  getUserByOpenId: vi.fn(async (openId: string) => ({ id: openId === "ana" ? 71 : 72, openId, role: "user" })),
  upsertUser: vi.fn(async (u: { openId: string; lastSignedIn: Date }) => {
    if (store.hang) return new Promise(() => {});
    if (store.fail) throw new Error("no database");
    store.written.push({ openId: u.openId, at: u.lastSignedIn.getTime() });
  }),
}));

import { COOKIE_NAME } from "@shared/const";
import { sdk } from "./_core/sdk";

const requestOf = async (who: string) => ({ headers: { cookie: `${COOKIE_NAME}=${await sdk.createSessionToken(who, { name: who })}` } }) as never;
const settle = () => new Promise((resolve) => setImmediate(resolve));

describe("when someone was last here", () => {
  let clock = new Date("2026-12-23T12:00:00Z").getTime();
  beforeEach(() => {
    store.written.length = 0;
    store.fail = store.hang = false;
    clock += 60 * 60_000; // each test an hour after the last
    vi.useFakeTimers({ toFake: ["Date"], now: clock });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("is written once in ten minutes for each person", async () => {
    const ana = await requestOf("ana");
    for (let i = 0; i < 5; i++) await sdk.authenticateRequest(ana);
    await sdk.authenticateRequest(await requestOf("ben"));
    await settle();
    expect(store.written.map((w) => w.openId)).toEqual(["ana", "ben"]);
    vi.setSystemTime(clock + 10 * 60_000);
    await sdk.authenticateRequest(ana);
    await settle();
    expect(store.written).toHaveLength(3);
  });

  it("is never waited for", async () => {
    store.hang = true;
    await expect(sdk.authenticateRequest(await requestOf("ana"))).resolves.toMatchObject({ openId: "ana" });
  });

  it("failing keeps nobody out, and is tried again on the next request", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    store.fail = true;
    const ana = await requestOf("ana");
    await expect(sdk.authenticateRequest(ana)).resolves.toMatchObject({ openId: "ana" });
    await settle();
    store.fail = false;
    await sdk.authenticateRequest(ana);
    await settle();
    expect(store.written).toHaveLength(1);
  });
});
