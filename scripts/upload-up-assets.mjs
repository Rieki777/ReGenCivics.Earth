#!/usr/bin/env node
/**
 * upload-up-assets.mjs (ADR-81)
 *
 * Uploads the United Planet app's brand assets to R2:
 *   fonts/averta-{light,regular,bold}-latin.woff2  -> up/fonts/...   (served by /api/up/fonts/:file)
 *   brand/*.png                                    -> up/brand/...   (served through /img, ADR-95)
 *
 * The font files are licensed to United Planet for web use and this
 * repository is public, so they are never committed: keep them in a local
 * folder and point --dir at it. Expected layout:
 *   <dir>/fonts/averta-light-latin.woff2, averta-regular-latin.woff2, averta-bold-latin.woff2
 *   <dir>/*.png  (united-planet-logo.png, united-planet-logo-reverse.png,
 *                 up-icon-color.png, up-icon-reverse.png, upgame-wordmark-white.png)
 * A missing file is skipped, so a folder holding only fonts/ uploads only fonts.
 *
 * The fonts are cut to Latin from the .otf files (about 29 KB each, from
 * 75 KB; the licence allows it, Rye 2026-12-17). The ranges must match the
 * unicode-range in client/src/pages/up/up.css. With fonttools installed, for
 * each of light, regular and bold:
 *   pyftsubset <weight>.otf --flavor=woff2 --layout-features+=tnum,case --name-IDs='*' \
 *     --output-file=fonts/averta-<weight>-latin.woff2 \
 *     --unicodes="U+0000-017F,U+0218-021B,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0300-0304,U+0308,U+030A,U+030C,U+0327-0328,U+2000-206F,U+2074,U+20A0-20BF,U+2122,U+2190-2199,U+2212,U+2215,U+2713,U+2715"
 * A new cut takes a new file name: the files are served immutable for a year.
 *
 * So does a changed picture: Cloudflare and browsers keep its /img addresses
 * for a year (ADR-95).
 *
 * Usage:
 *   node scripts/upload-up-assets.mjs --dir <folder> [--env <path to .env>] [--dry-run]
 *
 * Reads AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_BUCKET_NAME,
 * AWS_ENDPOINT_URL and AWS_REGION from the environment or the .env file.
 */

import { readFileSync, readdirSync, existsSync } from "fs";
import { join } from "path";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const args = process.argv.slice(2);
const argValue = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};
const DIR = argValue("--dir");
const ENV_PATH = argValue("--env") ?? ".env";
const DRY_RUN = args.includes("--dry-run");

if (!DIR || !existsSync(DIR)) {
  console.error("Pass --dir <folder> holding fonts/ and the brand PNGs.");
  process.exit(1);
}

function loadEnv(path) {
  if (!existsSync(path)) return;
  // Strip a UTF-8 BOM: the repo's .env has one, and it would glue itself to the first key.
  const text = readFileSync(path, "utf8").replace(/^\uFEFF/, "");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (!process.env[key]) process.env[key] = val;
  }
}
loadEnv(ENV_PATH);

// Keep in step with UP_FONTS in server/_core/up-crawler.ts.
const FONTS = ["averta-light-latin.woff2", "averta-regular-latin.woff2", "averta-bold-latin.woff2"];
const BRAND = ["united-planet-logo.png", "united-planet-logo-reverse.png", "up-icon-color.png", "up-icon-reverse.png", "upgame-wordmark-white.png", "og-united-planet.png"];

const uploads = [
  ...FONTS.map((f) => ({ file: join(DIR, "fonts", f), key: `up/fonts/${f}`, type: "font/woff2" })),
  ...BRAND.map((f) => ({ file: join(DIR, f), key: `up/brand/${f}`, type: "image/png" })),
].filter((u) => {
  if (existsSync(u.file)) return true;
  console.warn(`skip (missing): ${u.file}`);
  return false;
});

const missing = ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_BUCKET_NAME", "AWS_ENDPOINT_URL"].filter((k) => !process.env[k]);
if (missing.length && !DRY_RUN) {
  console.error(`Missing env: ${missing.join(", ")}`);
  process.exit(1);
}

const client = DRY_RUN
  ? null
  : new S3Client({
      region: process.env.AWS_REGION ?? "auto",
      endpoint: process.env.AWS_ENDPOINT_URL,
      credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY },
    });

for (const u of uploads) {
  const body = readFileSync(u.file);
  if (DRY_RUN) {
    console.log(`[dry-run] ${u.key} (${body.length} bytes, ${u.type})`);
    continue;
  }
  await client.send(
    new PutObjectCommand({
      Bucket: process.env.AWS_BUCKET_NAME,
      Key: u.key,
      Body: body,
      ContentType: u.type,
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );
  console.log(`uploaded ${u.key} (${body.length} bytes)`);
}
console.log(`${DRY_RUN ? "Would upload" : "Uploaded"} ${uploads.length} files.`);
