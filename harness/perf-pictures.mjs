/**
 * What each page's pictures weigh, on a phone and a computer, and which are far
 * larger than the place they are drawn in (ADR-98):
 *
 *   pnpm perf:pictures                          the main pages of the live site
 *   pnpm perf:pictures --base http://localhost:3202 /team /ship
 *
 * It only reads public pages. "Drawn" counts the crop: a wide picture in a tall
 * box is drawn wider than the box. A picture is listed when its file is over
 * 60 KB and more than twice as wide as the screen can show (a phone shows two
 * dots to a pixel here, a computer one). For each: the page, the file's weight,
 * its width, and the width it is drawn at. Eight pages are open at once, so all
 * of them take about a minute.
 */
import { chromium } from "playwright";

const argv = process.argv.slice(2);
const at = argv.indexOf("--base");
const BASE = (at >= 0 ? argv.splice(at, 2)[1] : "https://regencivics.earth").replace(/\/+$/, "");
const MAIN = [
  "/", "/land", "/play", "/ally", "/fund", "/opportunity", "/quest", "/game", "/apply", "/blog", "/team", "/governance", "/schedule",
  "/seasons", "/season2", "/community", "/connect", "/map", "/campaigns", "/custom-games", "/bionomics", "/ship", "/ship/galley",
];
const routes = argv.length ? argv : MAIN;
const SCREENS = {
  phone: { dots: 2, options: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true } },
  computer: { dots: 1, options: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
};

const browser = await chromium.launch();
const large = [];
const rows = routes.map((route) => ({ route }));

/** One page on one screen, as somebody sees it who has been here before. */
async function weigh(row, screen) {
  const { route } = row;
  const { dots, options } = SCREENS[screen];
  const context = await browser.newContext({ ...options, serviceWorkers: "block" });
  // Past the welcome and the cookie question, as somebody who has been here.
  await context.addInitScript(() => {
    localStorage.setItem("regen-intro-seen", "true");
    localStorage.setItem("rc_cookie_consent", `${Date.now()}:declined`);
  });
  const page = await context.newPage();
  const weight = {};
  const reading = [];
  page.on("response", (res) => {
    if (/^image\/(?!svg)/.test(res.headers()["content-type"] ?? "")) reading.push(res.body().then((b) => { weight[res.url()] = b.length; }, () => {}));
  });
  await page.goto(BASE + route, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(3500);
  await Promise.all(reading);
  row[`${screen} first`] = Object.values(weight).reduce((a, b) => a + b, 0);
  // Down the whole page, so what loads on the way loads.
  await page.evaluate(async () => {
    document.documentElement.style.scrollBehavior = "auto";
    for (let y = 0; y < Math.min(document.body.scrollHeight, 30_000); y += 500) {
      scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
  });
  await page.waitForTimeout(2500);
  await Promise.all(reading);
  row[`${screen} all`] = Object.values(weight).reduce((a, b) => a + b, 0);
  const drawn = await page.evaluate(() =>
    [...document.images].filter((i) => i.currentSrc && i.naturalWidth && i.offsetWidth).map((i) => {
      const [w, h, shape] = [i.offsetWidth, i.offsetHeight, i.naturalWidth / i.naturalHeight];
      const fit = getComputedStyle(i).objectFit;
      return { url: i.currentSrc, width: fit === "cover" ? Math.max(w, h * shape) : fit === "contain" ? Math.min(w, h * shape) : w };
    }),
  );
  // The file's own width: with a srcset, naturalWidth is the width it stands for.
  const widths = await page.evaluate(
    (urls) => Promise.all(urls.map((u) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth); i.onerror = () => ok(0); i.src = u; }))),
    drawn.map((d) => d.url),
  );
  drawn.forEach((d, i) => {
    const bytes = weight[d.url] ?? 0;
    if (bytes > 60_000 && widths[i] > d.width * dots * 2) large.push({ route, screen, bytes, file: widths[i], drawn: Math.round(d.width), url: d.url.replace(BASE, "") });
  });
  await context.close();
}

const waiting = rows.flatMap((row) => Object.keys(SCREENS).map((screen) => [row, screen]));
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let next = waiting.shift(); next; next = waiting.shift()) {
    const [row, screen] = next;
    await weigh(row, screen).catch((err) => { row[`${screen} all`] ??= NaN; console.error(`${row.route} on a ${screen}: ${String(err).split("\n")[0]}`); });
  }
}));
await browser.close();

const kb = (n) => `${Math.round(n / 1024)}`.padStart(6);
for (const row of rows) {
  console.log(`${row.route.padEnd(16)} phone ${kb(row["phone first"])} KB at once, ${kb(row["phone all"])} to the end | computer ${kb(row["computer first"])}, ${kb(row["computer all"])}`);
}

const sum = (key) => Math.round(rows.reduce((a, r) => a + r[key], 0) / 1024);
console.log(`\nAll ${rows.length} pages to the end: ${sum("phone all")} KB on a phone, ${sum("computer all")} on a computer.`);
console.log(large.length ? `\nFar larger than their place (${large.length}):` : "\nNo picture is far larger than its place.");
for (const p of large.sort((a, b) => b.bytes - a.bytes)) {
  console.log(`  ${p.route} (${p.screen}): ${Math.round(p.bytes / 1024)} KB, ${p.file} wide, drawn at ${p.drawn}: ${p.url}`);
}
