/**
 * The first view of the home page and /fund, and the moment the app takes it
 * over (ADR-89), in a real browser against a running server.
 *
 *   node scripts/check-first-view.mjs http://localhost:3999
 *   node scripts/check-first-view.mjs https://regencivics.earth
 *
 * The app's script is held back, as on a slow phone, while someone reads,
 * taps or tabs. Then it is let go, and each check asks whether the person kept
 * their place and got what they pressed for. CI runs it on every build.
 */
import { chromium } from "playwright";

const BASE = (process.argv[2] ?? "http://localhost:3999").replace(/\/$/, "");
const BLOCK = "#hub-first-paint";
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const COMPUTER = { viewport: { width: 1280, height: 900 } };

const browser = await chromium.launch();
const failures = [];

/** Opens `path` with the app held back, runs `before`, lets the app start, then runs `after`. */
async function check(name, { path, screen = PHONE, seenWelcome = true, before = async () => {}, after = async () => {} }) {
  const context = await browser.newContext({ ...screen, serviceWorkers: "block" });
  if (seenWelcome) await context.addInitScript(() => localStorage.setItem("regen-intro-seen", "true"));
  const page = await context.newPage();
  const crashes = [];
  page.on("pageerror", (e) => {
    const said = String(e).split("\n")[0];
    // The browser cancelling its own fade between two pages (@view-transition
    // in index.css) when the next one isn't styled yet. Nothing broke.
    if (!/ViewTransition|Transition was (aborted|skipped)/.test(said)) crashes.push(said);
  });
  let start;
  const held = new Promise((resolve) => { start = resolve; });
  // A new script address in every build, and the only one the page's loader adds.
  await page.route(/\/assets\/index-[^/]+\.js/, async (route) => {
    await held;
    await route.continue().catch(() => {});
  });
  try {
    await page.goto(BASE + path, { waitUntil: "commit" });
    await page.locator(`${BLOCK} h1`).first().waitFor({ state: "visible", timeout: 20_000 });
    const kept = await before(page);
    start();
    await page.locator(BLOCK).waitFor({ state: "detached", timeout: 30_000 });
    await page.waitForTimeout(400);
    const problem = await after(page, kept);
    if (problem) failures.push(`${name}: ${problem}`);
    for (const c of crashes) failures.push(`${name}: the page threw ${c}`);
    console.log(`${problem || crashes.length ? "✗" : "✓"} ${name}`);
  } catch (err) {
    failures.push(`${name}: ${String(err).split("\n")[0]}`);
    console.log(`✗ ${name}`);
  } finally {
    start();
    await context.close();
  }
}

/** Press a button on the drawn page, by the name the server gave it. */
const press = (name) => async (page) => { await page.locator(`${BLOCK} [data-fp-tap="${name}"]`).first().click(); };
/** Null when it shows within ten seconds, else what is missing. */
const shows = (locator, what) => locator.first().waitFor({ state: "visible", timeout: 10_000 }).then(() => null, () => `${what} did not open`);

await check("reading down the page, nobody is moved", {
  path: "/fund",
  before: async (page) => { await page.evaluate(() => window.scrollTo({ top: 900, behavior: "instant" })); return page.evaluate(() => scrollY); },
  after: async (page, was) => { const now = await page.evaluate(() => scrollY); return was < 500 ? `could only scroll to ${was}` : Math.abs(now - was) > 8 ? `went from ${was} to ${now}` : null; },
});
await check("on a computer too", {
  path: "/fund",
  screen: COMPUTER,
  before: async (page) => { await page.evaluate(() => window.scrollTo({ top: 1200, behavior: "instant" })); return page.evaluate(() => scrollY); },
  after: async (page, was) => { const now = await page.evaluate(() => scrollY); return Math.abs(now - was) > 8 ? `went from ${was} to ${now}` : null; },
});
await check("a search tapped early opens", { path: "/", before: press("search"), after: (page) => shows(page.getByPlaceholder("Search pages, blog, forum..."), "the search") });
await check("the menu tapped early opens", { path: "/", before: press("menu"), after: (page) => shows(page.locator("#mobile-nav-drawer"), "the menu") });
await check("/fund's section menu tapped early opens", { path: "/fund", before: press("sections"), after: (page) => shows(page.getByRole("dialog", { name: "Jump to section" }), "the section menu") });
await check("the full landing page asked for early opens", {
  path: "/",
  before: press("full-page"),
  after: async (page) => ((await page.locator('#root [data-fp-tap="full-page"]').count()) ? "the four paths are still there" : null),
});
await check("a header menu pressed early opens, on a computer", { path: "/", screen: COMPUTER, before: press("nav:paths"), after: (page) => shows(page.getByRole("menu"), "the menu") });
await check("a first visitor's Skip holds", {
  path: "/",
  seenWelcome: false,
  before: async (page) => { await page.locator(`${BLOCK} [data-fp-intro-dialog]`).waitFor({ state: "visible" }); await page.getByRole("button", { name: "Skip, I'm ready" }).first().click(); },
  after: async (page) => ((await page.getByRole("dialog", { name: "Welcome to ReGen Civics" }).count()) ? "the welcome came back" : null),
});
await check("keyboard focus stays on the same link", {
  path: "/fund",
  screen: COMPUTER,
  before: async (page) => {
    await page.locator(`${BLOCK} a[href="/loi"]:visible`).first().focus();
    if (!(await page.evaluate((b) => !!document.activeElement?.closest(b), BLOCK))) throw new Error("could not focus the link to begin with");
  },
  after: async (page) => { const at = await page.evaluate(() => { const a = document.activeElement; return `${a?.tagName} ${a?.getAttribute("href") ?? ""} ${!!a?.closest("#root")}`; }); return at === "A /loi true" ? null : `focus is on ${at}`; },
});

await check("an invited person who moves on early keeps who invited them", {
  path: "/?ref=first-view-check",
  before: async (page) => {
    await page.locator(`${BLOCK} a[href="/connect"]:visible`).first().click();
    await page.waitForURL(/\/connect/, { waitUntil: "commit" });
    return page.url(); // as they arrive: the app writes the invite down, then tidies the address
  },
  after: async (_page, arrived) => (new URL(arrived).searchParams.get("ref") === "first-view-check" ? null : `arrived at ${arrived}`),
});

await browser.close();
if (failures.length) {
  console.log(`\n${failures.join("\n")}`);
  process.exit(1);
}
console.log("\nThe first view and the takeover hold.");
