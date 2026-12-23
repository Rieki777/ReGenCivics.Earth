#!/usr/bin/env node
/**
 * Link + anchor integrity guard (ship gate).
 *
 * Scans client/src for internal navigation targets and in-page anchors, then
 * verifies every one resolves:
 *   - internal route links must match a <Route path> in the app route trees
 *     (client/src/App.tsx for the main site, plus client/src/pages/core/CoreApp.tsx
 *     for the core.regencivics.earth subdomain), or be a real static file under
 *     client/public.
 *   - United Planet's game (client/src/pages/up/) is its own app with its own
 *     route tree (pages/up/UpApp.tsx, ADR-81). Its links are relative to its
 *     router base, so a link in pages/up/ resolves against that tree only, and
 *     a /up/... link anywhere resolves against it with /up taken off.
 *   - #fragment links must have a matching id / name / getElementById somewhere
 *     in the source (a place they can land).
 *
 * Exits 1 (fails the gate) if any unresolved link or dangling anchor is found
 * that is not in the allowlist. Exits 0 when clean.
 *
 * Run: node scripts/audit-links.mjs
 * Self-contained: uses only node:fs, no repo imports (the repo package.json
 * trips node's package self-resolution, so do not `require` repo modules here).
 */
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, extname, resolve, relative, sep } from "node:path";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = join(repo, "client/src");
const publicDir = join(repo, "client/public");
// Every file that declares a <Route path> route tree. The CORE subdomain
// (core.regencivics.earth) has its own Switch in CoreApp.tsx, so its routes
// (/faith, /donate, /elders, ...) live there, not in App.tsx. They are real
// routes on that host; the main site never links to them.
const routeFiles = [join(srcDir, "App.tsx"), join(srcDir, "pages/core/CoreApp.tsx")];

// --- Allowlist: links that are known-acceptable and should not fail the gate.
// Keep this short and justified. Each entry is matched against the raw link.
const ALLOW = [
  // A calendar feed, served by Express (server/routes/calendarFeed.ts), not a
  // client <Route>; production answers it with text/calendar (2026-10-14).
  "/calendar/interop-circle.ics",
];

// United Planet's game: its own route tree, and the path the hub mounts it at
// (UP_PATH_BASE in shared/upRoutes.ts; on up.regencivics.earth the base is "").
const upRouteFile = join(srcDir, "pages/up/UpApp.tsx");
const upDir = "client/src/pages/up/";
const UP_PATH_BASE = "/up";

// --- 1. Build a route table from each route tree's <Route path="..."> decls.
function routeTable(files) {
  const statics = new Set();
  const params = [];
  for (const rf of files) {
    if (!existsSync(rf)) continue;
    const routeSrc = readFileSync(rf, "utf8");
    for (const m of routeSrc.matchAll(/<Route\s+path=(?:\{)?["'`]([^"'`]+)["'`]/g)) {
      const p = m[1];
      if (p.includes(":")) {
        const rx =
          "^" +
          p.replace(/:[^/]+\?/g, "[^/]*").replace(/:[^/]+/g, "[^/]+").replace(/\//g, "\\/") +
          "\\/?$";
        params.push(new RegExp(rx));
      } else {
        statics.add((p.replace(/\/$/, "") || "/"));
      }
    }
  }
  return { statics, params };
}
const hubTree = routeTable(routeFiles);
const upTree = routeTable([upRouteFile]);
const staticRoutes = hubTree.statics;
const paramMatchers = hubTree.params;

// --- 2. Walk source files.
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.endsWith(".bak")) continue;
    const fp = join(dir, name);
    const st = statSync(fp);
    if (st.isDirectory()) walk(fp, out);
    else if ([".tsx", ".ts", ".jsx"].includes(extname(name)) && !name.endsWith(".d.ts")) out.push(fp);
  }
  return out;
}
const files = walk(srcDir);

// --- 3. Collect anchor landing targets and link/anchor references.
const anchorTargets = new Set();
const linkRefs = []; // {file,line,raw,path,hash}
const anchorRefs = []; // {file,line,raw,hash}

const linkPatterns = [
  /\b(?:href|to)\s*=\s*["'`](\/[^"'`]*)["'`]/g,
  /\b(?:href|to)\s*=\s*\{\s*["'`](\/[^"'`{}]*)["'`]\s*\}/g,
  /\b(?:setLocation|navigate|push|replace|setHref)\(\s*["'`](\/[^"'`]*)["'`]/g,
  /<Redirect\s+to=["'`](\/[^"'`]*)["'`]/g,
  /\bhref\s*=\s*["'`](#[^"'`]*)["'`]/g,
];

for (const f of files) {
  const text = readFileSync(f, "utf8");
  const rel = relative(repo, f).split(sep).join("/");
  for (const m of text.matchAll(/\bid\s*=\s*["'`]([A-Za-z0-9_-]+)["'`]/g)) anchorTargets.add(m[1]);
  for (const m of text.matchAll(/\bid\s*=\s*\{\s*["'`]([A-Za-z0-9_-]+)["'`]\s*\}/g)) anchorTargets.add(m[1]);
  for (const m of text.matchAll(/\bname\s*=\s*["'`]([A-Za-z0-9_-]+)["'`]/g)) anchorTargets.add(m[1]);
  for (const m of text.matchAll(/getElementById\(\s*["'`]([A-Za-z0-9_-]+)["'`]/g)) anchorTargets.add(m[1]);

  const lineOf = (idx) => text.slice(0, idx).split("\n").length;
  for (const re of linkPatterns) {
    for (const m of text.matchAll(re)) {
      const val = m[1];
      const line = lineOf(m.index);
      if (val.startsWith("#")) anchorRefs.push({ file: rel, line, raw: val, hash: val.slice(1) });
      else {
        const [path, hash] = val.split("#");
        linkRefs.push({ file: rel, line, raw: val, path: path.replace(/\/$/, "") || "/", hash: hash || null });
      }
    }
  }
}

// --- 4. Validation helpers.
const externalPrefixes = ["http://", "https://", "mailto:", "tel:", "//", "data:", "blob:"];
const apiPrefix = (p) => /^\/(api|assets|sw\.js|registerSW)/.test(p);
const hasFileExt = (p) => /\.[a-z0-9]{2,5}$/i.test(p.split("?")[0]);
const publicFileExists = (p) => existsSync(join(publicDir, p.split("?")[0].replace(/^\//, "")));
const isDynamic = (raw) => raw.includes("${") || raw.includes("{"); // template/computed segment

function routeResolves(l) {
  const p = l.path;
  if (externalPrefixes.some((x) => p.startsWith(x))) return true;
  if (apiPrefix(p)) return true;
  // Static-file link (has an extension): must exist under client/public.
  if (hasFileExt(p)) return publicFileExists(p);
  // Build the concrete candidate path: drop hash/query, replace any ${...}
  // template segment with a placeholder so it can be matched against :param
  // routes. This is the ONLY path tested. A sub-path of an exact static route
  // (e.g. /campaigns/<id> under the exact /campaigns) must NOT pass, so there
  // is deliberately no "prefix" shortcut here.
  const base = (isDynamic(l.raw) ? l.raw : p).split("#")[0].split("?")[0];
  const candidate = base.replace(/\$\{[^}]*\}/g, "x").replace(/\/$/, "") || "/";
  const inTree = (tree, path) => tree.statics.has(path) || tree.params.some((rx) => rx.test(path));
  // United Planet's pages link relative to their own router base; a link with
  // the hub's /up mount in front (from the hub, or a UP test that renders under
  // that base) resolves the same way once the mount is taken off.
  const viaMount = candidate === UP_PATH_BASE || candidate.startsWith(UP_PATH_BASE + "/");
  if (viaMount || l.file.startsWith(upDir)) {
    return inTree(upTree, viaMount ? candidate.slice(UP_PATH_BASE.length) || "/" : candidate);
  }
  return inTree(hubTree, candidate);
}

const allowed = (raw) => ALLOW.some((a) => raw === a || raw.startsWith(a));

const uniq = (arr, key) => {
  const seen = new Set();
  return arr.filter((x) => (seen.has(key(x)) ? false : seen.add(key(x))));
};

const badLinks = uniq(
  linkRefs.filter((l) => l.path.startsWith("/") && !routeResolves(l) && !allowed(l.raw)),
  (x) => x.raw + x.file + x.line
);
const badAnchors = uniq(
  anchorRefs.filter((a) => a.hash && !/^[0-9]/.test(a.hash) && !anchorTargets.has(a.hash) && !allowed(a.raw)),
  (x) => x.raw + x.file + x.line
);
const badCrossPageAnchors = uniq(
  linkRefs.filter((l) => l.hash && !/^[0-9]/.test(l.hash) && !anchorTargets.has(l.hash)),
  (x) => x.raw + x.file + x.line
);

// --- 5. Report + exit code.
console.log("Link + anchor integrity guard");
console.log(
  `  files=${files.length} routes=${staticRoutes.size}+${paramMatchers.length}param ` +
    `up=${upTree.statics.size}+${upTree.params.length}param ` +
    `links=${linkRefs.length} anchors=${anchorRefs.length} targets=${anchorTargets.size}`
);

let failed = false;
function report(title, items, fmt) {
  if (items.length === 0) return;
  failed = true;
  console.log(`\n✗ ${title}: ${items.length}`);
  for (const it of items) console.log("    " + fmt(it));
}
report("Internal links to routes that do not exist", badLinks, (l) => `${l.raw}  <-  ${l.file}:${l.line}`);
report("Same-page anchors with no matching id/name", badAnchors, (a) => `${a.raw}  <-  ${a.file}:${a.line}`);
report("Cross-page anchor fragments not found anywhere", badCrossPageAnchors, (a) => `${a.raw}  <-  ${a.file}:${a.line}`);

if (failed) {
  console.log("\nGATE FAILED. Fix the links above, or add a justified entry to ALLOW in scripts/audit-links.mjs.");
  process.exit(1);
}
console.log("\n✓ All internal links and anchors resolve.");
process.exit(0);
