#!/usr/bin/env node
/**
 * Every URL this hub advertises must have something that answers it.
 *
 * WHY THIS EXISTS. Amora forks POSTed to `hub.regencivics.earth/api/feedback/ingest`
 * every fifteen minutes and nothing on this side ever listened. There was no
 * handler for that path, and the host `hub.regencivics.earth` has no DNS record
 * at all, so it was never even a 404. It went unnoticed for weeks because
 * nothing checks that an address we publish is an address we answer.
 *
 * A published URL is a promise. This is the cheapest possible enforcement of it.
 *
 * WHAT IT CHECKS
 *   1. Every `https://regencivics.earth/<path>` literal in the source resolves
 *      to either a client route in App.tsx or a server handler. An address the
 *      code joins from several strings, or fills in at run time, is read the
 *      way the code joins it (restOfAddress below). The source is every file
 *      under client/src, server, shared and scripts whose name ends in .ts,
 *      .tsx, .mjs, .js, .json, .txt or .md.
 *   2. Every `/api/...` literal in the fork-facing modules (shared/ and the
 *      hypha bridge) has a server handler. A literal here is a whole string
 *      made of letters, digits, slashes, dots, underscores, colons and
 *      hyphens.
 *   3. Any reference to a `hub.` subdomain is reported outright, because that
 *      host does not resolve.
 *
 * WHAT IT CANNOT SEE, AND WHAT HAPPENS THEN
 *   It does not claim to find every route. Express routers mounted with a
 *   prefix and tRPC procedures are not visible to a regex. An address it
 *   cannot place is UNRESOLVED, and unresolved FAILS, the same as an address
 *   with no answer. An address that is answered somewhere this file cannot
 *   see gets a line in STATIC_OK that says where.
 *
 * WHAT IT PASSES OVER BY RULE
 *   An address of one of these kinds is never compared with a route or a
 *   handler:
 *     - The bare host. It is the home page, or an address whose whole path
 *       arrives at run time (`https://regencivics.earth${path}`), and either
 *       way no path is written to look up. A path whose first piece arrives
 *       at run time is treated the same.
 *     - In check 1, a path that ends in a file extension. It names a file,
 *       such as a picture or a feed. Check 2 has no such rule: a fork calls
 *       the path, so a handler has to answer it, whatever its ending.
 *     - A path on the STATIC_OK list: the server sends it as a file, the
 *       build writes it, or a handler the list names writes it on request.
 *     - Stand-ins: a sentence that shows the form of a link, with a word where
 *       the address goes (STAND_INS below).
 *   The closing line counts each of these kinds, because
 *   zero-because-unmeasured and zero-because-clean are the same output and
 *   opposite facts.
 *
 * WHAT IT NEVER READS
 *   A file whose name has any other ending. An address on another of our
 *   hosts (up., core., assets. and the like). A line that starts with a
 *   comment mark. This file. Test files: an address in a test is a fixture
 *   nobody is sent to, and a handler registered in a test answers nobody. And
 *   in check 2, a string that holds more than the path, such as a query or a
 *   filled-in value.
 *   The closing line counts the test files and names other hosts, comment
 *   lines and this file. The first kind and the last are said here alone.
 *
 * Usage:  node scripts/check-advertised-endpoints.mjs
 * Exit:   0 when every address it looks up has an answer. 1 when one has no
 *         answer, or cannot be placed.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SCAN_DIRS = ["client/src", "server", "shared", "scripts"];
const FORK_FACING = ["shared", "server/lib/hypha-bridge"];

/** Files that try the code and are never served. */
const IS_TEST = /\.(test|spec)\.(ts|tsx|mjs|js)$/;

/**
 * Stand-ins. A sentence that shows the form of a link, with a word where the
 * address goes, names no page. Each line is one such sentence: the path as
 * written and the only file allowed to write it, so the same word anywhere
 * else still fails.
 */
const STAND_INS = [
  { path: "/path", file: "shared/siteContext.ts", why: "the Guide is shown a link's form as [Label](https://regencivics.earth/path)" },
];

/**
 * Paths that are answered somewhere this file does not look them up: the
 * server sends them as files, a prerender writes them, or a handler writes
 * them when they are asked for. A path behind a router this file cannot read
 * belongs here too, with a note saying what answers it.
 */
const STATIC_OK = [
  /^\/blog(\/|$)/,          // scripts/prerender-blog.mjs emits these
  /^\/llms(-full)?\.txt$/,  // handlers in server/lib/machineFileRoutes.ts: the first is written on each request, and the second answers with a redirect to it
  /^\/api\/trpc\/meta\.contract$/, // the `contract` procedure of the router mounted as `meta` (server/routes/meta.ts, server/routers.ts); shared/machinePages.test.ts holds both
  /^\/robots\.txt$/,
  /^\/sitemap\.xml$/,       // a handler in server/_core/index.ts writes it
  /^\/offline\.html$/,
  /^\/assets\//,
  /^\/images\//,
  // Two public tRPC queries the daily audit reads for the live state
  // (scripts/llm-audit/facts.json): events.livePause in server/routes/events.ts
  // and interopSessions.schedule in server/routes/interopSessions.ts. The
  // audit's own tests hold each name to the router that defines it.
  /^\/api\/trpc\/events\.livePause$/,
  /^\/api\/trpc\/interopSessions\.schedule$/,
];

function walk(dir, out = []) {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return out;
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "node_modules" || e.name === "dist" || e.name === ".git") continue;
      walk(rel, out);
    } else if (/\.(ts|tsx|mjs|js|json|txt|md)$/.test(e.name)) {
      out.push(rel);
    }
  }
  return out;
}

// This file names the broken host in its own header to explain why it exists,
// so without excluding itself the checker fails on its own documentation. It
// did, on the first clean run.
const SELF = "check-advertised-endpoints.mjs";
const scanned = SCAN_DIRS.flatMap((d) => walk(d)).filter((f) => !f.endsWith(SELF));
// Tests are left out of everything below: the addresses they name and the
// handlers they register. A handler path that only a test registers, such as
// a rate-limit fixture's /api/first, answers nobody.
const files = scanned.filter((f) => !IS_TEST.test(f));
const testFilesLeftOut = scanned.length - files.length;
const read = (f) => { try { return fs.readFileSync(path.join(ROOT, f), "utf8"); } catch { return ""; } };

// ── What the server answers ──────────────────────────────────────────────────
const serverPaths = new Set();
for (const f of files.filter((f) => f.startsWith("server"))) {
  const s = read(f);
  for (const m of s.matchAll(/\bapp\.(?:get|post|put|patch|delete|all|use)\(\s*["'`](\/[^"'`]*)["'`]/g)) {
    serverPaths.add(m[1]);
  }
}

// ── What the client routes ───────────────────────────────────────────────────
const clientPaths = new Set();
{
  const s = read("client/src/App.tsx");
  // Both spellings: path="/x" and path={"/x"}
  for (const m of s.matchAll(/path=\{?["'`](\/[^"'`]*)["'`]\}?/g)) clientPaths.add(m[1]);
}

/** Does a concrete path match a registered pattern, allowing :params? */
/**
 * Does a REAL router mount cover this path?
 *
 * A one-segment mount does not count. `app.use("/api", ...)` is middleware, not
 * a route, and treating it as cover made every unknown /api path "unresolved"
 * instead of failing. The gate then could not fail on the very case it was
 * built for: /api/feedback/ingest would have been swallowed exactly like this.
 * Caught by injecting a fake route and watching the gate stay green.
 */
function coveredByMount(p, patterns) {
  for (const sp of patterns) {
    const q = sp.replace(/\/+$/, "");
    if (q === "" || q === "/") continue;
    if (q.split("/").filter(Boolean).length < 2) continue; // one segment is middleware
    if (p === q || p.startsWith(q + "/")) return true;
  }
  return false;
}

function matches(concrete, patterns) {
  const c = concrete.replace(/\/+$/, "") || "/";
  for (const p of patterns) {
    const q = p.replace(/\/+$/, "") || "/";
    if (q === c) return true;
    if (!q.includes(":") && !q.includes("*")) continue;
    const rx = new RegExp("^" + q.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/:[A-Za-z0-9_]+/g, "[^/]+").replace(/\*/g, ".*") + "$");
    if (rx.test(c)) return true;
  }
  return false;
}

const fails = [];
const unresolved = [];
// What the closing line counts, as paths, each one once however many files
// write it. LOOKED UP: compared with the client's routes and the server's
// handlers. PASSED OVER: sent on by one of the rules in the loop below, with
// no comparison made.
const lookedUp = new Set();
const passedOver = {
  noPath: new Set(), // the bare host: the home page, or a path that arrives at run time
  fileEnding: new Set(), // the last piece ends in a file extension
  servedAsFile: new Set(), // on the STATIC_OK list
  standIn: new Set(), // on the STAND_INS list
};

// ── 1 + 3. Absolute internal URLs ────────────────────────────────────────────
/**
 * An address the code puts together when it runs.
 *
 * `https://regencivics.earth/events/${event.id}` ends the pattern below at
 * "/events/", which is no page. restOfAddress() reads on from where the
 * pattern stops, the way the code joins the address. In the examples the host
 * is left out.
 *
 *   - A string joined on with a plus sign is more fixed text.
 *       "/events" + "/archive"            is looked up as /events/archive
 *   - A value starts a new piece of the path when it comes right after a
 *     slash. It becomes FILLED, and the reading carries on through whatever
 *     follows it.
 *       `/events/${id}`                   is looked up as /events/~
 *       "/events/" + id + "/tickets"      is looked up as /events/~/tickets
 *   - A value anywhere else ends the address. After a whole piece it is a
 *     query, a hash or nothing, and the page is what stands before it.
 *       "/fund" + query, `/fund${hash}`   are looked up as /fund
 *
 * A FILLED piece matches a route that takes a value there ("/events/:id").
 *
 * scripts/check-advertised-endpoints.test.ts holds each form.
 */
const FILLED = "~";
const PATH_TEXT = /[a-zA-Z0-9\/_.:-]*/y;
const JOINED_ON = /["'`]\s*\+\s*/y;
const THEN_A_STRING = /\s*\+\s*["'`]/y;
const at = (rx, s, i) => {
  rx.lastIndex = i;
  return rx.exec(s);
};

/** Where the ${ whose brace opens at `open` closes, or -1. */
function closingBrace(s, open) {
  let depth = 0;
  for (let j = open; j < s.length; j++) {
    if (s[j] === "{") depth++;
    else if (s[j] === "}" && --depth === 0) return j;
  }
  return -1;
}

/**
 * Where a value written between plus signs ends: a name, a call, a lookup, or
 * anything in brackets. -1 when its end is out of sight.
 */
function endOfValue(s, from) {
  let depth = 0;
  for (let j = from; j < s.length && j < from + 400; j++) {
    const c = s[j];
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") {
      if (depth === 0) return j;
      depth--;
    } else if (depth === 0 && !/[\w$.?!]/.test(c)) return j;
  }
  return -1;
}

function restOfAddress(s, from, fixed) {
  let rest = "";
  let i = from;
  const atNewPiece = () => (fixed + rest).endsWith("/");
  const readOn = () => {
    const more = at(PATH_TEXT, s, i)[0];
    rest += more;
    i += more.length;
  };
  for (;;) {
    // A value inside a template string.
    if (s.startsWith("${", i)) {
      if (!atNewPiece()) break;
      rest += FILLED;
      const end = closingBrace(s, i + 1);
      if (end === -1) break;
      i = end + 1;
      readOn();
      continue;
    }
    // The string closes and a plus sign joins the next part on.
    const joined = at(JOINED_ON, s, i);
    if (!joined) break;
    i += joined[0].length;
    if (s[i] === '"' || s[i] === "'" || s[i] === "`") {
      // Another string: more fixed text.
      i += 1;
      readOn();
      continue;
    }
    // A value between plus signs. When its end is out of sight, or no string
    // follows it, the address is taken to stop at the value.
    if (!atNewPiece()) break;
    rest += FILLED;
    const end = endOfValue(s, i);
    const next = end === -1 ? null : at(THEN_A_STRING, s, end);
    if (!next) break;
    i = end + next[0].length;
    readOn();
  }
  return rest;
}
/** An address as the source writes it, for the report. */
const asWritten = (url) => url.replaceAll(FILLED, "${...}");

const seen = new Map(); // url -> every file that names it
for (const f of files) {
  const s = read(f);
  // Scheme optional on purpose. A welcome-aboard quest told every new member to
  // visit "regencivics.earth/foundations" with no https://, and the first version
  // of this checker did not see it because the regex demanded a scheme. Copy is
  // where bare hostnames live, and copy is what members read.
  // The host must be the apex or hub., NOT any subdomain. Without the
  // preceding boundary this matched assets.regencivics.earth/quests and
  // reported the CDN asset host as a missing app route: two false alarms on
  // the first triage, which is how a checker gets muted.
  for (const m of s.matchAll(/(?:^|[^A-Za-z0-9.-])(?:https:\/\/)?((?:hub\.)?regencivics\.earth(?:\/[a-zA-Z0-9\/_.:-]*)?)/g)) {
    // The address as the code joins it. A bare host followed by a value
    // (`https://regencivics.earth${path}`) gains nothing here: its whole path
    // arrives at run time.
    const rest = restOfAddress(s, m.index + m[0].length, m[1]);
    // Strip trailing prose punctuation. These hostnames appear mid-sentence in
    // copy, so "visit regencivics.earth/donate." captured the full stop as part
    // of the path and reported a route nobody wrote.
    const key = (m[1] + rest).replace(/[.,;:!?)\]]+$/, "");
    // A URL in a comment is documentation, not a promise. The same rule the
    // /api scan uses. Without it this gate failed on the sentence in
    // scripts/gate.mjs that explains why the gate exists, which is a checker
    // refusing its own reason for existing.
    const nl = s.lastIndexOf("\n", m.index);
    const eol = s.indexOf("\n", m.index);
    const line = s.slice(nl + 1, eol === -1 ? undefined : eol);
    if (/^\s*(\/\/|\*|\/\*|#|>)/.test(line)) continue;
    const namedIn = seen.get(key);
    if (!namedIn) seen.set(key, [f]);
    else if (!namedIn.includes(f)) namedIn.push(f);
  }
}

const slashes = (f) => f.replace(/\\/g, "/");

for (const [url, namedIn] of seen) {
  const where = namedIn.length <= 3 ? namedIn.join(", ") : `${namedIn.slice(0, 3).join(", ")} (and ${namedIn.length - 3} more)`;
  if (url.includes("hub.regencivics.earth")) {
    fails.push({ url, where, why: "the host hub.regencivics.earth has no DNS record; it cannot answer anything" });
    continue;
  }
  const p = (url.split("regencivics.earth")[1] || "/") || "/";
  // The bare host. It is the home page, or an address whose whole path
  // arrives at run time, and either way no path is written to look up.
  if (p === "/" || p === "") {
    passedOver.noPath.add("/");
    continue;
  }
  // The first piece of the path arrives at run time, so nothing fixed is left
  // to look up.
  if (p.startsWith("/" + FILLED)) {
    passedOver.noPath.add(p);
    continue;
  }
  if (STAND_INS.some((standIn) => standIn.path === p && namedIn.every((f) => slashes(f) === standIn.file))) {
    passedOver.standIn.add(p);
    continue;
  }
  // A last segment with a file extension is an ASSET, not a route. Dropping the
  // scheme requirement swept in 121 image filenames and buried the two real dead
  // links in noise, which is its own way of reporting nothing.
  if (/\.[a-zA-Z0-9]{2,5}$/.test(p)) {
    passedOver.fileEnding.add(p);
    continue;
  }
  if (STATIC_OK.some((rx) => rx.test(p))) {
    passedOver.servedAsFile.add(p);
    continue;
  }
  lookedUp.add(p);
  if (p.startsWith("/api/")) {
    if (!matches(p, serverPaths)) {
      // A prefix mount (app.use("/api/trpc", router)) hides the rest, so this
      // checker cannot say yes or no. That fails too: see the header.
      if (coveredByMount(p, serverPaths)) {
        unresolved.push({ url, where, why: "under a mounted prefix; a regex cannot see the sub-route" });
      } else {
        fails.push({ url, where, why: "no server handler answers this path" });
      }
    }
    continue;
  }
  if (!matches(p, clientPaths) && !matches(p, serverPaths)) {
    unresolved.push({ url, where, why: "no client route or server handler matches it" });
  }
}

// ── 2. Fork-facing /api literals ─────────────────────────────────────────────
for (const dir of FORK_FACING) {
  for (const f of walk(dir)) {
    if (IS_TEST.test(f)) continue;
    const s = read(f);
    // A dot is part of a path: a feed such as /api/federation/projects.json is
    // looked up like any other, with no rule for file extensions here.
    for (const m of s.matchAll(/["'`](\/api\/[a-zA-Z0-9/_.:-]+)["'`]/g)) {
      // A path DESCRIBED in a comment is not a path PROMISED by code.
      // `/api/platform/info` appears here only in prose, once saying a job
      // "used to read" it, and the gate called both mentions a broken promise.
      // A checker that cannot tell history from a claim is a checker that
      // gets muted.
      const nl = s.lastIndexOf("\n", m.index);
      const eol = s.indexOf("\n", m.index);
      const line = s.slice(nl + 1, eol === -1 ? undefined : eol);
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue;
      const p = m[1];
      if (STATIC_OK.some((rx) => rx.test(p))) {
        passedOver.servedAsFile.add(p);
        continue;
      }
      lookedUp.add(p);
      if (matches(p, serverPaths)) continue;
      if (coveredByMount(p, serverPaths)) {
        unresolved.push({ url: p, where: f, why: "under a mounted prefix; a regex cannot see the sub-route" });
        continue;
      }
      fails.push({ url: p, where: f, why: "fork-facing path with no server handler" });
    }
  }
}

// ── Report ───────────────────────────────────────────────────────────────────
const plural = (n, s) => `${n} ${s}${n === 1 ? "" : s.endsWith("s") ? "es" : "s"}`;

if (fails.length) {
  console.log(`\n\u2717 advertised-endpoints: ${plural(fails.length, "address")} this hub publishes with nothing to answer.\n`);
  for (const f of fails) {
    console.log(`  ${asWritten(f.url)}`);
    console.log(`    named in : ${f.where}`);
    console.log(`    problem  : ${f.why}\n`);
  }
}

// An address this checker cannot place fails the run, the same as one with no
// answer. Printed in full: a list cut short hides the ones after the cut.
if (unresolved.length) {
  console.log(`\n\u2717 advertised-endpoints: ${plural(unresolved.length, "address")} NOT RESOLVED by this checker.\n`);
  for (const u of unresolved) {
    console.log(`  ${asWritten(u.url)}`);
    console.log(`    named in : ${u.where}`);
    console.log(`    problem  : ${u.why}\n`);
  }
  console.log("  Give the address a route or a handler, or correct it. If something this file");
  console.log("  cannot see does answer it, add a line to STATIC_OK that says where.\n");
}

// One sentence: what was looked up, and what was passed over by rule.
if (!fails.length && !unresolved.length) {
  const { noPath, fileEnding, servedAsFile, standIn } = passedOver;
  console.log(
    `\u2713 advertised-endpoints: ${plural(lookedUp.size, "address")} looked up among ` +
    `${plural(clientPaths.size, "client route")} and ${plural(serverPaths.size, "server handler")}, each with an answer; ` +
    `${noPath.size + fileEnding.size + servedAsFile.size + standIn.size} passed over by rule ` +
    `(${noPath.size} home page or path set at run time, ${fileEnding.size} with a file extension, ` +
    `${servedAsFile.size} sent as a file or written by the build, ${plural(standIn.size, "stand-in")}); ` +
    `other hosts, comment lines, this script and ${plural(testFilesLeftOut, "test file")} left out.`,
  );
}

process.exit(fails.length || unresolved.length ? 1 : 0);
