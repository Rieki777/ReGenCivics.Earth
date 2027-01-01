/**
 * One invented person walking through the site in a real browser.
 *
 *   const ana = await arrive({ walk: "member", screen: "phone", session });
 *   await ana.step("Opens the community page", "the newest posts", async () => {
 *     await ana.open("/community");
 *     await ana.sees(ana.heading("Community"));
 *   });
 *
 * A step is written as a sentence about what the person did and what they
 * should see. It fails when they don't see it, and also when, along the way:
 *
 *   - the page threw an error, or the error screen showed
 *   - the site's own API answered with an error the step did not expect
 *   - a control was pressed and nothing on the page changed
 *   - an answer took longer than SLOW_MS
 *   - the page is wider than the screen
 *   - somebody comes back to a page and it isn't at the words they left
 *
 * Every step leaves a picture, and the walk goes on after a failure, so one
 * run says everything that is wrong. A step that cannot make sense without an
 * earlier one names it in `after` and is marked "not reached".
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { SignJWT } from "jose";
import { BASE, MAIL, OUT, SCREENS, SECRET, SLOW_MS } from "./settings.mjs";

const PATIENCE = 15_000; // how long a person waits before the walk gives up on an answer
const ERROR_SCREEN = /Something went (wrong|quiet here)|This route is broken/;

/** The browser cancelling its own fade between two pages. Nothing broke. */
const HARMLESS = /ViewTransition|Transition was (aborted|skipped)|ResizeObserver loop/;

let browser;

/** A signed-in session, as the site mints it (server/_core/sdk.ts). */
export async function sessionFor(openId) {
  return new SignJWT({ openId, appId: "", name: "" })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setExpirationTime("1d")
    .sign(new TextEncoder().encode(SECRET));
}

/** What went wrong inside one tRPC answer, batched or not: [{ name, status, message }]. */
async function trpcProblems(response, url) {
  const names = url.pathname.split("/api/trpc/")[1]?.split(",") ?? [];
  const body = await response.json().catch(() => null);
  const answers = Array.isArray(body) ? body : [body];
  return answers.flatMap((a, i) => {
    const e = a?.error?.json ?? a?.error;
    return e ? [{ name: decodeURIComponent(names[i] ?? names[0] ?? "?"), status: e.data?.httpStatus ?? response.status(), message: String(e.message ?? "").slice(0, 200) }] : [];
  });
}

/**
 * Opens a browser as one person. `openId` signs them in; without it they are
 * a stranger. `settled` people have closed the welcome, the cookie box and the
 * first-visit prompts on an earlier visit.
 */
export async function arrive({ walk, screen, openId = null, settled = true }) {
  browser ??= await chromium.launch();
  const context = await browser.newContext({ ...SCREENS[screen], serviceWorkers: "block", locale: "en-US", timezoneId: "America/Los_Angeles" });
  if (openId) await context.addCookies([{ name: "app_session_id", value: await sessionFor(openId), url: BASE, httpOnly: true, sameSite: "Lax" }]);
  if (settled) {
    await context.addInitScript(() => {
      try {
        localStorage.setItem("regen-intro-seen", "true");
        localStorage.setItem("rc_cookie_consent", `${Date.now()}:declined`);
        localStorage.setItem("regen_game_entered", "true");
        localStorage.setItem("onboarding_complete", "true");
        localStorage.setItem("hasSeenQuestPrompt", "true");
      } catch { /* a letter's page keeps nothing */ }
    });
  }

  // Pictures come from the live site (serve.mjs says why). Everything else
  // outside this machine is refused.
  await context.route((url) => url.origin !== BASE && url.origin !== MAIL, (route) => {
    const request = route.request();
    const { protocol, hostname } = new URL(request.url());
    if (protocol === "data:" || protocol === "blob:") return route.continue();
    if (request.method() === "GET" && request.resourceType() === "image" && /(^|\.)regencivics\.earth$/.test(hostname)) return route.continue();
    return route.abort("blockedbyclient");
  });

  const page = await context.newPage();
  page.setDefaultTimeout(PATIENCE);
  return new Person({ walk, screen, context, page });
}

export async function leave() {
  await browser?.close();
}

class Person {
  results = [];
  #problems = [];
  #waits = [];
  #actedAt = 0;
  #allowed = [];
  #pending = new Set();
  #requests = 0;
  #slowLine = false;

  constructor({ walk, screen, context, page }) {
    Object.assign(this, { walk, screen, context, page });
    this.onPhone = screen !== "computer";
    this.shots = path.join(OUT, "pictures");
    fs.mkdirSync(this.shots, { recursive: true });
    context.on("page", (p) => this.#listen(p));
    this.#listen(page);
  }

  #listen(page) {
    page.on("pageerror", (e) => {
      const said = String(e?.message ?? e).split("\n")[0];
      if (!HARMLESS.test(said)) this.#problem("page error", said);
    });
    page.on("request", (r) => { if (r.url().startsWith(BASE)) this.#requests++; });
    page.on("response", (response) => {
      const url = new URL(response.url());
      if (url.origin !== BASE || !url.pathname.startsWith("/api/") || url.pathname === "/api/img") return;
      const job = (async () => {
        const status = response.status();
        if (url.pathname.startsWith("/api/trpc/")) {
          if (status < 400 && status !== 207) return;
          for (const p of await trpcProblems(response, url)) this.#answered(p);
        } else if (status >= 400) this.#answered({ name: url.pathname, status, message: "" });
      })().catch(() => {});
      this.#pending.add(job);
      void job.finally(() => this.#pending.delete(job));
    });
  }

  #answered({ name, status, message }) {
    if (status < 500 && this.#allowed.some((a) => name.includes(a))) return;
    this.#problem(status >= 500 ? "server error" : "refused", `${name} answered ${status}${message ? `: ${message}` : ""}`);
  }

  #problem(kind, say) {
    if (!this.#problems.some((p) => p.kind === kind && p.say === say)) this.#problems.push({ kind, say });
  }

  /** Something worth reading in the report that fails nothing. */
  note(say) {
    this.current?.notes.push(say);
  }

  /**
   * `did` and `expects` are sentences for the report. Options: `after`, the
   * result of a step this one needs; `refuses`, API names whose 4xx answers
   * belong to the step; `whole`, a picture of the whole page as well.
   */
  async step(did, expects, act, { after = true, refuses = [], whole = false } = {}) {
    const number = this.results.length + 1;
    const result = { walk: this.walk, screen: this.screen, number, did, expects, ok: false, notes: [], problems: [], slowest: null, pictures: [] };
    this.results.push(result);
    if (!after) {
      result.skipped = true;
      console.log(`· ${number}. ${did}: not reached`);
      return false;
    }
    this.current = result;
    this.#problems = [];
    this.#waits = [];
    this.#allowed = refuses;
    this.#actedAt = Date.now();
    const started = Date.now();
    try {
      await act();
    } catch (err) {
      this.#problem("not seen", String(err?.message ?? err).split("\n")[0].slice(0, 300));
    }
    await this.#settle();
    await this.#look(result, whole);
    result.took = Date.now() - started;
    result.slowest = this.#waits.sort((a, b) => b.ms - a.ms)[0] ?? null;
    if (result.slowest?.ms > SLOW_MS) this.#problem("slow", `${result.slowest.what} took ${(result.slowest.ms / 1000).toFixed(1)} seconds`);
    result.problems = [...this.#problems];
    result.ok = result.problems.length === 0;
    console.log(`${result.ok ? "✓" : "✗"} ${number}. ${did}${result.slowest ? ` (${(result.slowest.ms / 1000).toFixed(1)}s)` : ""}`);
    for (const p of result.problems) console.log(`     ${p.kind}: ${p.say}`);
    // Whether the next step can stand on this one: they saw what they came for.
    return !result.problems.some((p) => p.kind === "not seen");
  }

  /** Lets the last answers and pictures arrive, so the report and the picture show the page at rest. */
  async #settle() {
    await this.page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
    await Promise.allSettled([...this.#pending]);
    await this.page.waitForTimeout(350);
  }

  async #look(result, whole) {
    const page = this.page;
    try {
      const seen = await page.evaluate(() => {
        // The hub clamps html and body, so measure with the clamp lifted for a
        // moment, as harness/audit-checks.mjs does.
        const lift = document.createElement("style");
        lift.textContent = "html, body { overflow-x: visible !important; max-width: none !important; }";
        document.head.appendChild(lift);
        const over = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth;
        lift.remove();
        return { over, text: document.body.innerText, title: document.title };
      });
      if (seen.over > 1) this.#problem("sideways", `the page is ${seen.over}px wider than the screen`);
      const broken = seen.text.match(ERROR_SCREEN);
      if (broken) this.#problem("error screen", `the page says "${broken[0]}"`);
      result.at = page.url().replace(BASE, "");
    } catch (err) {
      this.#problem("not seen", `could not look at the page: ${String(err.message).split("\n")[0]}`);
    }
    const name = `${this.walk}-${this.screen}-${String(result.number).padStart(2, "0")}`;
    const shoot = async (suffix, options) => {
      const file = `${name}${suffix}.jpg`;
      await page.screenshot({ path: path.join(this.shots, file), type: "jpeg", quality: 72, animations: "disabled", caret: "initial", timeout: 15_000, ...options })
        .then(() => result.pictures.push(file), (err) => result.notes.push(`no picture: ${String(err.message).split("\n")[0]}`));
    };
    await shoot("", {});
    if (whole) {
      await this.#unroll();
      // Bars pinned to the screen would sit in the middle of a long picture.
      const bars = await page.addStyleTag({ content: "[data-walk-pinned] { visibility: hidden !important; }" }).catch(() => null);
      await page.evaluate(() => { for (const el of document.querySelectorAll("body *")) if (getComputedStyle(el).position === "fixed") el.setAttribute("data-walk-pinned", ""); }).catch(() => {});
      // At a phone's double sharpness a long page passes what the browser can draw.
      await shoot("-whole", { fullPage: true, scale: "css" });
      await page.evaluate(() => { for (const el of document.querySelectorAll("[data-walk-pinned]")) el.removeAttribute("data-walk-pinned"); }).catch(() => {});
      await bars?.evaluate((el) => el.remove()).catch(() => {});
    }
  }

  /** Scrolls through once so sections that fade in are drawn, then back up. */
  async #unroll() {
    await this.page.evaluate(async () => {
      for (let y = 0; y <= Math.min(document.documentElement.scrollHeight, 30_000); y += 600) {
        window.scrollTo({ top: y, behavior: "instant" });
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 40)));
      }
      window.scrollTo({ top: 0, behavior: "instant" });
      const coming = [...document.images].filter((i) => !i.complete).map((i) => new Promise((r) => { i.onload = i.onerror = r; }));
      await Promise.race([Promise.all(coming), new Promise((r) => setTimeout(r, 4000))]);
    }).catch(() => {});
    await this.page.waitForTimeout(500);
  }

  // ── What a person does ────────────────────────────────────────────────────

  #act() {
    this.#actedAt = Date.now();
  }

  #waited(what) {
    // On a slow line the wait is the line's, and the step says itself what may take how long.
    if (!this.#slowLine) this.#waits.push({ what, ms: Date.now() - this.#actedAt });
  }

  /** Goes to an address. */
  async open(to) {
    this.#act();
    await this.page.goto(to.startsWith("http") ? to : BASE + to, { waitUntil: "commit" });
  }

  /** Loads the page again. */
  async loadsAgain() {
    this.#act();
    await this.page.reload({ waitUntil: "commit" });
  }

  /** Presses the browser's own Back. */
  async goesBack() {
    this.#act();
    await this.page.goBack({ waitUntil: "commit" });
  }

  /**
   * Does something on a phone's slow line, with nothing kept from an earlier
   * page: what a first visitor out on the land has. The numbers are Chrome's
   * own "Slow 4G".
   */
  async onSlowLine(act) {
    const line = await this.context.newCDPSession(this.page);
    const speed = (latency, down, up) => line.send("Network.emulateNetworkConditions", { offline: false, latency, downloadThroughput: down, uploadThroughput: up });
    await line.send("Network.enable");
    await line.send("Network.setCacheDisabled", { cacheDisabled: true });
    await speed(150, (1.6 * 1024 * 1024) / 8, (750 * 1024) / 8);
    this.#slowLine = true;
    try {
      await act();
    } finally {
      this.#slowLine = false;
      await speed(0, -1, -1);
      await line.send("Network.setCacheDisabled", { cacheDisabled: false });
      await line.detach();
    }
  }

  /** Reads down to `share` of the page, a screen at a time, and gives back the words they are at. */
  async readsTo(share) {
    await this.page.evaluate(async (share) => {
      const goal = () => Math.round((document.documentElement.scrollHeight - innerHeight) * share);
      for (let i = 0; i < 150 && scrollY < goal() - 2; i++) {
        window.scrollTo({ top: Math.min(goal(), scrollY + innerHeight * 0.8), behavior: "instant" });
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 60)));
      }
    }, share);
    await this.#atRest();
    const words = await this.page.evaluate(() => {
      for (const el of document.querySelectorAll("main p, main li, main h2, main h3")) {
        const { top, height } = el.getBoundingClientRect();
        const say = el.textContent.trim().replace(/\s+/g, " ").slice(0, 80);
        if (height > 0 && say.length > 20 && top > 90 && top < innerHeight * 0.7) return { say, top, down: scrollY / innerHeight };
      }
      return null;
    });
    if (!words) throw new Error("no words began on the screen where they stopped reading");
    if (words.down < 1) throw new Error("the page is too short to read down");
    return words;
  }

  /**
   * They are at the words they left, within `within` pixels of where those
   * stood, and stay there while the page's pictures come in. Every reload and
   * every Back sent readers to the top or somewhere else on a long page, and
   * no check looked (2026-12-25).
   */
  async atTheSameWords({ say, top }, within = 15) {
    /** How far off the words are now, down as a plus; null when the page doesn't have them. */
    const off = () => this.page.evaluate(({ say, top }) => {
      let near = null;
      for (const el of document.querySelectorAll("main p, main li, main h2, main h3")) {
        const at = el.getBoundingClientRect();
        if (!at.height || el.textContent.trim().replace(/\s+/g, " ").slice(0, 80) !== say) continue;
        if (near === null || Math.abs(at.top - top) < Math.abs(near)) near = Math.round(at.top - top);
      }
      return near;
    }, { say, top }).catch(() => null);
    const same = (far) => far !== null && Math.abs(far) <= within;
    const lost = (far, when) => this.#problem("lost place", far === null
      ? `${when}the words "${say}" are not on the page`
      : `${when}the words "${say}" stand ${Math.abs(far)} pixels ${far > 0 ? "further down" : "higher"} than they were left`);
    let far = await off();
    for (const end = Date.now() + 8000; !same(far) && Date.now() < end; far = await off()) await this.page.waitForTimeout(100);
    if (!same(far)) return lost(far, "");
    this.#waited("their place on the page");
    await this.#atRest();
    far = await off();
    if (!same(far)) lost(far, "they were there, and then the page moved: ");
  }

  /** The pictures asked for so far are in, and the page has kept its height for a while. */
  async #atRest() {
    await this.page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
    await this.page.evaluate(async () => {
      const latest = performance.now() + 4000;
      for (let height = -1, since = performance.now(); performance.now() < latest && performance.now() - since < 600;) {
        if (document.documentElement.scrollHeight !== height) [height, since] = [document.documentElement.scrollHeight, performance.now()];
        await new Promise((r) => setTimeout(r, 100));
      }
    }).catch(() => {});
  }

  /** Waits until it shows, and counts how long that took since the last thing the person did. */
  async sees(what, name = null) {
    const locator = typeof what === "string" || what instanceof RegExp ? this.page.getByText(what) : what;
    const say = name ?? (typeof what === "string" ? `"${what}"` : String(what));
    await locator.filter({ visible: true }).first().waitFor({ state: "visible" }).catch(() => {
      throw new Error(`${say} did not show`);
    });
    this.#waited(say);
    return locator.filter({ visible: true }).first();
  }

  /**
   * The answer to what they just did: it shows, and on the screen as it stands.
   * One above or below the edge is there for the page and lost on the person,
   * who thinks nothing happened. "Tool submitted" was, and a message just sent.
   */
  async seesAtOnce(what, name = null) {
    const found = await this.sees(what, name);
    const onScreen = () => found.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const middle = r.top + r.height / 2;
      return r.width > 0 && middle > 0 && middle < innerHeight;
    }).catch(() => false);
    for (let i = 0; i < 12; i++) {
      if (await onScreen()) return found;
      await this.page.waitForTimeout(150);
    }
    this.#problem("off screen", `${name ?? String(what)} is there, but above or below what the screen shows`);
    return found;
  }

  /** A control they need next is open to a finger as the screen stands, with nothing lying over it. */
  async inReach(locator, name) {
    const target = await this.sees(locator, name);
    const clear = await target.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!top && (el.contains(top) || top.contains(el));
    }).catch(() => false);
    if (!clear) this.#problem("covered", `something lies over ${name}`);
  }

  /**
   * Words they came to read have room for reading: `least` pixels of the
   * screen's height, once scrolled to. Pinned bars around a box that scrolls can
   * leave a slit, and everything in it still counts as visible.
   */
  async hasRoom(locator, name, least = 200) {
    const target = await this.sees(locator, name);
    const room = await target.evaluate((el) => {
      const first = el.querySelector("p, li, h3") ?? el;
      first.scrollIntoView({ block: "start", behavior: "instant" });
      const r = el.getBoundingClientRect();
      const x = Math.max(1, Math.min(innerWidth - 2, r.left + r.width / 2));
      let rows = 0;
      for (let y = 2; y < innerHeight; y += 4) if (el.contains(document.elementFromPoint(x, y))) rows += 4;
      return rows;
    });
    if (room < least) this.#problem("little room", `${name} has ${room} pixels of the screen's height`);
  }

  /**
   * Goes through the page with the Tab key alone, as somebody who can't use a
   * mouse does. Every stop has to be on the screen, and `bar`, pinned to the
   * foot, has to stay there. The closed music panel, just under the screen's
   * edge, took the key ten times or so after the menu on every wide page, and
   * nobody could see where they were (2026-12-23).
   */
  async tabsThrough(presses, bar) {
    const pinned = bar.filter({ visible: true }).first();
    await pinned.waitFor({ state: "visible" });
    const foot = () => pinned.evaluate((el) => Math.round(innerHeight - el.getBoundingClientRect().bottom)).catch(() => null);
    const start = await foot();
    const stop = () => this.page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const r = el.getBoundingClientRect();
      const name = (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().replace(/\s+/g, " ").slice(0, 40);
      return { name, shown: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth };
    });
    for (let i = 0; i < presses; i++) {
      await this.page.keyboard.press("Tab");
      let at, held;
      for (let look = 0; look < 10; look++) {
        [at, held] = [await stop(), (await foot()) === start];
        if (held && (!at || at.shown)) break;
        await this.page.waitForTimeout(100);
      }
      if (!held) return this.#problem("keyboard", `the page slid away when the Tab key reached "${at?.name ?? "nothing"}"`);
      if (at && !at.shown) return this.#problem("keyboard", `the Tab key went to "${at.name}", which is not on the screen`);
    }
  }

  /** Waits until it is gone. */
  async noLongerSees(what, name = null) {
    const locator = typeof what === "string" || what instanceof RegExp ? this.page.getByText(what) : what;
    await locator.filter({ visible: true }).first().waitFor({ state: "hidden" }).catch(() => {
      throw new Error(`${name ?? String(what)} is still there`);
    });
    this.#waited(name ?? String(what));
  }

  /** Whether it shows within a moment. For things that may rightly be absent. */
  async notices(locator, ms = 1500) {
    return locator.filter({ visible: true }).first().waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
  }

  /**
   * Presses a control, with a finger on the phone. A control that leaves the
   * page exactly as it was, asks the server for nothing and goes nowhere did
   * nothing, and that fails the step. `moving`: it drifts or pulses without
   * end, so it is pressed where it is now, as a person would.
   */
  async press(locator, name = null, { moving = false } = {}) {
    const target = locator.filter({ visible: true }).first();
    const say = name ?? String(locator);
    await target.waitFor({ state: "visible" }).catch(() => { throw new Error(`${say} was not there to press`); });
    const before = { url: this.page.url(), requests: this.#requests };
    // The browser can scroll a box that hides its overflow; a thumb can't. A
    // control below the edge of one is there for the walk and for nobody else.
    const cutOff = await target.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const y = r.top + r.height / 2;
      for (let p = el; p && p !== document.body; p = p.parentElement) {
        const css = getComputedStyle(p);
        if (p !== el && /auto|scroll/.test(css.overflowY) && p.scrollHeight > p.clientHeight + 1) return false;
        if (p !== el && /hidden|clip/.test(css.overflowY)) {
          const box = p.getBoundingClientRect();
          if (y < box.top || y > box.bottom) return true;
        }
        if (css.position === "fixed") return false;
      }
      return false;
    }).catch(() => false);
    if (cutOff) this.#problem("out of reach", `${say} is cut off by the box around it, and no scrolling brings it into view`);
    await target.evaluate((el) => {
      const root = el.ownerDocument;
      window.__walk?.disconnect();
      window.__walkChanged = false;
      window.__walkY = window.scrollY;
      window.__walk = new MutationObserver((list) => {
        // Pressed styling on the control itself is not an answer.
        if (list.some((m) => !(m.type === "attributes" && (m.attributeName === "style" || m.attributeName === "class") && m.target === el))) window.__walkChanged = true;
      });
      window.__walk.observe(root.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    }).catch(() => {});
    this.#act();
    if (moving) {
      await target.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      const box = await target.boundingBox();
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      if (this.onPhone) await this.page.touchscreen.tap(x, y);
      else await this.page.mouse.click(x, y);
    } else if (this.onPhone) await target.tap();
    else await target.click();
    for (let i = 0; i < 25; i++) {
      if (this.page.url() !== before.url || this.#requests !== before.requests) return;
      const changed = await this.page.evaluate(() => window.__walkChanged !== false || window.scrollY !== window.__walkY).catch(() => true);
      if (changed) return;
      await this.page.waitForTimeout(100);
    }
    this.#problem("dead control", `${say} was pressed and nothing happened`);
  }

  /** Writes into a field, replacing what is there. */
  async writes(locator, words, name = null) {
    const field = locator.filter({ visible: true }).first();
    await field.waitFor({ state: "visible" }).catch(() => { throw new Error(`the field ${name ?? String(locator)} was not there`); });
    await field.fill(words);
    this.#act();
  }

  /** Types key by key, for editors that listen to keys. */
  async types(locator, words) {
    const field = locator.filter({ visible: true }).first();
    if (this.onPhone) await field.tap();
    else await field.click();
    await field.pressSequentially(words, { delay: 5 });
    this.#act();
  }

  /**
   * Presses a file field and picks a file in the window that opens: `file` is
   * { name, mimeType, buffer }. Until 2026-12-23 the site refused every file
   * over about 1.5 MB, and no step had ever sent it one.
   */
  async attaches(locator, file, name) {
    const field = locator.filter({ visible: true }).first();
    await field.waitFor({ state: "visible" }).catch(() => { throw new Error(`${name} was not there`); });
    const opens = this.page.waitForEvent("filechooser").catch(() => null);
    if (this.onPhone) await field.tap();
    else await field.click();
    const files = await opens;
    if (!files) throw new Error(`${name} was pressed and no window to pick a file opened`);
    await files.setFiles(file);
    this.#act();
  }

  /** Opens a list and picks an option, whether the list is the browser's own or the site's. */
  async picks(locator, option) {
    const list = locator.filter({ visible: true }).first();
    await list.waitFor({ state: "visible" });
    if ((await list.evaluate((el) => el.tagName)) === "SELECT") {
      await list.selectOption(typeof option === "string" ? { label: option } : option);
    } else {
      await this.press(list);
      await this.press(this.page.getByRole("option", { name: option }), `the option ${option}`);
    }
    this.#act();
  }

  /** The newest letter to an address, once it has arrived in the walk's own mailbox. */
  async letterTo(address, about = /./) {
    for (let i = 0; i < 50; i++) {
      const letters = await fetch(`${MAIL}/letters`).then((r) => r.json());
      const letter = letters.filter((l) => l.to.includes(address) && about.test(l.subject)).at(-1);
      if (letter) { this.#waited(`the letter "${letter.subject}"`); return letter; }
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`no letter to ${address} about ${about}`);
  }

  /** Opens a letter the way they read it. */
  async reads(letter) {
    this.#act();
    await this.page.goto(`${MAIL}/letters/${letter.id}`);
  }

  // ── Ways to point at things ───────────────────────────────────────────────

  heading(name, options) { return this.page.getByRole("heading", { name, ...options }); }
  button(name, options) { return this.page.getByRole("button", { name, ...options }); }
  link(name, options) { return this.page.getByRole("link", { name, ...options }); }
  tab(name, options) { return this.page.getByRole("tab", { name, ...options }); }
  field(name, options) { return this.page.getByLabel(name, options).or(this.page.getByPlaceholder(name, options)); }
  dialog(name) { return name ? this.page.getByRole("dialog", { name }) : this.page.getByRole("dialog"); }

  finish() {
    fs.writeFileSync(path.join(OUT, `${this.walk}-${this.screen}.json`), JSON.stringify(this.results, null, 2));
    return this.results;
  }
}
