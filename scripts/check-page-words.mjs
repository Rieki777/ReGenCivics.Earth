/**
 * The Learn pages' words in the page itself (ADR-106), in real browsers against
 * a running server: a local build, or the live site right after a release.
 *
 *   node scripts/check-page-words.mjs http://localhost:3999
 *   node scripts/check-page-words.mjs https://regencivics.earth --shots out/
 *
 * Without JavaScript the words are there to read. With it the loading screen
 * is the one that came with the off-screen copy, pixel for pixel, and once the
 * app runs there is one text: on the screen, in print and in the browser's
 * reader view. The two loading screens come from one answer of the server, so
 * they carry the same quote: once as sent, and once with the block exchanged
 * for the wrapping PAGE_WORDS=off serves.
 *
 * It only asks for pages. Anything else a page would send, and every request
 * to another company, is stopped.
 *
 * Options:
 *   --engines chromium,firefox,webkit   which browsers; one that does not start is a failure
 *   --exe-firefox <path>, --exe-webkit <path>, --exe-chromium <path>   a browser already on this computer
 *   --playwright <folder>               another installed copy of playwright-core to drive them
 *   --readability <file>                Mozilla's Readability.js, for the reader view (github.com/mozilla/readability)
 *   --shots <folder>                    keep the pictures
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const args = process.argv.slice(2);
const option = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const BASE = (args[0] && !args[0].startsWith("--") ? args[0] : "http://localhost:3999").replace(/\/$/, "");
const ENGINES = (option("engines") ?? "chromium,firefox,webkit").split(",");
const SHOTS = option("shots");
const READABILITY = option("readability") && fs.readFileSync(option("readability"), "utf8");
const playwright = createRequire(import.meta.url)(option("playwright") ? path.resolve(option("playwright")) : "playwright");

const ARTICLE = "/learn/how-to-start-an-ecovillage"; // it has a table
const LEARN = ["/learn", ARTICLE, "/learn/start-a-community-on-your-land", "/learn/intentional-community-structures", "/learn/community-governance-models", "/learn/crowd-pooling", "/learn/nine-forms-of-capital"];
const WIDTHS = [390, 1280];
const BLOCK = /<style>#__crawler_content__[\s\S]*?<div id="__crawler_content__">([\s\S]*?)<\/div>(?=<div id="root">)/;

if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const failures = [];
/** Ours to ask: a GET to the site itself or to its pictures. */
const mayAsk = (request) => request.method() === "GET" && (request.url().startsWith(BASE) || /(^|\.)regencivics\.earth$/.test(new URL(request.url()).hostname));
function report(name, checks, notes = "") {
  const wrong = Object.entries(checks).filter(([, ok]) => !ok).map(([what]) => what);
  if (wrong.length) failures.push(`${name}: ${wrong.join("; ")}`);
  console.log(`${wrong.length ? "✗" : "✓"} ${name}${notes ? `  ${notes}` : ""}${wrong.length ? `  FAILED: ${wrong.join("; ")}` : ""}`);
}

/** The page as PAGE_WORDS=off sends it. */
const wrapped = (html) => html.replace(BLOCK, (_all, words) => `
    <noscript>${words}</noscript>
    <div id="__crawler_content__" style="position:absolute;left:-99999px;top:auto;width:1px;height:1px;overflow:hidden;" aria-hidden="true">${words}</div>
  `);

/** Headers that describe the bytes on the way. The text is passed on as it was read. */
const passedOn = (headers) => Object.fromEntries(Object.entries(headers).filter(([k]) => !/^(content-encoding|content-length|transfer-encoding)$/.test(k)));
const LIVE = BASE.startsWith("https:");

/**
 * A tab's own question for a page. The live site gets it from the browser as it
 * is: what stands in front of the site answers a request that names a browser
 * and is sent by something else with a page of its own. On a local http address
 * the order to ask for everything over https is left out, which WebKit follows
 * for localhost too and then finds no stylesheet.
 */
async function ask(route) {
  if (LIVE) return route.continue();
  const res = await route.fetch();
  const headers = passedOn(res.headers());
  if (headers["content-security-policy"]) headers["content-security-policy"] = headers["content-security-policy"].replace(/;?\s*upgrade-insecure-requests/, "");
  const given = { status: res.status(), headers, body: await res.text() };
  await route.fulfill(given);
  return given;
}

/** One answer of the server to this browser, to be given to several tabs. */
async function oneAnswer(browser, address) {
  let given;
  const { context, page } = await open(browser, { width: 1280, javaScriptEnabled: false, answer: async (route) => { given = await ask(route); } });
  try {
    const res = await page.goto(BASE + address, { waitUntil: "commit" });
    return given ?? { status: res.status(), headers: passedOn(await res.allHeaders()), body: await res.text() };
  } finally {
    await context.close();
  }
}

/** A tab at `width`. `answer`: what it does with the question for the page itself. `waiting`: the app's scripts come empty, so its loading screen stays. */
async function open(browser, { width, javaScriptEnabled = true, answer = ask, waiting = false }) {
  const phone = width < 700;
  const context = await browser.newContext({
    javaScriptEnabled,
    viewport: { width, height: 844 },
    hasTouch: phone,
    ...(phone && browser.browserType().name() !== "firefox" ? { isMobile: true } : {}),
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  if (javaScriptEnabled) await context.addInitScript(() => { try { localStorage.setItem("regen-intro-seen", "true"); } catch { /* a page of an error */ } });
  const stopped = new Set();
  await context.route("**/*", async (route) => {
    const request = route.request();
    if (!mayAsk(request)) {
      stopped.add(request.url());
      return route.abort();
    }
    if (request.resourceType() === "document" && !request.frame().parentFrame()) return answer(route).catch(() => route.abort());
    if (waiting && /\/assets\/.*\.js$/.test(new URL(request.url()).pathname)) return route.fulfill({ status: 200, contentType: "text/javascript", body: "" });
    return route.continue().catch(() => {});
  });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() !== "error" || stopped.has(m.location().url) || [...stopped].some((u) => m.text().includes(u))) return;
    errors.push(`${m.text().slice(0, 200)} ${m.location().url}`.trim());
  });
  page.on("pageerror", (e) => {
    const said = String(e).split("\n")[0];
    // The browser cancelling its own fade between two pages (index.css). Nothing broke.
    if (!/ViewTransition|Transition was (aborted|skipped)/.test(said)) errors.push(`threw ${said}`);
  });
  return { context, page, errors };
}

/** What can be read on the page as it is drawn: the lowest contrast of its text, its headings and its width. */
const readable = () => {
  const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const pixel = (colour) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = colour; canvas.fillRect(0, 0, 1, 1); return [...canvas.getImageData(0, 0, 1, 1).data]; };
  const light = ([r, g, b]) => [r, g, b].map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const behind = (el) => {
    for (let e = el; e; e = e.parentElement) { const c = pixel(getComputedStyle(e).backgroundColor); if (c[3] > 250) return c; }
    return [255, 255, 255];
  };
  let lowest = 99, texts = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const el = walker.currentNode.parentElement;
    const box = el.getBoundingClientRect();
    if (!walker.currentNode.nodeValue.trim() || ["SCRIPT", "STYLE", "NOSCRIPT"].includes(el.tagName) || !box.width || !box.height || box.right < 0) continue;
    const [a, b] = [light(pixel(getComputedStyle(el).color)), light(behind(el))];
    lowest = Math.min(lowest, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
    texts++;
  }
  const table = document.querySelector("#__crawler_content__ table")?.parentElement;
  return {
    contrast: Number(lowest.toFixed(2)),
    texts,
    h1: [...document.querySelectorAll("h1")].filter((h) => h.offsetWidth && h.getBoundingClientRect().right > 0).length,
    wide: document.documentElement.scrollWidth,
    root: document.getElementById("root").offsetHeight > 0,
    words: (document.getElementById("__crawler_content__")?.innerText ?? "").split(/\s+/).filter(Boolean).length,
    table: table ? [table.clientWidth, table.scrollWidth] : null,
  };
};

async function withoutScripts(name, browser) {
  for (const address of LEARN) {
    for (const width of WIDTHS) {
      const { context, page } = await open(browser, { width, javaScriptEnabled: false });
      try {
        const res = await page.goto(BASE + address, { waitUntil: "load" });
        const r = await page.evaluate(readable);
        if (SHOTS && address === ARTICLE) {
          await page.screenshot({ path: path.join(SHOTS, `no-scripts-${name}-${width}.png`) });
          await page.locator("figure table").first().scrollIntoViewIfNeeded();
          await page.screenshot({ path: path.join(SHOTS, `no-scripts-table-${name}-${width}.png`) });
        }
        await page.emulateMedia({ media: "print" });
        await page.waitForTimeout(600); // the hub's stylesheet leaves every colour change a moment
        const printed = await page.evaluate(readable); // on the backgrounds as a browser prints them when asked to
        if (SHOTS && address === ARTICLE) await page.screenshot({ path: path.join(SHOTS, `no-scripts-print-${name}-${width}.png`) });
        report(`${name} ${width} without JavaScript ${address}`, {
          "answered 200": res.status() === 200,
          "the words are there": r.words > 300,
          "contrast 4.5 or more": r.contrast >= 4.5,
          "one h1": r.h1 === 1,
          "no sideways scroll": r.wide <= width,
          "the loading screen leaves": !r.root,
          "a wide table scrolls in its own box": !r.table || r.table[0] <= width,
          "printed contrast 4.5 or more": printed.contrast >= 4.5,
        }, `words ${r.words}, lowest contrast ${r.contrast}, printed ${printed.contrast}${r.table ? `, table ${r.table.join(" of ")}` : ""}`);
      } catch (e) {
        report(`${name} ${width} without JavaScript ${address}`, { [String(e).split("\n")[0]]: false });
      } finally {
        await context.close();
      }
    }
  }
}

/** The sentences the server sent. In a list of links, the sentence after "title: ", which the app sets on a line of its own. */
const sentencesIn = (words) => [...words.matchAll(/<(?:p|li|h2|h3|td)>([\s\S]*?)<\/(?:p|li|h2|h3|td)>/g)]
  .map((m) => m[1].replace(/^\s*<a [^>]*>[^<]*<\/a>: /, "").replace(/<[^>]+>/g, "").replace(/&#123;/g, "{").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim())
  .filter((s) => s.length > 60 && !/^By .* Published/.test(s));
const flat = (text) => (text ?? "").replace(/\s+/g, " ");
const often = (text, part) => flat(text).split(part).length - 1;

/** The loading screen: the page as it stands until the app's scripts are here. */
async function loadingScreen(browser, address, width, answer) {
  const { context, page } = await open(browser, { width, answer, waiting: true });
  try {
    await page.goto(BASE + address, { waitUntil: "load" });
    // The stylesheet counts for the screen, and the quote has been drawn with it.
    await page.waitForFunction(() => document.querySelector(".loading-placeholder p") && [...document.styleSheets].some((s) => /\/assets\/index-/.test(s.href ?? "") && s.media.mediaText !== "print"), null, { timeout: 30_000 });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.waitForTimeout(600);
    const seen = await page.evaluate(() => ({
      words: getComputedStyle(document.getElementById("__crawler_content__")).display,
      tall: document.documentElement.scrollHeight,
      quote: document.querySelector(".loading-placeholder").innerText.trim().length,
    }));
    return { ...seen, picture: await page.screenshot(), tree: await page.locator("body").ariaSnapshot() };
  } finally {
    await context.close();
  }
}

/** The page once the app has started: on the screen, in print and in the browser's reader view. */
async function startedApp(browser, address, width, answer, shot) {
  const { context, page, errors } = await open(browser, { width, answer });
  try {
    await page.goto(BASE + address, { waitUntil: "commit" });
    await page.waitForFunction(() => document.querySelector("#main-content h1") && !document.getElementById("__crawler_content__"), null, { timeout: 90_000 });
    await page.waitForTimeout(2_500);
    const seen = await page.evaluate(() => ({ h1: document.querySelectorAll("h1").length, y: scrollY, screen: document.body.innerText }));
    if (shot) await page.screenshot({ path: shot });
    await page.emulateMedia({ media: "print" });
    const print = await page.evaluate(() => document.body.innerText);
    await page.emulateMedia({ media: null });
    const reader = READABILITY && await page.evaluate((source) => {
      const module = { exports: {} };
      new Function("module", "exports", source)(module, module.exports);
      return new module.exports(document.cloneNode(true)).parse()?.textContent ?? "";
    }, READABILITY);
    return { ...seen, print, reader, errors };
  } finally {
    await context.close();
  }
}

async function withScripts(name, browser) {
  for (const address of ["/learn", ARTICLE]) {
    for (const width of WIDTHS) {
      const label = `${name} ${width} with JavaScript ${address}`;
      const shot = (what) => SHOTS && path.join(SHOTS, `${what}-${address.split("/").pop()}-${name}-${width}.png`);
      try {
        const sent = await oneAnswer(browser, address); // for every tab, so all show one quote
        const asSent = (route) => route.fulfill(sent);
        const asBefore = (route) => route.fulfill({ ...sent, body: wrapped(sent.body) });
        const now = await loadingScreen(browser, address, width, asSent);
        const before = await loadingScreen(browser, address, width, asBefore);
        // Firefox can draw one unchanged page a pixel or two differently from load
        // to load. A pair that differs is drawn again, twice at most, and one
        // picture that both copies have is the same loading screen.
        const pictures = [[now.picture], [before.picture]];
        const same = () => pictures[0].some((a) => pictures[1].some((b) => a.equals(b)));
        for (let again = 0; again < 2 && !same(); again++) {
          pictures[0].push((await loadingScreen(browser, address, width, asSent)).picture);
          pictures[1].push((await loadingScreen(browser, address, width, asBefore)).picture);
        }
        if (SHOTS) for (const [what, screen] of [["loading-as-sent", now], ["loading-wrapped", before]]) fs.writeFileSync(shot(what), screen.picture);
        const app = await startedApp(browser, address, width, asSent, shot("app"));
        const words = sent.body.match(BLOCK)?.[1];
        if (!words) throw new Error("the page does not carry its words in the open");
        // A sentence can stand twice in an article's own words. It stands as often in what the app draws.
        const own = words.replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
        const sentences = sentencesIn(words);
        const tally = (text) => ({ missing: sentences.filter((s) => often(text, s) === 0).length, twice: sentences.filter((s) => often(text, s) > Math.max(1, often(own, s))).length });
        const [screen, print, reader] = [app.screen, app.print, app.reader ?? ""].map(tally);
        const readerWords = flat(app.reader).split(" ").length;
        report(label, {
          "the words are folded while the app loads": now.words === "none",
          "the loading screen shows its quote": now.quote > 20,
          "the loading screen is the same, pixel for pixel": same(),
          "the same accessibility tree": now.tree === before.tree,
          "one screen tall": now.tall === before.tall && now.tall <= 844,
          "the block is gone and one h1 is left": app.h1 === 1,
          "the page stands at its top": app.y === 0,
          [`no console error: ${app.errors.join(" | ").slice(0, 400)}`]: app.errors.length === 0,
          "the screen says each sentence once": sentences.length > 4 && screen.missing === 0 && screen.twice === 0,
          "print says each sentence once": print.missing === 0 && print.twice === 0,
          "the reader view says no sentence twice": !READABILITY || (reader.twice === 0 && readerWords > 200),
        }, `loading screen drawn ${pictures[0].length > 1 ? `${pictures[0].length} times` : "once"}; ${sentences.length} sentences; on the screen ${screen.missing} missing and ${screen.twice} twice, in print ${print.missing} and ${print.twice}; reader view ${READABILITY ? `${readerWords} words, ${reader.missing} sentences left out, ${reader.twice} twice` : "not asked (--readability)"}; console errors ${app.errors.length}`);
      } catch (e) {
        report(label, { [String(e).split("\n")[0]]: false });
      }
    }
  }
}

/** With the real service worker: what it has kept, and what a second visit with no signal gets. */
async function noSignal(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(() => { try { localStorage.setItem("regen-intro-seen", "true"); } catch { /* a page of an error */ } });
  await context.route("**/*", (route) => (mayAsk(route.request()) ? route.continue() : route.abort()));
  const page = await context.newPage();
  const label = "chromium 390 no signal, with the service worker running";
  try {
    await page.goto(BASE + ARTICLE, { waitUntil: "load" });
    await page.waitForFunction(() => navigator.serviceWorker.ready.then((r) => r.active?.state === "activated" && !!navigator.serviceWorker.controller), null, { timeout: 90_000 });
    await page.goto(BASE + "/learn", { waitUntil: "load" });
    const kept = await page.evaluate(async () => {
      const found = { files: 0, pages: [] };
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          found.files++;
          const type = (await cache.match(request))?.headers.get("content-type") ?? "";
          if (/text\/html/.test(type)) found.pages.push(request.url);
        }
      }
      return found;
    });
    await context.setOffline(true);
    const answered = await page.goto(BASE + ARTICLE, { timeout: 15_000 }).then((r) => r?.status() ?? 0, (e) => String(e).match(/ERR_\w+/)?.[0] ?? "no answer");
    const shown = typeof answered === "number"
      ? await page.evaluate(() => { const w = document.getElementById("__crawler_content__"); return !!w && getComputedStyle(w).display !== "none"; })
      : false;
    report(label, { "it runs": kept.files > 0, "it keeps no page": kept.pages.length === 0, "no words lie open": !shown }, `${kept.files} files kept, ${kept.pages.length} of them pages; the article with no signal: ${answered}`);
  } catch (e) {
    report(label, { [String(e).split("\n")[0]]: false });
  } finally {
    await context.close();
  }
}

console.log(`${BASE}  ${new Date().toISOString()}`);
// Each browser by itself, side by side.
await Promise.all(ENGINES.map(async (name) => {
  let browser;
  try {
    browser = await playwright[name].launch(option(`exe-${name}`) ? { executablePath: option(`exe-${name}`) } : {});
  } catch (e) {
    report(name, { [`did not start: ${String(e).split("\n")[0]}`]: false });
    return;
  }
  console.log(`${name} ${browser.version()}`);
  await withoutScripts(name, browser);
  await withScripts(name, browser);
  if (name === "chromium") await noSignal(browser);
  await browser.close();
}));

console.log(failures.length ? `\n${failures.length} failed:\n${failures.map((f) => `  ${f}`).join("\n")}` : "\nAll passed.");
process.exit(failures.length ? 1 : 0);
