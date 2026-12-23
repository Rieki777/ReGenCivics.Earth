/**
 * check-first-load-js.mjs
 *
 * Gate script, run after `pnpm build`: adds up the JavaScript every page of
 * regencivics.earth loads before it can paint (the entry script and the
 * chunks index.html modulepreloads) and fails when it grows past the budget.
 *
 * Why: on 2026-12-17 the first load was 1.7 MB of JavaScript (about 550 KB
 * compressed), most of it Sentry, TipTap and ProseMirror pulled in by a loose
 * chunk rule plus menus and dialogs nobody had opened. Phones on slow networks
 * waited about 6 seconds for anything to paint (ADR-83). Nothing failed when
 * it crept up, so this does.
 *
 * Raising the budget is a decision: say why in the commit. Before raising it,
 * see whether the new code can wait (client/src/components/AfterPageIdle.tsx,
 * a lazy import mounted on open) or belongs in a page's own chunk.
 *
 * Run: node scripts/check-first-load-js.mjs [dist/public]
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

/** Gzip bytes (level 6, as the server's compression middleware sends). */
const BUDGET_GZIP_BYTES = 255 * 1024;

const dir = path.resolve(process.argv[2] || "dist/public");
const indexPath = path.join(dir, "index.html");
if (!fs.existsSync(indexPath)) {
  console.error(`check-first-load-js: no ${indexPath}; run pnpm build first`);
  process.exit(1);
}
const html = fs.readFileSync(indexPath, "utf8");
const files = new Set();
for (const m of html.matchAll(/<script[^>]*\btype="module"[^>]*\bsrc="\/(assets\/[^"]+\.js)"/g)) files.add(m[1]);
for (const m of html.matchAll(/<link[^>]*\brel="modulepreload"[^>]*\bhref="\/(assets\/[^"]+\.js)"/g)) files.add(m[1]);
if (files.size === 0) {
  console.error("check-first-load-js: found no entry script in index.html");
  process.exit(1);
}

let raw = 0;
let gz = 0;
const rows = [];
for (const f of files) {
  const buf = fs.readFileSync(path.join(dir, f));
  const g = zlib.gzipSync(buf, { level: 6 }).length;
  raw += buf.length;
  gz += g;
  rows.push(`  ${f.padEnd(44)} ${(buf.length / 1024).toFixed(0).padStart(6)} KB  ${(g / 1024).toFixed(0).padStart(5)} KB gzip`);
}
console.log("First-load JavaScript (every page, before paint):");
console.log(rows.join("\n"));
console.log(`  total ${(raw / 1024).toFixed(0)} KB, ${(gz / 1024).toFixed(0)} KB gzip; budget ${(BUDGET_GZIP_BYTES / 1024).toFixed(0)} KB gzip`);
if (gz > BUDGET_GZIP_BYTES) {
  console.error(`\nOver budget by ${((gz - BUDGET_GZIP_BYTES) / 1024).toFixed(1)} KB gzip. See the header of scripts/check-first-load-js.mjs.`);
  process.exit(1);
}
