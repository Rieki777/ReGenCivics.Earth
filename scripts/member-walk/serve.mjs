/**
 * Starts the built site for a walk, runs a command against it, and stops it.
 *
 *   node scripts/member-walk/serve.mjs node scripts/member-walk/run.mjs --walk visitor
 *
 * The server is the production build (dist/index.js) with test-only secrets
 * and a database on this machine; it refuses any other. Letters go to a small
 * mailbox here instead of the mail service: the mail library takes its address
 * from RESEND_BASE_URL, so the site's own code sends them as it always does
 * and nothing in it knows. Files people upload go to storage.mjs the same way.
 * stay-home.mjs refuses every other way out.
 *
 * The site's pictures live in storage this machine has no key to, so a small
 * door in front of the server fetches them from the live site, which
 * gives anyone the same picture (the UI harness does the same). Reading public
 * pictures is all a walk ever asks of it.
 *
 *   http://127.0.0.1:3998/letters        every letter so far, as JSON
 *   http://127.0.0.1:3998/letters/<id>   one letter, as the person reads it
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PEOPLE } from "./people.mjs";
import { BASE, LIVE_SITE, MAIL, OUT, SECRET, STORAGE, madeForWalks } from "./settings.mjs";
import { fileStorage, storageSettings } from "./storage.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const command = process.argv.slice(2);
if (!command.length) {
  console.error("usage: node scripts/member-walk/serve.mjs <command to run while the site is up>");
  process.exit(2);
}
const database = process.env.DATABASE_URL ?? "";
if (!madeForWalks(database)) {
  console.error('The walk writes to its database, so it takes only one on this machine called regen_ci, or with "walk" in its name.');
  process.exit(2);
}
fs.mkdirSync(OUT, { recursive: true });

// ── The mailbox ─────────────────────────────────────────────────────────────
const letters = [];
const mailbox = http.createServer((req, res) => {
  const json = (status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
  if (req.method === "POST" && req.url === "/emails") {
    let body = "";
    req.on("data", (d) => { body += d; });
    req.on("end", () => {
      const { from, to, subject, html } = JSON.parse(body);
      const id = `letter-${letters.length + 1}`;
      letters.push({ id, at: Date.now(), from, to: [to].flat(), subject, html });
      json(200, { id });
    });
    return;
  }
  const one = req.url?.match(/^\/letters\/([\w-]+)$/);
  if (one) {
    const letter = letters.find((l) => l.id === one[1]);
    res.writeHead(letter ? 200 : 404, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(letter?.html ?? "No such letter");
  }
  if (req.url === "/letters") return json(200, letters);
  json(404, { message: "The mailbox only takes and shows letters" });
});
await new Promise((r) => mailbox.listen(Number(new URL(MAIL).port), "127.0.0.1", r));

// ── What people upload ──────────────────────────────────────────────────────
const storage = fileStorage();
await new Promise((r) => storage.listen(Number(new URL(STORAGE).port), "127.0.0.1", r));

// ── The door ────────────────────────────────────────────────────────────────
const SERVER_PORT = 3997;
const door = http.createServer((req, res) => {
  // Stored pictures come from the live site: the storage here starts empty. The
  // site's own (/img/480/~/..., ADR-98) come from the site under test.
  if (/^\/(api\/img\?|img\/(?!\d+\/~\/))/.test(req.url ?? "")) {
    // Handed over from here, as on the real site. A redirect looked the same to
    // a page, but the service worker may not follow one to another address, and
    // the readability audit counted 38 pictures as missing (2026-12-23).
    const live = https.get(LIVE_SITE + req.url, { timeout: 20_000, headers: { accept: req.headers.accept ?? "*/*", "user-agent": req.headers["user-agent"] ?? "" } }, (answer) => {
      const kept = ["content-type", "content-length", "cache-control", "location"].filter((h) => answer.headers[h]).map((h) => [h, answer.headers[h]]);
      res.writeHead(answer.statusCode ?? 502, Object.fromEntries(kept));
      answer.pipe(res);
    });
    live.on("timeout", () => live.destroy());
    live.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    res.on("close", () => live.destroy());
    return;
  }
  const upstream = http.request({ host: "127.0.0.1", port: SERVER_PORT, method: req.method, path: req.url, headers: req.headers }, (answer) => {
    res.writeHead(answer.statusCode ?? 502, answer.headers);
    answer.pipe(res);
  });
  upstream.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  res.on("close", () => upstream.destroy());
  req.pipe(upstream);
});
await new Promise((r) => door.listen(Number(new URL(BASE).port), r));

// ── The site ────────────────────────────────────────────────────────────────
const log = fs.createWriteStream(path.join(OUT, "server.log"), { flags: "a" });
const server = spawn(process.execPath, ["--import", pathToFileURL(path.join(here, "stay-home.mjs")).href, "dist/index.js"], {
  env: {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    TZ: "UTC",
    NODE_ENV: "production",
    PORT: String(SERVER_PORT),
    APP_URL: BASE,
    APP_BASE_URL: BASE,
    PUBLIC_BASE_URL: BASE,
    DATABASE_URL: database,
    JWT_SECRET: SECRET,
    RESEND_API_KEY: "re_member_walk",
    RESEND_BASE_URL: MAIL,
    ...storageSettings(STORAGE),
    STARTUP_EMAIL_LIMIT: "500",
    EMAIL_RATE_LIMIT_PER_HOUR: "1000",
    OWNER_USER_ID: String(PEOPLE.admin.id),
  },
  stdio: ["ignore", "pipe", "pipe"],
});
server.stdout.pipe(log, { end: false });
server.stderr.pipe(log, { end: false });
let stopped = false;
server.on("exit", (code) => { if (!stopped) { console.error(`::error::the server stopped by itself (exit ${code}); see server.log`); process.exit(1); } });

let up = false;
for (let i = 0; i < 60 && !up; i++) {
  up = await fetch(`${BASE}/`).then((r) => r.ok, () => false);
  if (!up) await new Promise((r) => setTimeout(r, 1000));
}
if (!up) {
  console.error("::error::the built site did not answer within a minute");
  console.error(fs.readFileSync(path.join(OUT, "server.log"), "utf8").split("\n").slice(-40).join("\n"));
  process.exit(1);
}

const child = spawn(command[0], command.slice(1), { stdio: "inherit", env: { ...process.env, JWT_SECRET: SECRET } });
const code = await new Promise((r) => child.on("exit", (c) => r(c ?? 1)));
stopped = true;
server.kill();
mailbox.close();
storage.close();
door.close();
fs.writeFileSync(path.join(OUT, "letters.json"), JSON.stringify(letters.map(({ html, ...l }) => l), null, 2));
console.log(`${letters.length} letter(s) stayed in the mailbox here.`);
process.exit(code);
