/**
 * /api/img makes a picture while a visitor waits for it, so it has to be in a
 * format the server makes quickly. AVIF took production 30 seconds a picture
 * (2026-12-23). A real server on a free port, with storage stood in for.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Readable } from "node:stream";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import sharp from "sharp";
import { registerImageOptimization } from "./routes/global";

let original: Buffer;
vi.mock("./storage", async (real) => ({
  ...(await real<typeof import("./storage")>()),
  storageStream: async () => ({ body: Readable.from([original]), contentType: "image/png", contentLength: original.length }),
}));

let server: Server;
let base = "";
const ask = async (accept: string) => {
  const url = encodeURIComponent("https://assets.regencivics.earth/a-painting.png");
  const res = await fetch(`${base}/api/img?url=${url}&w=64&q=85`, { headers: { accept } });
  return { type: res.headers.get("content-type"), made: (await sharp(Buffer.from(await res.arrayBuffer())).metadata()).format };
};

beforeAll(async () => {
  original = await sharp({ create: { width: 200, height: 120, channels: 3, background: "#1a472a" } }).png().toBuffer();
  const app = express();
  registerImageOptimization(app);
  server = await new Promise<Server>((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

describe("the format /api/img answers in", () => {
  it("is WebP for a browser that also takes AVIF, the second time too", async () => {
    const browser = "image/avif,image/webp,image/apng,image/*,*/*;q=0.8";
    expect(await ask(browser)).toEqual({ type: "image/webp", made: "webp" });
    expect(await ask(browser)).toEqual({ type: "image/webp", made: "webp" });
  });

  it("is JPEG for a mail reader or link preview that names neither", async () => {
    expect(await ask("*/*")).toEqual({ type: "image/jpeg", made: "jpeg" });
  });
});
