/**
 * The page check (server/_core/our-pages.ts) over real HTTP: the real context,
 * the real cookie, the real Express adapter. The check before this one was only
 * ever tested on its own, and in the running server it never ran.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ seen: 0, changed: 0, delay: 0 }));
vi.mock("./db", () => ({
  getUserByOpenId: vi.fn(async (openId: string) => (openId === "ghost" ? undefined : { id: openId === "ana" ? 71 : 72, openId, role: openId === "ana" ? "admin" : "user" })),
  upsertUser: vi.fn(async () => { store.seen++; if (store.delay) await new Promise((r) => setTimeout(r, store.delay)); }),
}));
vi.mock("./db/bounties", () => ({ getBountyPermission: vi.fn(async () => null) }));

import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { COOKIE_NAME } from "@shared/const";
import { createContext } from "./_core/context";
import { sdk } from "./_core/sdk";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { requireAdmin } from "./routes/buffer";

const api = router({
  open: publicProcedure.mutation(() => { store.changed++; return "done"; }),
  mine: protectedProcedure.mutation(() => { store.changed++; return "done"; }),
  admin: adminProcedure.mutation(() => { store.changed++; return "done"; }),
  read: protectedProcedure.query(() => "read"),
});
let server: http.Server;
let port = 0;
beforeAll(async () => {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use("/api/trpc", createExpressMiddleware({ router: api, createContext }));
  // The admin's addresses outside tRPC, which use the same cookie.
  app.post("/api/admin-test", requireAdmin, (_req, res) => { store.changed++; res.json({ ok: true }); });
  await new Promise<void>((ok) => { server = app.listen(0, "127.0.0.1", () => ok()); });
  port = (server.address() as AddressInfo).port;
});
afterAll(() => new Promise<void>((ok) => server.close(() => ok())));

const send = (path: string, headers: Record<string, string>, body?: string, method = "POST") =>
  new Promise<{ status: number; text: string }>((ok, no) => {
    const r = http.request({ host: "127.0.0.1", port, path: `/api/trpc/${path}`, method, headers: { ...(body === undefined ? {} : { "content-length": String(Buffer.byteLength(body)) }), ...headers } }, (res) => {
      let t = ""; res.on("data", (d) => (t += d)); res.on("end", () => ok({ status: res.statusCode!, text: t }));
    });
    r.on("error", no);
    r.end(body);
  });
const JSON_ = { "content-type": "application/json" };
const cookieOf = async (who: string) => ({ cookie: `x=1; ${COOKIE_NAME}=${await sdk.createSessionToken(who, { name: who })}; csrf_token=old; session_id=old` });
const HUB = { host: "regencivics.earth", origin: "https://regencivics.earth" };

describe("over real HTTP", () => {
  it("a signed-in person on our own page changes things, with old cookies and the old header still around", async () => {
    const ana = await cookieOf("ana");
    for (const at of [HUB, { host: "up.regencivics.earth", origin: "https://up.regencivics.earth" }, { host: "core.regencivics.earth", origin: "https://core.regencivics.earth" }]) {
      for (const p of ["open", "mine", "admin"]) {
        const r = await send(p, { ...JSON_, ...ana, ...at, "x-csrf-token": "from-an-old-tab" }, "{}");
        expect(r.status, `${at.host} ${p} ${r.text}`).toBe(200);
      }
    }
  });
  it("the same person's cookie from amora, a stranger's site or a hidden frame changes nothing", async () => {
    const ana = await cookieOf("ana");
    const before = store.changed;
    for (const origin of ["https://amora.regencivics.earth", "https://example.org", "null"]) {
      for (const p of ["open", "mine", "admin"]) {
        const r = await send(p, { ...JSON_, ...ana, host: "regencivics.earth", origin }, "{}");
        expect(r.status, `${origin} ${p}`).toBe(403);
        expect(r.text).toContain("nothing was changed");
      }
    }
    expect(store.changed).toBe(before);
  });
  it("a plain form (no preflight) from another subdomain is refused too", async () => {
    const ana = await cookieOf("ana");
    const b = "----x"; const body = `--${b}\r\nContent-Disposition: form-data; name="a"\r\n\r\n1\r\n--${b}--\r\n`;
    const r = await send("mine", { "content-type": `multipart/form-data; boundary=${b}`, ...ana, host: "regencivics.earth", origin: "https://amora.regencivics.earth" }, body);
    expect(r.status).toBe(403);
  });
  it("every change in one bundle is refused, and a bundle from our page goes through", async () => {
    const ana = await cookieOf("ana");
    const bad = await send("mine,open?batch=1", { ...JSON_, ...ana, host: "regencivics.earth", origin: "https://example.org" }, '{"0":{},"1":{}}');
    const answers = JSON.parse(bad.text) as Array<{ error?: { data?: { code?: string }; json?: { data?: { code?: string } } } }>;
    expect(answers).toHaveLength(2);
    for (const a of answers) expect(JSON.stringify(a)).toContain("FORBIDDEN");
    const good = await send("mine,open?batch=1", { ...JSON_, ...ana, ...HUB }, '{"0":{},"1":{}}');
    expect(good.status, good.text).toBe(200);
  });
  it("an admin's address outside tRPC asks the same", async () => {
    const ana = await cookieOf("ana");
    const at = (origin: string) => new Promise<number>((ok, no) => {
      const r = http.request({ host: "127.0.0.1", port, path: "/api/admin-test", method: "POST", headers: { ...ana, host: "regencivics.earth", origin, "content-type": "application/x-www-form-urlencoded", "content-length": "7" } }, (res) => { res.resume(); res.on("end", () => ok(res.statusCode!)); });
      r.on("error", no);
      r.end("token=x");
    });
    const before = store.changed;
    expect(await at("https://amora.regencivics.earth")).toBe(403);
    expect(store.changed).toBe(before);
    expect(await at("https://regencivics.earth")).toBe(200);
  });
  it("no Origin at all: still ours", async () => {
    const r = await send("mine", { ...JSON_, ...(await cookieOf("ana")), host: "regencivics.earth" }, "{}");
    expect(r.status).toBe(200);
  });
  it("a change can't be made with a link", async () => {
    const r = await send("mine", { ...(await cookieOf("ana")), host: "regencivics.earth", "sec-fetch-site": "cross-site" }, undefined, "GET");
    expect(r.status).toBe(405);
  });
  it("last seen: slow or many requests at once, one write each person", async () => {
    store.seen = 0; store.delay = 1500;
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 60 * 60_000 });
    try {
      const ben = await cookieOf("ben");
      const t0 = performance.now();
      const all = await Promise.all(Array.from({ length: 20 }, () => send("read", { ...ben, host: "regencivics.earth" }, undefined, "GET")));
      expect(all.every((r) => r.status === 200)).toBe(true);
      expect(performance.now() - t0).toBeLessThan(1400);
      expect(store.seen).toBe(1);
    } finally { vi.useRealTimers(); store.delay = 0; }
  });
});
