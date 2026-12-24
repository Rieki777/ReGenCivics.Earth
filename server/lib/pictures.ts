/**
 * Pictures at the size a page shows them (ADR-95).
 *
 *   GET /img/<width>/<storage key>.webp   always WebP, kept by Cloudflare
 *   GET /img/<width>/~/<file>.webp        the same for a file of this site (ADR-98)
 *   GET /api/img?url=...&w=...            the old address, still in letters,
 *                                         saved pages and other sites
 *
 * Both use one engine. It looks in memory before storage, makes each picture
 * once however many people ask, and makes two at a time while the rest wait.
 * It never makes AVIF: that took up to 30 seconds a picture on production,
 * against about one for WebP (2026-12-23).
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Express, Request, Response } from "express";
import { LRUCache } from "lru-cache";
import sharp from "sharp";
import {
  PICTURE_HOST,
  isPictureKey,
  originalUrl,
  ownPath,
  pictureWidth,
  readPictureAddress,
  storageKeyOf,
} from "../../shared/pictureAddress";
import { ENV } from "../_core/env";
import { ALLOWED_IMG_HOSTS, checkAllowlistedHost } from "../_core/ssrf";
import { storageStream } from "../storage";

/** Where a picture comes from: our storage, this site's own files, or a page of an allowlisted site. */
export type Source = { key: string } | { file: string } | { url: string };

/** "plain" is JPEG, or PNG when it is see-through: for link previews and mail readers. */
export type Format = "webp" | "plain";

export type Picture = { body: Buffer; type: string };

/** There is no such file. */
export class PictureMissing extends Error {}

/** Too many pictures are waiting to be made. */
export class LineFull extends Error {}

const ENCODES_AT_ONCE = 2;
/** Originals held in memory at once. Some are 8 MB. */
const JOBS_AT_ONCE = 6;
const LINE = 60;
const READ_TIMEOUT_MS = 15_000;
const MAX_ORIGINAL_BYTES = 50_000_000;
/** WebP can't be taller than this. */
const MAX_HEIGHT = 16_383;

/** Runs a few pieces of work at once; the rest wait their turn, up to a limit. */
export function createLine(atOnce: number, longest = Infinity) {
  let running = 0;
  const waiting: Array<() => void> = [];
  return async function run<T>(work: () => Promise<T>): Promise<T> {
    if (running >= atOnce) {
      if (waiting.length >= longest) throw new LineFull("too many pictures are waiting");
      // Whoever finishes hands over their place, so `running` stays as it is.
      await new Promise<void>((go) => waiting.push(go));
    } else {
      running++;
    }
    try {
      return await work();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  };
}

/** Rejects when the work takes too long, so a stuck read gives its place back. */
async function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function isMissing(err: unknown): boolean {
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } } | null;
  return e?.name === "NoSuchKey" || e?.name === "NotFound" || e?.$metadata?.httpStatusCode === 404;
}

/** An original from R2, by its key or by the older place some were kept in. */
async function readStored(key: string): Promise<Buffer> {
  const keys = key.startsWith("regen-civics-assets/") ? [key] : [key, `regen-civics-assets/${key}`];
  for (const k of keys) {
    try {
      const { body } = await storageStream(k);
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of body) {
        const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += part.length;
        // Leaving the loop closes the stream.
        if (size > MAX_ORIGINAL_BYTES) throw new Error("the original is too large");
        chunks.push(part);
      }
      return Buffer.concat(chunks);
    } catch (err) {
      if (!isMissing(err)) throw err;
    }
  }
  throw new PictureMissing(key);
}

const here = path.dirname(fileURLToPath(import.meta.url));
/** The site's own files: beside the built server, or in the source while developing. */
const OWN_FOLDERS = [path.join(here, "public"), path.join(here, "../../client/public")];

/** One of the site's own files. readPictureAddress has refused every name that leads out of the folder. */
async function readOwn(file: string): Promise<Buffer> {
  for (const folder of OWN_FOLDERS) {
    try {
      return await fs.readFile(path.join(folder, file));
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "ENOENT" && code !== "ENOTDIR" && code !== "EISDIR") throw err;
    }
  }
  throw new PictureMissing(file);
}

/**
 * An original from an allowlisted site. Redirects are not followed: an open
 * redirect there could otherwise send this server anywhere.
 */
async function readFromSite(url: string): Promise<Buffer> {
  const upstream = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(8_000) });
  if (!upstream.ok) throw new Error(`the site answered ${upstream.status}`);
  return Buffer.from(await upstream.arrayBuffer());
}

export async function readOriginal(source: Source): Promise<Buffer> {
  if ("key" in source) return readStored(source.key);
  return "file" in source ? readOwn(source.file) : readFromSite(source.url);
}

/** Resizes and encodes. Never enlarges, keeps the shape, and drops the camera's notes (place included). */
export async function encodePicture(original: Buffer, width: number, format: Format): Promise<Picture> {
  const image = sharp(original)
    // Phones store many photos sideways with a note saying which way is up.
    .autoOrient()
    .resize({ width, height: MAX_HEIGHT, fit: "inside", withoutEnlargement: true })
    .timeout({ seconds: 30 });
  if (format === "webp") return { body: await image.webp({ quality: 78 }).toBuffer(), type: "image/webp" };
  const { hasAlpha } = await sharp(original).metadata();
  return hasAlpha
    ? { body: await image.png({ quality: 80, compressionLevel: 8 }).toBuffer(), type: "image/png" }
    : { body: await image.jpeg({ quality: 80, mozjpeg: true }).toBuffer(), type: "image/jpeg" };
}

/**
 * CORE's illustrations are uploaded ready-made at every width
 * (scripts/process-core-assets.ts), so they go out as they are.
 *
 * As WebP, never the .avif beside each one: Safari drops the top rows of
 * those, and every illustration showed a dark band across its top on iPhones.
 */
const READY_MADE = /^core\/[^/]+\.webp$/i;

/** People's own photos: kept a day, so one taken down does not live on for a year. */
const PERSONAL = /(?:^|\/)(?:uploads|campaigns)\//;

/** The key, the file or the address, to name a picture by. A file's starts with a slash and a key never does. */
function placeOf(source: Source): string {
  if ("key" in source) return source.key;
  return "file" in source ? ownPath(source.file) : source.url;
}

/** Stored for one person only (telegram-brain.ts, quick-notes.ts, worldview.ts). Never a picture on a page. */
export function isPrivate(key: string): boolean {
  const bare = key.replace(/^regen-civics-assets\//, "");
  const worldview = `${ENV.worldviewR2KeyPrefix.replace(/\/+$/, "")}/`;
  return ["harvest/shots/", "harvest/voice/", worldview].some((p) => bare.startsWith(p));
}

export function createPictures({
  read = readOriginal,
  encode = encodePicture,
  readTimeoutMs = READ_TIMEOUT_MS,
  line = LINE,
}: { read?: typeof readOriginal; encode?: typeof encodePicture; readTimeoutMs?: number; line?: number } = {}) {
  const kept = new LRUCache<string, Picture>({
    maxSize: 200_000_000,
    sizeCalculation: (picture) => picture.body.length || 1,
    ttl: 24 * 60 * 60 * 1000,
  });
  const underway = new Map<string, Promise<Picture>>();
  const jobs = createLine(JOBS_AT_ONCE, line);
  const encodes = createLine(ENCODES_AT_ONCE);

  return async function picture(source: Source, width: number, format: Format): Promise<Picture> {
    const readyMade = "key" in source && READY_MADE.test(source.key);
    // An address starts with http and a file with a slash, so neither can be mistaken for a key.
    const id = readyMade ? source.key : `${width} ${format} ${placeOf(source)}`;

    const known = kept.get(id) ?? underway.get(id);
    if (known) return known;

    const fetchIt = () => within(readTimeoutMs, read(source));
    const make = async (): Promise<Picture> => {
      const made = readyMade
        ? { body: await fetchIt(), type: "image/webp" }
        : await jobs(async () => {
            const original = await fetchIt();
            return encodes(() => encode(original, width, format));
          });
      // A photo taken down leaves memory within the hour.
      kept.set(id, made, PERSONAL.test(placeOf(source)) ? { ttl: 60 * 60 * 1000 } : undefined);
      return made;
    };
    const making = make().finally(() => underway.delete(id));
    underway.set(id, making);
    return making;
  };
}

/** A picture of this site changes its name or its ?v= when it changes, like the file it is made from. */
function cacheFor(where: string): string {
  return PERSONAL.test(where) ? "public, max-age=86400" : "public, max-age=31536000, immutable";
}

export function registerPictures(app: Express, picture = createPictures()): void {
  const missing = (res: Response) => {
    res.set("Cache-Control", "no-store");
    res.status(404).type("text/plain").send("No such picture");
  };

  const answer = async (res: Response, source: Source, width: number, format: Format) => {
    const where = placeOf(source);
    try {
      const { body, type } = await picture(source, width, format);
      res.set({ "Content-Type": type, "Cache-Control": cacheFor(where) });
      res.send(body);
    } catch (err) {
      if (err instanceof PictureMissing) return missing(res);
      if (!(err instanceof LineFull)) console.error("[img] could not make", where, (err as Error)?.message ?? err);
      // The untouched file still shows. Nothing keeps this answer, so the
      // next visitor gets the small one.
      res.set("Cache-Control", "no-store");
      res.redirect(302, "key" in source ? originalUrl(source.key) : where);
    }
  };

  app.get(/^\/img\//, async (req: Request, res: Response) => {
    const asked = readPictureAddress(req.path);
    if (!asked || ("key" in asked && isPrivate(asked.key))) return missing(res);
    await answer(res, "key" in asked ? { key: asked.key } : { file: asked.file }, asked.width, "webp");
  });

  // The height (h) and quality (q) old addresses may carry are ignored: no
  // page or letter ever set a height, and one quality fits all.
  app.get("/api/img", async (req: Request, res: Response) => {
    const { url, w } = req.query;
    const bad = (error: string) => {
      res.set("Cache-Control", "no-store");
      res.status(400).json({ error });
    };
    if (!url || typeof url !== "string") return bad("url required");
    const parsed = checkAllowlistedHost(url, ALLOWED_IMG_HOSTS);
    if (!parsed) return bad("url is not on the allowlist");

    let source: Source = { url };
    if (parsed.hostname === PICTURE_HOST) {
      const key = storageKeyOf(url);
      if (!key || isPrivate(key)) return missing(res);
      source = { key };
    }
    // Film and sound go straight to the file, never through this server.
    if (!isPictureKey(parsed.pathname)) {
      res.set("Cache-Control", "no-store");
      return res.redirect(302, url);
    }
    // One address, two formats.
    res.vary("Accept");
    const format = req.headers.accept?.includes("image/webp") ? "webp" : "plain";
    await answer(res, source, pictureWidth(typeof w === "string" ? parseInt(w, 10) : undefined), format);
  });
}
