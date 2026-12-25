/**
 * The picture engine and its two addresses (ADR-95), on a real Express server
 * with a stand-in for storage. The last registered routes are stand-ins for
 * the static files and the app's catch-all, which answer everything.
 */
import { readFileSync, statSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { Readable } from "node:stream";
import express from "express";
import sharp from "sharp";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ownPictureAddress, pictureAddress } from "@shared/pictureAddress";

const files = new Map<string, Buffer>();
const storageStream = vi.fn(async (key: string) => {
  const body = files.get(key);
  if (!body) throw Object.assign(new Error("no such key"), { name: "NoSuchKey" });
  return { body: Readable.from([body]), contentType: "image/png", contentLength: body.length };
});
vi.mock("./storage", () => ({ storageStream: (key: string) => storageStream(key) }));

import { LineFull, createLine, createPictures, encodePicture, registerPictures, type Picture } from "./lib/pictures";

const HOST = "https://assets.regencivics.earth/";
const CHROME = "image/avif,image/webp,image/apng,image/*,*/*;q=0.8";
const YEAR = "public, max-age=31536000, immutable";

let servers: Server[] = [];

async function start(picture?: ReturnType<typeof createPictures>): Promise<string> {
  const app = express();
  registerPictures(app, picture);
  app.use((_req, res) => void res.type("html").send("<div id=root>the app</div>"));
  const server = await new Promise<Server>((ready) => {
    const s = app.listen(0, "127.0.0.1", () => ready(s));
  });
  servers.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const get = (base: string, path: string, accept = CHROME) => fetch(base + path, { headers: { accept }, redirect: "manual" });
const old = (url: string, rest = "") => `/api/img?url=${encodeURIComponent(url)}${rest}`;
const drawn = async (res: Response) => sharp(Buffer.from(await res.arrayBuffer())).metadata();

let wide: Buffer;
let seeThrough: Buffer;

beforeAll(async () => {
  wide = await sharp({ create: { width: 1500, height: 1000, channels: 3, background: "#1a472a" } }).png().toBuffer();
  seeThrough = await sharp({ create: { width: 300, height: 200, channels: 4, background: { r: 0, g: 90, b: 0, alpha: 0.5 } } }).png().toBuffer();
});

beforeEach(() => {
  files.clear();
  files.set("painting.png", wide);
  files.set("logo.png", seeThrough);
  files.set("uploads/7/my photo é.jpg", wide);
  files.set("campaigns/3/images/a.png", wide);
  storageStream.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(servers.map((s) => new Promise((done) => s.close(done))));
  servers = [];
});

describe("/img/<width>/<key>.webp", () => {
  it("is WebP at that width, kept for a year, with nothing that would keep Cloudflare from keeping it", async () => {
    const base = await start();
    // Even for a browser that would rather have AVIF, and one that names nothing.
    for (const accept of [CHROME, "*/*"]) {
      const res = await get(base, pictureAddress(`${HOST}painting.png`, 700)!, accept);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/webp");
      expect(res.headers.get("cache-control")).toBe(YEAR);
      expect(res.headers.get("vary")).toBeNull();
      expect(res.headers.get("set-cookie")).toBeNull();
      expect(await drawn(res)).toMatchObject({ format: "webp", width: 720, height: 480 });
    }
  });

  it("keeps people's own photos a day, not a year", async () => {
    const base = await start();
    for (const key of ["uploads/7/my photo é.jpg", "campaigns/3/images/a.png"]) {
      const res = await get(base, pictureAddress(HOST + key, 128)!);
      expect(res.status, key).toBe(200);
      expect(res.headers.get("cache-control"), key).toBe("public, max-age=86400");
    }
  });

  it("answers from memory the second time, without going to storage", async () => {
    const base = await start();
    const address = pictureAddress(`${HOST}painting.png`, 480)!;
    const first = Buffer.from(await (await get(base, address)).arrayBuffer());
    expect(storageStream).toHaveBeenCalledTimes(1);
    const second = Buffer.from(await (await get(base, address)).arrayBuffer());
    expect(second.equals(first)).toBe(true);
    // The old address of the same picture is the same picture.
    const third = Buffer.from(await (await get(base, old(`${HOST}painting.png`, "&w=480&q=85"))).arrayBuffer());
    expect(third.equals(first)).toBe(true);
    expect(storageStream).toHaveBeenCalledTimes(1);
  });

  it("a missing picture, another width or a strange address is a real 404 that nothing keeps, never the app's page", async () => {
    const base = await start();
    for (const path of [
      "/img/480/gone.webp",
      "/img/481/painting.png.webp",
      "/img/480/painting.png",
      "/img/480/%E0%A4%A.webp",
      "/img/480/harvest/shots/1/a.jpg.webp",
      "/img/480/worldview/pack.json.file.webp",
      "/img/",
    ]) {
      const res = await get(base, path);
      expect(res.status, path).toBe(404);
      expect(res.headers.get("cache-control"), path).toBe("no-store");
      expect(await res.text(), path).not.toContain("the app");
    }
  });

  it("sends the ready-made CORE files byte for byte, at either address", async () => {
    // Not a picture at all, so any attempt to re-encode it would fail.
    const ready = Buffer.from("ready-made, leave alone");
    files.set("core/home-hero-640.webp", ready);
    const base = await start();
    for (const path of ["/img/640/core/home-hero-640.webp", old(`${HOST}core/home-hero-640.webp`, "&w=640")]) {
      const res = await get(base, path);
      expect(res.headers.get("content-type")).toBe("image/webp");
      expect(res.headers.get("cache-control")).toBe(YEAR);
      expect(Buffer.from(await res.arrayBuffer()).equals(ready)).toBe(true);
    }
    expect(storageStream).toHaveBeenCalledTimes(1);
  });

  it("sends people to the untouched file when a picture can't be made, and nothing keeps that answer", async () => {
    files.set("broken.png", Buffer.from("not a picture"));
    const base = await start();
    const res = await get(base, "/img/480/broken.png.webp");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${HOST}broken.png`);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("does the same when storage has a bad moment, and works again afterwards", async () => {
    const base = await start();
    storageStream.mockRejectedValueOnce(new Error("timed out"));
    const res = await get(base, "/img/480/painting.png.webp");
    expect(res.status).toBe(302);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await get(base, "/img/480/painting.png.webp")).status).toBe(200);
  });
});

describe("/img/<width>/~/<file>.webp, a picture of the site itself (ADR-98)", () => {
  it("is the site's file at that width, kept for a year, without going to storage", async () => {
    const base = await start();
    const address = ownPictureAddress("/images/quests/quest-00-fire.webp?v=2", 300)!;
    const res = await get(base, address);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(res.headers.get("cache-control")).toBe(YEAR);
    const body = Buffer.from(await res.arrayBuffer());
    expect(await sharp(body).metadata()).toMatchObject({ format: "webp", width: 320 });
    expect(body.length).toBeLessThan(statSync("client/public/images/quests/quest-00-fire.webp").size);
    expect(storageStream).not.toHaveBeenCalled();
  });

  it("a file that isn't there, or a name that leads somewhere else, is a 404 that nothing keeps", async () => {
    const base = await start();
    for (const path of ["/img/480/~/images/gone.webp", "/img/480/~/images/quests/quest-00-fire.webp/x.webp", "/img/480/~/images.webp", "/img/480/~/%2e%2e/%2e%2e/package.json.webp", "/img/480/~/..%2F..%2Fa.png.webp"]) {
      const res = await get(base, path);
      expect(res.status, path).toBe(404);
      expect(res.headers.get("cache-control"), path).toBe("no-store");
    }
  });

  it("sends people to the file itself when it can't be made", async () => {
    const base = await start(createPictures({ encode: async () => { throw new Error("no"); } }));
    const res = await get(base, "/img/480/~/images/quests/quest-00-fire.webp");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/images/quests/quest-00-fire.webp");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

it("the site answers pictures before its static files and the app's page", () => {
  const index = readFileSync(new URL("./_core/index.ts", import.meta.url), "utf8");
  const global = readFileSync(new URL("./routes/global.ts", import.meta.url), "utf8");
  const pictures = index.indexOf("registerImageOptimization(app)");
  expect(pictures).toBeGreaterThan(0);
  expect(pictures).toBeLessThan(index.indexOf("serveStatic(app)"));
  expect(pictures).toBeLessThan(index.indexOf("setupVite(app, server)"));
  expect(global.slice(global.indexOf("export function registerImageOptimization"))).toContain("registerPictures(app)");
});

describe("/api/img, the old address", () => {
  it("is WebP where it is accepted, never AVIF, and JPEG or PNG elsewhere", async () => {
    const base = await start();
    const webp = await get(base, old(`${HOST}painting.png`, "&w=640&h=99&q=10"));
    expect(webp.headers.get("content-type")).toBe("image/webp");
    expect(webp.headers.get("vary")).toBe("Accept");
    expect(await drawn(webp)).toMatchObject({ width: 640, height: 427 });

    const jpeg = await get(base, old(`${HOST}painting.png`, "&w=600"), "*/*");
    expect(jpeg.headers.get("content-type")).toBe("image/jpeg");
    expect(jpeg.headers.get("vary")).toBe("Accept");
    expect(await drawn(jpeg)).toMatchObject({ format: "jpeg", width: 640 });

    const png = await get(base, old(`${HOST}logo.png`), "image/png,*/*");
    expect(png.headers.get("content-type")).toBe("image/png");
    expect(await drawn(png)).toMatchObject({ format: "png", width: 300, hasAlpha: true });
  });

  it("refuses other sites, and never follows a redirect", async () => {
    const base = await start();
    for (const path of ["/api/img", old("https://example.com/a.png"), old("http://127.0.0.1/a.png"), old("file:///a.png"), old("nonsense")]) {
      const res = await get(base, path);
      expect(res.status, path).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    const real = globalThis.fetch;
    const site = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status: 302, headers: { location: "http://127.0.0.1/secret" } }));
    vi.stubGlobal("fetch", (input: string, init?: RequestInit) =>
      String(input).startsWith("https://regencivics.earth/") ? site(input, init) : real(input, init),
    );
    try {
      const res = await get(base, old("https://regencivics.earth/go"));
      expect(site).toHaveBeenCalledTimes(1);
      expect(site.mock.calls[0]?.[1]).toMatchObject({ redirect: "manual" });
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("https://regencivics.earth/go");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("sends film straight to the file without reading it, and keeps private files private", async () => {
    files.set("harvest/shots/1/a.jpg", wide);
    const base = await start();
    const film = await get(base, old(`${HOST}TfYrpbnmJmpWuEeg.mp4`));
    expect(film.status).toBe(302);
    expect(film.headers.get("location")).toBe(`${HOST}TfYrpbnmJmpWuEeg.mp4`);
    expect((await get(base, old(`${HOST}harvest/shots/1/a.jpg`))).status).toBe(404);
    expect(storageStream).not.toHaveBeenCalled();
  });
});

describe("the engine", () => {
  const small: Picture = { body: Buffer.from("x"), type: "image/webp" };

  it("makes a picture once, however many people ask at the same moment", async () => {
    const read = vi.fn(async () => wide);
    const encode = vi.fn(async () => small);
    const picture = createPictures({ read, encode });
    const all = await Promise.all(Array.from({ length: 20 }, () => picture({ key: "painting.png" }, 480, "webp")));
    expect(new Set(all).size).toBe(1);
    expect(read).toHaveBeenCalledTimes(1);
    expect(encode).toHaveBeenCalledTimes(1);
  });

  it("makes two at a time, and turns the rest away once the line is full", async () => {
    let now = 0;
    let most = 0;
    const encode = async () => {
      most = Math.max(most, ++now);
      await new Promise((r) => setTimeout(r, 5));
      now--;
      return small;
    };
    const picture = createPictures({ read: async () => wide, encode, line: 10 });
    // Six are being worked on, ten wait, four are turned away.
    const all = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => picture({ key: `${i}.png` }, 480, "webp")));
    expect(most).toBe(2);
    const turnedAway = all.filter((r) => r.status === "rejected");
    expect(turnedAway).toHaveLength(4);
    expect((turnedAway[0] as PromiseRejectedResult).reason).toBeInstanceOf(LineFull);
    // Nothing is stuck afterwards.
    await expect(picture({ key: "19.png" }, 480, "webp")).resolves.toBe(small);
  });

  it("sends people to the untouched file past the end of the line", async () => {
    const base = await start(async () => {
      throw new LineFull();
    });
    const res = await get(base, "/img/480/painting.png.webp");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${HOST}painting.png`);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("gives a place back when a read hangs", async () => {
    let calls = 0;
    const read = () => (++calls <= 6 ? new Promise<Buffer>(() => {}) : Promise.resolve(wide));
    const picture = createPictures({ read, encode: async () => small, readTimeoutMs: 20 });
    const stuck = await Promise.allSettled(Array.from({ length: 6 }, (_, i) => picture({ key: `${i}.png` }, 480, "webp")));
    expect(stuck.every((r) => r.status === "rejected")).toBe(true);
    await expect(picture({ key: "ok.png" }, 480, "webp")).resolves.toBe(small);
  });

  it("hands places on in order", async () => {
    const line = createLine(1);
    const order: number[] = [];
    await Promise.all([1, 2, 3].map((n) => line(async () => void order.push(n))));
    expect(order).toEqual([1, 2, 3]);
  });

  it("never enlarges, and turns a sideways photo the right way up without its camera notes", async () => {
    const { body } = await encodePicture(seeThrough, 1920, "webp");
    expect(await sharp(body).metadata()).toMatchObject({ width: 300, height: 200, hasAlpha: true });
    const sideways = await sharp(wide).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const upright = await sharp((await encodePicture(sideways, 640, "webp")).body).metadata();
    expect(upright).toMatchObject({ width: 640, height: 960 });
    expect(upright.exif).toBeUndefined();
    expect(upright.orientation).toBeUndefined();
  });
});
