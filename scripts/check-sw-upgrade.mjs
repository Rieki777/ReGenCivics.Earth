/**
 * The service worker's upgrade, in a real browser (ADR-92).
 *
 *   node scripts/check-sw-upgrade.mjs <old build folder> <new build folder>
 *
 * Each folder holds a built app as `pnpm build` leaves it (dist/index.js and
 * dist/public). A new worker reaches every open tab of every visitor, so
 * this runs a real upgrade the way a phone meets one:
 *
 * 1. A first visit to the old build, to count what it downloads.
 * 2. A returning visitor on the old build: its worker installed, three tabs
 *    open (the home page, a week board and /apply, someone typing in both).
 * 3. The new build at the same address, as a deploy does, and the visitor
 *    comes back to the home tab.
 * 4. A first visit to the new build.
 * 5. The deploy after this one, under the new build's own reload rule: a
 *    member halfway through a forum post hides the tab, the next deploy
 *    lands (the same build, its worker changed by a comment), and they come
 *    back, hide it again, then go to another page.
 *
 * It fails unless the home tab reloads exactly once and the week board holds
 * its reload and offers the refresh button with the words still in the field;
 * nothing that isn't an /api call answers 404 or 5xx; no page throws or shows
 * the error screen; the precache then holds exactly the new worker's list and
 * no picture; a push message still shows a notification; the new build's
 * first visit downloads no picture the page didn't ask for; and in step 5 the
 * post keeps its words through the deploy and a hidden tab, the button shows
 * at the top of the screen, and the next page takes the update. Steps 2 and 3
 * run the old build's rule, since the open page decides: what /apply does
 * there is reported, not judged.
 *
 * No database: the pages draw without one, and /api calls fail quietly, as in
 * CI's other browser check. Step 5 needs a member for the forum's composer, so
 * the proxy answers the sign-in call (auth.me) with one.
 * .github/workflows/sw-upgrade.yml builds the base branch and the change and
 * runs this on GitHub.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const argv = process.argv.slice(2);
/**
 * --live <site>: the new build is the live site. The browser reaches the
 * site's name through the proxy (Chromium's host-resolver rule), so one
 * address holds the old build's worker first and the live site after, as a
 * returning visitor's phone has them. Steps 2 and 3 then keep only the home
 * tab, and step 5 is skipped: it needs a build of this change.
 */
const LIVE = argv[1] === "--live" && argv[2] ? new URL(argv[2]) : null;
const OLD = argv[0] && path.resolve(argv[0]);
const NEW = LIVE ? null : argv[1] && path.resolve(argv[1]);
if (!OLD || (!NEW && !LIVE)) {
  console.error("usage: node scripts/check-sw-upgrade.mjs <old build folder> <new build folder | --live https://site>");
  process.exit(2);
}
const PORT = 4310; // the address the browser sees; it stays the same across the deploy
const BACKEND = 4311; // where the server of the moment listens
const BASE = LIVE ? `http://${LIVE.hostname}` : `http://localhost:${PORT}`;
/** True once the deploy has happened in --live mode: the proxy forwards to the live site. */
let upstreamLive = false;
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
const PICTURE = /\.(webp|png|jpe?g|gif|svg|avif|ico)$/i;
const ERROR_SCREEN = "Something went wrong";
const REFRESH_LABEL = "New version ready, refresh";
const BOARD = "/season2/week/4";
const WORDS = "Words typed before the update";
const POST_WORDS = "Half a forum post, still being written";

const failures = [];
const notes = [];
const fail = (what) => { failures.push(what); console.log(`✗ ${what}`); };
const pass = (what) => console.log(`✓ ${what}`);
const note = (what) => { notes.push(what); console.log(`· ${what}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;

// ── A proxy in front of the server: every request the pages and the worker
// make, with its status and the bytes that crossed the wire. ────────────────
const requests = [];
let phase = "start";
/** Step 5: answer the sign-in call with a member, so the forum composer opens without a database. */
let signedIn = false;
/** Step 5: serve the same build's worker changed by a comment, as the next deploy. */
let nextDeploy = false;
const MEMBER = { id: 9901, openId: "sw-upgrade-check", name: "Upgrade Check", email: "check@example.org", role: "user", loginMethod: "email" };

/**
 * The live site's headers, for the same site reached over http through the
 * proxy: without its https-only rules, which would send the browser past the
 * proxy, and with its own links rewritten to the http address.
 */
function overHttp(headers) {
  const out = { ...headers };
  delete out["strict-transport-security"];
  for (const name of ["content-security-policy", "content-security-policy-report-only"]) {
    if (out[name]) out[name] = String(out[name]).replace(/\s*(upgrade-insecure-requests|block-all-mixed-content)\s*;?/g, "");
  }
  if (out.location) out.location = String(out.location).replace(`https://${LIVE.host}`, BASE);
  return out;
}

/**
 * Every tRPC call while a member is signed in: auth.me answers with MEMBER,
 * and a "Please login" from a procedure that needs the database becomes a
 * plain server error, since the app sends anyone who gets one to sign in.
 * Everything else passes through.
 */
function answerSignIn(req, res) {
  const url = new URL(req.url, BASE);
  const procedures = url.pathname.replace("/api/trpc/", "").split(",");
  const headers = { ...req.headers };
  delete headers["accept-encoding"];
  const upstream = http.request({ host: "127.0.0.1", port: BACKEND, method: req.method, path: req.url, headers }, (up) => {
    let body = "";
    up.setEncoding("utf8");
    up.on("data", (d) => { body += d; });
    up.on("end", () => {
      const me = { result: { data: { json: MEMBER } } };
      const failed = (p) => ({ error: { json: { message: "no database in this check", code: -32603, data: { code: "INTERNAL_SERVER_ERROR", httpStatus: 500, path: p } } } });
      const answer = (p, item) => (p === "auth.me" ? me : item ?? failed(p));
      const signedOut = (item) =>
        JSON.parse(
          JSON.stringify(item ?? null)
            .replaceAll("Please login (10001)", "no database in this check")
            .replaceAll('"UNAUTHORIZED"', '"INTERNAL_SERVER_ERROR"')
            .replaceAll('"httpStatus":401', '"httpStatus":500')
            .replaceAll("-32001", "-32603"),
        );
      const batch = url.searchParams.has("batch");
      let out;
      try {
        const parsed = JSON.parse(body);
        out = Array.isArray(parsed) ? procedures.map((p, i) => answer(p, signedOut(parsed[i]))) : procedures[0] === "auth.me" ? me : signedOut(parsed);
      } catch {
        out = batch ? procedures.map((p) => answer(p)) : answer(procedures[0]);
      }
      const text = JSON.stringify(out);
      const status = !batch && procedures[0] === "auth.me" ? 200 : up.statusCode === 401 ? 500 : (up.statusCode ?? 200);
      res.writeHead(status, { "content-type": "application/json", "content-length": Buffer.byteLength(text), "cache-control": "no-store" });
      res.end(text);
    });
  });
  upstream.on("error", () => { res.writeHead(502); res.end(); });
  req.pipe(upstream);
}

const proxy = http.createServer((req, res) => {
  const row = { phase, path: req.url ?? "", status: 0, bytes: 0, dest: String(req.headers["sec-fetch-dest"] ?? ""), logged: false };
  const done = (status) => {
    if (row.logged) return;
    row.logged = true;
    row.status ||= status;
    requests.push(row);
  };
  if (signedIn && (req.url ?? "").startsWith("/api/trpc/")) {
    done(200);
    return answerSignIn(req, res);
  }
  if (nextDeploy && (req.url ?? "").split("?")[0] === "/sw.js") {
    const text = `${fs.readFileSync(path.join(NEW, "dist", "public", "sw.js"), "utf8")}\n// the next deploy\n`;
    res.writeHead(200, { "content-type": "text/javascript", "content-length": Buffer.byteLength(text), "cache-control": "no-cache" });
    res.end(text);
    row.bytes = Buffer.byteLength(text);
    return done(200);
  }
  const target = upstreamLive
    ? { mod: https, opts: { host: LIVE.hostname, port: 443, servername: LIVE.hostname, headers: { ...req.headers, host: LIVE.host } } }
    : { mod: http, opts: { host: "127.0.0.1", port: BACKEND, headers: req.headers } };
  const upstream = target.mod.request(
    { ...target.opts, method: req.method, path: req.url },
    (up) => {
      row.status = up.statusCode ?? 0;
      res.writeHead(row.status, upstreamLive ? overHttp(up.headers) : up.headers);
      up.on("data", (chunk) => { row.bytes += chunk.length; });
      up.pipe(res);
      up.on("end", () => done(row.status));
      up.on("close", () => done(row.status));
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
    done(502);
  });
  req.pipe(upstream);
});
await new Promise((r) => proxy.listen(PORT, r));

// ── The server of the moment ────────────────────────────────────────────────
let server = null;
let serverLog = "";
const portFree = (port) =>
  new Promise((resolve) => {
    const s = net.connect(port, "127.0.0.1");
    s.on("connect", () => { s.destroy(); resolve(false); });
    s.on("error", () => resolve(true));
  });

async function stopServer() {
  if (!server) return;
  const exited = new Promise((r) => server.once("exit", r));
  server.kill();
  await exited;
  server = null;
  for (let i = 0; i < 50 && !(await portFree(BACKEND)); i++) await sleep(100);
}

/** --live: the deploy is the live site taking the address over. */
let liveManifest = [];
async function goLive() {
  await stopServer();
  upstreamLive = true;
  const text = await fetch(`${LIVE.origin}/sw.js`, { cache: "no-store" }).then((r) => r.text());
  liveManifest = [...text.matchAll(/\burl:"([^"]+)"/g)].map((m) => m[1]);
  console.log(`  serving the live site, ${LIVE.origin}, whose worker precaches ${liveManifest.length} files`);
}

async function serve(root, label) {
  await stopServer();
  serverLog = "";
  server = spawn(process.execPath, [path.join(root, "dist", "index.js")], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(BACKEND),
      NODE_ENV: "production",
      APP_URL: BASE,
      JWT_SECRET: process.env.JWT_SECRET || "ci-test-secret",
      DATABASE_URL: process.env.DATABASE_URL || "mysql://test:test@localhost:3306/test",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (d) => { serverLog += d; });
  server.stderr.on("data", (d) => { serverLog += d; });
  // Answering with this build's own worker is how we know it is this build.
  const want = fs.readFileSync(path.join(root, "dist", "public", "sw.js"), "utf8");
  for (let i = 0; i < 90; i++) {
    const got = await fetch(`http://127.0.0.1:${BACKEND}/sw.js`).then((r) => (r.ok ? r.text() : ""), () => "");
    if (got === want) { console.log(`  serving the ${label} build`); return; }
    await sleep(1000);
  }
  console.error(serverLog.split("\n").slice(-30).join("\n"));
  throw new Error(`the ${label} build's server did not answer on ${BACKEND}`);
}

/** The urls the new build's worker precaches. */
const newManifest = () =>
  LIVE ? liveManifest : [...fs.readFileSync(path.join(NEW, "dist", "public", "sw.js"), "utf8").matchAll(/\burl:"([^"]+)"/g)].map((m) => m[1]);

// ── Browser helpers ─────────────────────────────────────────────────────────
const profiles = [];
const openContexts = [];
async function launch({ returning }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sw-upgrade-"));
  profiles.push(dir);
  // A profile on disk, not an incognito context: an incognito one has a
  // small storage quota, and the old worker needs about 100 MB. Chromium
  // itself, not the default headless shell, which refuses notification
  // permission even when it is granted, so no push could ever show.
  const args = LIVE
    ? [
        `--host-resolver-rules=MAP ${LIVE.hostname} 127.0.0.1:${PORT}`,
        `--unsafely-treat-insecure-origin-as-secure=${BASE}`,
        "--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable",
      ]
    : [];
  const context = await chromium.launchPersistentContext(dir, { ...PHONE, channel: "chromium", serviceWorkers: "allow", args });
  if (returning) await context.addInitScript(() => localStorage.setItem("regen-intro-seen", "true"));
  openContexts.push(context);
  context.on("close", () => openContexts.splice(openContexts.indexOf(context), 1));
  return context;
}

/** Collects what goes wrong on a page from now on. */
function watch(page, name) {
  const w = { name, errors: [], navigations: 0 };
  page.on("pageerror", (e) => {
    const said = String(e).split("\n")[0];
    if (!/ViewTransition|Transition was (aborted|skipped)/.test(said)) w.errors.push(said);
  });
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) w.navigations++; });
  return w;
}

/**
 * Asks the page `fn` every half second until it answers truthy, and returns
 * the answer. page.waitForFunction would not do: it doesn't wait for an
 * async function's promise, which is truthy, so it returns at once.
 */
async function poll(page, fn, ms, what) {
  const end = Date.now() + ms;
  for (;;) {
    const got = await page.evaluate(fn).catch(() => null);
    if (got) return got;
    if (Date.now() > end) throw new Error(`waited ${ms / 1000} s for ${what}`);
    await sleep(500);
  }
}

/** Waits until the page's registration has an active worker, its install (and precache) done. */
const workerReady = (page, ms) =>
  poll(
    page,
    async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      return !!reg?.active && reg.active.state === "activated" && !reg.installing && !reg.waiting;
    },
    ms,
    "the worker to install",
  );

/** Waits until the proxy has seen no request for `quietMs`, at most `maxMs`. */
async function networkQuiet(quietMs = 3000, maxMs = 40_000) {
  const end = Date.now() + maxMs;
  let seen = requests.length;
  let since = Date.now();
  while (Date.now() < end) {
    await sleep(250);
    if (requests.length !== seen) { seen = requests.length; since = Date.now(); }
    else if (Date.now() - since >= quietMs) return;
  }
}

/** Everything in Cache Storage, and the origin's storage use. */
const cacheReport = (page) =>
  page.evaluate(async () => {
    const out = {};
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      const keys = await cache.keys();
      let bytes = 0;
      const paths = [];
      for (const req of keys) {
        const res = await cache.match(req);
        bytes += res ? (await res.blob()).size : 0;
        paths.push(new URL(req.url).pathname.slice(1));
      }
      out[name] = { files: keys.length, bytes, paths };
    }
    const { usage } = await navigator.storage.estimate();
    return { caches: out, usage };
  });
const pictures = (report, name) => (report.caches[name]?.paths ?? []).filter((p) => /\.(webp|png|jpe?g|gif|svg|avif|ico)$/i.test(p)).length;
const precacheName = (report) => Object.keys(report.caches).find((n) => n.includes("-precache-"));

/** Puts words in the page's first visible text field and leaves the cursor there. */
async function typeIntoAField(page) {
  // In the page's own content, not the header's search.
  const field = page.locator("main").locator("textarea:visible, input[type=text]:visible, input:not([type]):visible").first();
  if (await field.count()) {
    await field.click();
    await field.fill(WORDS);
    return { added: false };
  }
  // The week board draws its cards from the server; with no database it has
  // no field. The reload rule only asks whether a field has focus.
  await page.evaluate((words) => {
    const t = document.createElement("textarea");
    t.id = "sw-upgrade-field";
    t.value = words;
    document.body.append(t);
    t.focus();
  }, WORDS);
  return { added: true };
}

const focusedWords = (page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    return a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement ? a.value : null;
  });

/**
 * Hides `page` by bringing `other` to the front, as switching tabs does. If
 * the browser keeps both visible, says so and sets the page's visibility
 * itself, which is all the app reads.
 */
async function hide(page, other) {
  await other.bringToFront();
  await sleep(300);
  if ((await page.evaluate(() => document.visibilityState)) === "hidden") return "switched";
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  return "emulated";
}

async function show(page, how) {
  await page.bringToFront();
  if (how === "emulated") {
    await page.evaluate(() => {
      delete document.visibilityState;
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
  }
}

async function shows(page, text, ms = 2000) {
  return page.getByText(text).first().waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
}

// ── 1. What a first visit downloads ─────────────────────────────────────────
async function firstVisit(label) {
  phase = `first visit, ${label}`;
  const from = requests.length;
  const context = await launch({ returning: false });
  const page = context.pages()[0] ?? (await context.newPage());
  const w = watch(page, `first visit to the ${label} build`);
  await page.goto(BASE + "/", { waitUntil: "load" });
  await workerReady(page, 240_000);
  await networkQuiet();
  const rows = requests.slice(from);
  const report = await cacheReport(page);
  await context.close();
  const sum = (rs) => rs.reduce((n, r) => n + r.bytes, 0);
  // The worker's own downloads carry no destination ("empty"), like a
  // script's fetch(); the page's /api calls are the other kind.
  const byWorker = rows.filter((r) => r.dest === "empty" && !r.path.startsWith("/api/"));
  const result = {
    label,
    total: sum(rows),
    requests: rows.length,
    worker: sum(byWorker),
    workerFiles: byWorker.length,
    workerPictures: byWorker.filter((r) => PICTURE.test(r.path.split("?")[0])),
    pagePictures: sum(rows.filter((r) => r.dest === "image")),
    precached: report.caches[precacheName(report)]?.files ?? 0,
    precacheBytes: report.caches[precacheName(report)]?.bytes ?? 0,
    errors: w.errors,
  };
  console.log(
    `  first visit, ${label} build: ${mb(result.total)} over ${result.requests} requests; ` +
      `the worker fetched ${result.workerFiles} files, ${mb(result.worker)} (${result.workerPictures.length} pictures); ` +
      `precache ${result.precached} files, ${mb(result.precacheBytes)} unpacked`,
  );
  return result;
}

// ── 5. The deploy after this one ────────────────────────────────────────────
// The open page decides whether an update reloads it, so steps 2 and 3 ran
// the old build's rule. Here the new build is the open page, a member is
// halfway through a forum post, and the next deploy is the same build with
// its worker changed by a comment.
async function nextDeployStep() {
  phase = "the next deploy";
  signedIn = true;
  const later2 = await launch({ returning: true });
  await later2.addInitScript(() => localStorage.setItem("onboarding_complete", "true"));
  const post = later2.pages()[0] ?? (await later2.newPage());
  await post.goto(BASE + "/", { waitUntil: "load" });
  await workerReady(post, 120_000);
  await post.goto(BASE + "/community/new", { waitUntil: "load" });
  const editor = post.locator("main .ProseMirror[contenteditable='true']:visible, main textarea:visible").first();
  if (!(await editor.waitFor({ state: "visible", timeout: 30_000 }).then(() => true, () => false))) {
    fail(`the forum's composer did not open for a member (${post.url()})`);
    await post.screenshot({ path: "sw-upgrade-step5.png" }).catch(() => {});
  } else {
    await sleep(8000); // the app adds its update listeners once the page is idle
    await editor.click();
    await post.keyboard.type(POST_WORDS, { delay: 15 });
    // Leave the editor: from here the unsent words hold the page, not the focus.
    await post.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
    const kept = () => editor.evaluate((el, w) => ("value" in el ? el.value : el.innerText).includes(w), POST_WORDS).catch(() => false);
    const postTab = watch(post, "the forum post");
    const reloads = () => post.evaluate(() => performance.getEntriesByType("navigation")[0]?.type === "reload" || !window.__swCheckPage).catch(() => true);
    await post.evaluate(() => { window.__swCheckPage = true; });

    const other = await later2.newPage();
    const how = await hide(post, other);
    nextDeploy = true;
    await sleep(2000);
    await show(post, how);
    const offered = await shows(post, REFRESH_LABEL, 60_000);
    if (offered && (await kept()) && !(await reloads())) pass(`a half-written forum post, tab ${how === "emulated" ? "hidden (emulated)" : "hidden behind another"}, then shown after a deploy: words kept, "${REFRESH_LABEL}" offered`);
    else fail(`a half-written forum post after a deploy: button ${offered ? "offered" : "missing"}, words ${(await kept()) ? "kept" : "lost"}, ${(await reloads()) ? "reloaded" : "not reloaded"}`);

    await hide(post, other);
    await sleep(4000);
    await show(post, how);
    if ((await kept()) && !(await reloads())) pass("hidden again with the words unsent, it did not reload");
    else fail("hidden again with the words unsent, the tab reloaded or lost its words");
    const box = await post.locator("[role=status]").filter({ hasText: REFRESH_LABEL }).boundingBox();
    if (box && box.y < 200) pass(`the button sits at the top (y ${Math.round(box.y)}), clear of the tab bar and the cookie strip`);
    else fail(`the button is not at the top of the screen (${box ? `y ${Math.round(box.y)}` : "not found"})`);

    // The next page of the site takes the update.
    const reloaded = post.waitForEvent("load", { timeout: 20_000 }).then(() => true, () => false);
    const link = post.locator("a[href='/community']:visible, a[href='/']:visible").first();
    if (await link.count()) await link.click();
    else await post.evaluate(() => history.pushState(null, "", "/community"));
    if ((await reloaded) && (await reloads())) pass("the update arrived on the next page");
    else fail("going to another page did not take the update");
    for (const e of postTab.errors) fail(`the forum post tab threw: ${e}`);
    await other.close();
  }
  await later2.close();
  signedIn = false;
  nextDeploy = false;
}

const summary = [];
try {
  await serve(OLD, "old");
  const before = await firstVisit("old");

  // ── 2. A returning visitor on the old build ───────────────────────────────
  phase = "returning visitor, old build";
  const context = await launch({ returning: true });
  await context.grantPermissions(["notifications"], { origin: BASE });
  const home = context.pages()[0] ?? (await context.newPage());
  await home.goto(BASE + "/", { waitUntil: "load" });
  await workerReady(home, 240_000);
  // Load it again, now under the worker, as a returning visitor's tab is.
  await home.reload({ waitUntil: "load" });
  if (!(await home.evaluate(() => !!navigator.serviceWorker.controller))) fail("the home tab is not under the old worker");
  // The week board and /apply, someone typing in each (not in --live mode).
  const board = LIVE ? null : await context.newPage();
  const form = LIVE ? null : await context.newPage();
  if (board) await board.goto(BASE + BOARD, { waitUntil: "load" });
  if (form) await form.goto(BASE + "/apply", { waitUntil: "load" });
  // The app adds its listeners once the page is idle (afterPageIdle, 6 s at most).
  await sleep(9000);
  const boardField = board ? await typeIntoAField(board) : null;
  const formField = form ? await typeIntoAField(form) : null;
  await sleep(1500); // /apply keeps a draft of what is typed
  const old = await cacheReport(home);
  const oldName = precacheName(old);
  note(`the old worker held ${old.caches[oldName]?.files ?? 0} files (${pictures(old, oldName)} pictures), ${mb(old.caches[oldName]?.bytes ?? 0)}; the origin used ${mb(old.usage)}`);

  const tabs = [watch(home, "home tab"), ...(board ? [watch(board, "week board"), watch(form, "/apply")] : [])];

  // ── 3. The deploy, and the visitor comes back ─────────────────────────────
  if (LIVE) await goLive();
  else await serve(NEW, "new");
  phase = "upgrade";
  const fromUpgrade = requests.length;
  const reloaded = home.waitForEvent("load", { timeout: 120_000 }).then(() => true, () => false);
  // Coming back to the tab: the app checks for a new worker on visibilitychange.
  await home.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  if (!(await reloaded)) fail("the home tab never updated after coming back (no reload within 2 minutes)");
  await sleep(8000); // a second reload would come in this time
  await networkQuiet();

  const [homeTab, boardTab, formTab] = tabs;
  if (homeTab.navigations === 1) pass("the home tab updated once");
  else fail(`the home tab loaded ${homeTab.navigations} times after the update, not once`);
  const newWorker = await home.evaluate(() => navigator.serviceWorker.controller?.scriptURL ?? "");
  if (!newWorker.endsWith("/sw.js")) fail(`the home tab is not under the new worker (${newWorker || "no worker"})`);

  if (!board) {
    // --live: only the home tab.
  } else if (boardTab.navigations === 0 && (await shows(board, REFRESH_LABEL)) && (await focusedWords(board)) === WORDS) {
    pass(`the week board, someone typing, kept its words and offered "${REFRESH_LABEL}"${boardField.added ? " (the check added the field: the board has none without a database)" : ""}`);
  } else {
    fail(`the week board, someone typing: loaded ${boardTab.navigations} times, refresh button ${(await shows(board, REFRESH_LABEL, 500)) ? "shown" : "missing"}, words ${(await focusedWords(board)) === WORDS ? "kept" : "lost"}`);
  }

  const formWords = form && await form.evaluate(() => [...document.querySelectorAll("input, textarea")].some((f) => f.value === "Words typed before the update"));
  if (form) note(
    formTab.navigations === 0
      ? "/apply, someone typing: not reloaded"
      : `/apply, someone typing: reloaded ${formTab.navigations} time(s) by the open page's own rule` +
          (formField.added
            ? "; the page shows no text field before its first choice, so the check typed into one it added, which no draft keeps"
            : `, and the words ${formWords ? "came back from its draft" : "were lost"}`),
  );

  for (const page of [home, board, form].filter(Boolean)) {
    if (await shows(page, ERROR_SCREEN, 300)) fail(`${page.url()} shows the error screen`);
  }
  for (const t of tabs) for (const e of t.errors) fail(`${t.name} threw: ${e}`);

  const after = await cacheReport(home);
  const newName = precacheName(after);
  const want = new Set(newManifest());
  const got = new Set(after.caches[newName]?.paths ?? []);
  const missing = [...want].filter((u) => !got.has(u));
  const extra = [...got].filter((u) => !want.has(u));
  if (missing.length || extra.length) fail(`the precache after the upgrade differs from the new list: ${missing.length} missing, ${extra.length} left over (${[...extra].slice(0, 3).join(", ")})`);
  else pass(`the precache holds exactly the new list: ${got.size} files, ${mb(after.caches[newName]?.bytes ?? 0)}`);
  if (pictures(after, newName)) fail(`${pictures(after, newName)} pictures are still precached`);
  else pass(`no pictures left in the precache (the old worker had ${pictures(old, oldName)})`);
  const unknown = Object.keys(after.caches).filter((n) => n !== newName && !["images-v3", "fonts", "api-public-cache"].includes(n));
  if (unknown.length) fail(`caches left over after the upgrade: ${unknown.join(", ")}`);
  note(`Cache Storage after the upgrade: ${Object.entries(after.caches).map(([n, c]) => `${n} ${c.files} files ${mb(c.bytes)}`).join("; ")}; the origin used ${mb(after.usage)}, was ${mb(old.usage)}`);

  // Push still reaches the worker and shows a notification.
  const cdp = await context.newCDPSession(home);
  const registrations = [];
  cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => registrations.push(...e.registrations));
  await cdp.send("ServiceWorker.enable");
  await sleep(500);
  const reg = registrations.find((r) => !r.isDeleted && r.scopeURL.startsWith(BASE));
  if (!reg) fail("could not find the worker's registration to send it a push");
  else {
    await cdp.send("ServiceWorker.deliverPushMessage", {
      origin: BASE,
      registrationId: reg.registrationId,
      data: JSON.stringify({ title: "Upgrade check", body: "Push still works", tag: "sw-upgrade-check", url: "/notifications" }),
    });
    const titles = await poll(
      home,
      async () => {
        const r = await navigator.serviceWorker.ready;
        const n = await r.getNotifications({ tag: "sw-upgrade-check" });
        return n.length ? n.map((x) => x.title) : null;
      },
      15_000,
      "the notification",
    ).catch(() => null);
    if (Array.isArray(titles) && titles.includes("Upgrade check")) pass("a push message shows a notification through the new worker");
    else fail("a push message showed no notification after the upgrade");
  }

  // A later visit in a new tab gets the new build, its code from the precache.
  const later = await context.newPage();
  const laterTab = watch(later, "a later visit to /fund");
  const fromCache = [];
  later.on("response", (r) => { if (r.url().includes("/assets/") && r.fromServiceWorker()) fromCache.push(r.url()); });
  await later.goto(BASE + "/fund", { waitUntil: "load" });
  await networkQuiet();
  if (await shows(later, ERROR_SCREEN, 300)) fail("a later visit to /fund shows the error screen");
  for (const e of laterTab.errors) fail(`${laterTab.name} threw: ${e}`);
  if (fromCache.length) pass(`a later visit to /fund took ${fromCache.length} scripts from the worker`);
  else fail("a later visit to /fund took no script from the worker");
  const runtime = await cacheReport(later);
  note(`after browsing the new build: images-v3 ${runtime.caches["images-v3"]?.files ?? 0} pictures, fonts ${runtime.caches.fonts?.files ?? 0} files`);

  const broken = requests.slice(fromUpgrade).filter((r) => !r.path.startsWith("/api/") && (r.status === 404 || r.status >= 500));
  if (broken.length) for (const r of broken) fail(`${r.status} for ${r.path} during the upgrade`);
  else pass(`nothing answered 404 or 5xx during the upgrade (${requests.length - fromUpgrade} requests; /api calls have no database here)`);
  await context.close();

  // ── 4. A first visit to the new build ─────────────────────────────────────
  const now = await firstVisit(LIVE ? "live" : "new");
  if (now.workerPictures.length) fail(`a first visit's worker downloaded ${now.workerPictures.length} pictures: ${now.workerPictures.slice(0, 3).map((r) => r.path).join(", ")}`);
  else pass("a first visit's worker downloads no pictures");
  for (const v of [before, now]) for (const e of v.errors) fail(`${v.label} first visit threw: ${e}`);
  const firstBroken = requests.filter((r) => r.phase === `first visit, ${now.label}` && !r.path.startsWith("/api/") && (r.status === 404 || r.status >= 500));
  for (const r of firstBroken) fail(`${r.status} for ${r.path} on a first visit to the ${now.label} build`);

  summary.push(
    `| A first visit to / on a phone | old build | ${LIVE ? LIVE.host : "new build"} |`,
    "|---|---|---|",
    `| Downloaded in all | ${mb(before.total)} | ${mb(now.total)} |`,
    `| of which the worker fetched | ${mb(before.worker)} (${before.workerFiles} files, ${before.workerPictures.length} pictures) | ${mb(now.worker)} (${now.workerFiles} files, ${now.workerPictures.length} pictures) |`,
    `| Pictures the page showed | ${mb(before.pagePictures)} | ${mb(now.pagePictures)} |`,
    `| Precache, unpacked | ${before.precached} files, ${mb(before.precacheBytes)} | ${now.precached} files, ${mb(now.precacheBytes)} |`,
    "",
    `Upgrade: the origin's storage went from ${mb(old.usage)} to ${mb(after.usage)}.`,
  );

  if (!LIVE) await nextDeployStep();
} catch (err) {
  fail(`the check stopped: ${String(err?.stack ?? err).split("\n").slice(0, 14).join(" ")}`);
  for (const ctx of openContexts) for (const page of ctx.pages()) await page.screenshot({ path: `sw-upgrade-stopped-${openContexts.indexOf(ctx)}-${ctx.pages().indexOf(page)}.png` }).catch(() => {});
  if (serverLog) console.error(serverLog.split("\n").slice(-30).join("\n"));
} finally {
  server?.kill();
  proxy.close();
  for (const dir of profiles) fs.rmSync(dir, { recursive: true, force: true });
}

const report = [
  ...summary,
  "",
  ...notes.map((n) => `- ${n}`),
  "",
  failures.length ? `**${failures.length} failed:**\n${failures.map((f) => `- ${f}`).join("\n")}` : "**The upgrade check passed.**",
].join("\n");
console.log(`\n${report}`);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Service worker upgrade\n\n${report}\n`);
process.exit(failures.length ? 1 : 0);
