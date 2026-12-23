/**
 * The upload route takes a full-size file from a signed-in person, and holds a
 * stranger to the same 2mb as every other route. Real express, real requests.
 */
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { uploadBodyParser } from "./upload-body";

const MB = 1024 * 1024;
const authenticate = vi.fn(async (req: express.Request) => {
  if (req.headers.cookie !== "session=good") throw new Error("no session");
  return { id: 1 };
});

let server: Server;
let base: string;

beforeAll(async () => {
  const app = express();
  // The same order as server/_core/index.ts.
  app.use("/api/trpc/files.upload", uploadBodyParser(authenticate));
  app.use(express.json({ limit: "2mb" }));
  app.post(/.*/, (req, res) => {
    res.json({ received: String(req.body?.data ?? "").length });
  });
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(err.status ?? 500).json({ error: err.type });
  });
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

async function post(path: string, bytes: number, cookie?: string) {
  const res = await fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify({ data: "a".repeat(bytes) }),
  });
  return { status: res.status, body: (await res.json()) as { received?: number } };
}

describe("uploadBodyParser", () => {
  it("takes a 10MB file, as base64, from a signed-in person", async () => {
    const size = Math.ceil((10 * MB * 4) / 3);
    expect(await post("/api/trpc/files.upload", size, "session=good")).toEqual({
      status: 200,
      body: { received: size },
    });
  });

  it("refuses the same body from a stranger", async () => {
    expect((await post("/api/trpc/files.upload", 3 * MB)).status).toBe(413);
    expect((await post("/api/trpc/files.upload", 3 * MB, "session=bad")).status).toBe(413);
  });

  it("refuses a body past the upload limit even when signed in", async () => {
    expect((await post("/api/trpc/files.upload", 15 * MB, "session=good")).status).toBe(413);
  });

  it("leaves every other route at 2mb", async () => {
    expect((await post("/api/trpc/seedsClaims.submit", 3 * MB, "session=good")).status).toBe(413);
  });

  it("does not look up a session for a small body", async () => {
    authenticate.mockClear();
    expect((await post("/api/trpc/files.upload", 1000)).status).toBe(200);
    expect(authenticate).not.toHaveBeenCalled();
  });
});
