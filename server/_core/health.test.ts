/**
 * /health says whether the database answers, within two seconds, and never
 * keeps a connection from the people using the site.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ getDb: vi.fn(), cache: true }));
vi.mock("../db", () => ({ getDb: h.getDb }));
vi.mock("../cache", () => ({ isCacheAvailable: () => h.cache }));

import { dbHealth, healthCheck } from "./health";

const never = () => new Promise<never>(() => {});
const connection = (query: () => Promise<unknown>) => ({ query: vi.fn(query), release: vi.fn(), destroy: vi.fn() });
const pool = (getConnection: () => Promise<unknown>) => {
  const client = { getConnection: vi.fn(getConnection) };
  h.getDb.mockResolvedValue({ $client: client });
  return client;
};
const after = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });
async function read() {
  const res = { status: vi.fn(), json: vi.fn() };
  await healthCheck({} as never, res as never);
  expect(res.status).not.toHaveBeenCalled(); // always 200: the host restarts the server on anything else
  return res.json.mock.calls[0]![0] as Record<string, unknown>;
}

let now = Date.parse("2026-12-23T00:00:00Z");
beforeEach(() => {
  now += 60_000; // past anything an earlier test left behind
  vi.useFakeTimers({ now, toFake: ["Date", "setTimeout", "clearTimeout", "performance"] });
  h.getDb.mockReset();
});
afterEach(() => { vi.useRealTimers(); });

describe("/health", () => {
  it("asks the database one small question and says how long it took", async () => {
    const conn = connection(() => after(150));
    pool(async () => conn);
    const answer = read();
    await vi.advanceTimersByTimeAsync(150);
    expect(await answer).toEqual({ status: "ok", db: "connected", dbMs: 150, cache: "connected", ts: new Date(now + 150).toISOString() });
    expect(conn.query).toHaveBeenCalledTimes(1);
    expect(conn.release).toHaveBeenCalledTimes(1);
    expect(conn.destroy).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("says so when the database takes the question and never answers, and closes that connection", async () => {
    const conn = connection(never);
    pool(async () => conn);
    const answer = read();
    await vi.advanceTimersByTimeAsync(1_999);
    expect(conn.destroy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await answer).toMatchObject({ status: "ok", db: "not answering", dbMs: 2_000 });
    expect(conn.destroy).toHaveBeenCalledTimes(1);
    expect(conn.release).not.toHaveBeenCalled();
  });

  it("gives a connection straight back when it comes after the limit", async () => {
    const conn = connection(async () => undefined);
    pool(async () => { await after(3_000); return conn; });
    const answer = read();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await answer).toMatchObject({ db: "not answering" });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(conn.release).toHaveBeenCalledTimes(1);
    expect(conn.query).not.toHaveBeenCalled();
  });

  it.each([
    ["refuses the connection", () => pool(async () => { throw new Error("ECONNREFUSED"); })],
    ["drops it mid-question", () => pool(async () => connection(async () => { throw new Error("PROTOCOL_CONNECTION_LOST"); }))],
    ["has no address", () => h.getDb.mockResolvedValue(null)],
  ])("still answers when the database %s, and says nothing about why", async (_how, arrange) => {
    arrange();
    const body = await read();
    expect(body).toMatchObject({ status: "ok", db: "not answering" });
    expect(Object.keys(body)).toEqual(["status", "db", "dbMs", "cache", "ts"]);
  });

  it("asks once for everyone, and again after five seconds", async () => {
    const client = pool(async () => connection(async () => undefined));
    await Promise.all([dbHealth(), dbHealth(), dbHealth()]);
    await vi.advanceTimersByTimeAsync(4_999);
    await dbHealth();
    expect(client.getConnection).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await dbHealth();
    expect(client.getConnection).toHaveBeenCalledTimes(2);
  });
});
