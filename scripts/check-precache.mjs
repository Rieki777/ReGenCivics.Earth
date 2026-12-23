/**
 * check-precache.mjs
 *
 * Gate script, run after `pnpm build`: reads the list of files the service
 * worker downloads ahead of time (its precache) out of dist/public/sw.js and
 * fails when it holds anything but scripts and stylesheets, holds an admin
 * page, misses the entry script, or grows past the budget.
 *
 * Why: until 2026-12-23 the list was every script, picture and font in the
 * build, 763 files and about 96 MB, fetched by each new visitor's phone once
 * the page was up (ADR-90). scripts/precacheList.ts now chooses the files;
 * this makes sure nothing widens the list again without someone noticing.
 *
 * Raising the budget is a decision: say why in the commit. A page added to
 * PRECACHE_PAGES costs every new visitor its code.
 *
 * Run: node scripts/check-precache.mjs [dist/public]
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

/** Gzip bytes (level 6, as the server's compression middleware sends). */
const BUDGET_GZIP_BYTES = 900 * 1024;

const dir = path.resolve(process.argv[2] || "dist/public");
const swPath = path.join(dir, "sw.js");
if (!fs.existsSync(swPath)) {
  console.error(`check-precache: no ${swPath}; run pnpm build first`);
  process.exit(1);
}
const sw = fs.readFileSync(swPath, "utf8");
const urls = [...sw.matchAll(/\burl:"([^"]+)"/g)].map((m) => m[1]);
const problems = [];
if (urls.length === 0) problems.push("found no precache list in sw.js");

for (const u of urls) {
  if (!/^assets\/[^/]+\.(js|css)$/.test(u)) problems.push(`${u} is not a script or stylesheet from assets/`);
  else if (/^assets\/Admin/.test(u)) problems.push(`${u} looks like an admin page`);
  else if (!fs.existsSync(path.join(dir, u))) problems.push(`${u} is listed but not in the build`);
}

const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
const entry = /<script[^>]*\btype="module"[^>]*\bsrc="\/(assets\/[^"]+\.js)"/.exec(html)?.[1];
if (!entry) problems.push("found no entry script in index.html");
else if (!urls.includes(entry)) problems.push(`the entry script ${entry} is not precached`);

// Push notifications live in a separate file the worker imports (vite.config.ts).
const push = /importScripts\("([^"]+)"\)/.exec(sw)?.[1];
if (!push) problems.push("sw.js no longer imports the push worker");
else if (!fs.existsSync(path.join(dir, push))) problems.push(`sw.js imports ${push}, which is not in the build`);

let raw = 0;
let gz = 0;
let css = 0;
for (const u of urls) {
  const file = path.join(dir, u);
  if (!fs.existsSync(file)) continue;
  const buf = fs.readFileSync(file);
  raw += buf.length;
  gz += zlib.gzipSync(buf, { level: 6 }).length;
  if (u.endsWith(".css")) css++;
}
console.log(`Precache: ${urls.length} files (${urls.length - css} scripts, ${css} stylesheets), ${(raw / 1024).toFixed(0)} KB, ${(gz / 1024).toFixed(0)} KB gzip; budget ${(BUDGET_GZIP_BYTES / 1024).toFixed(0)} KB gzip`);
if (gz > BUDGET_GZIP_BYTES) problems.push(`over budget by ${((gz - BUDGET_GZIP_BYTES) / 1024).toFixed(1)} KB gzip`);

if (problems.length) {
  console.error(`\n${problems.map((p) => `  ✗ ${p}`).join("\n")}\n\nSee scripts/precacheList.ts and the header of scripts/check-precache.mjs.`);
  process.exit(1);
}
