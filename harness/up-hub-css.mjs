/**
 * `pnpm ui:audit:up-hub-css`: does United Planet look the same with and
 * without the hub's stylesheet? (ADR-84)
 *
 *   node harness/up-hub-css.mjs --base http://up.localhost:3312
 *   AUDIT_SESSION=<session cookie> node harness/up-hub-css.mjs --base ... --as user
 *   node harness/up-hub-css.mjs --base ... --only /passport --rules
 *
 * UP pages paint before the hub's index-*.css arrives: the server sends it as
 * a print stylesheet and UpShell (App.tsx) switches it on once it renders. So the
 * page has to look the same either way, and up.css carries a copy of every
 * hub rule that reaches UP's elements. This loads each UP route twice, at a
 * phone width with touch and at desktop, once with the hub file on and once
 * with it blocked, and compares every element's computed style and box. The
 * home and Quest pages are also checked with scripts blocked (the server-drawn
 * first paint on its own), and the home page with the sign-in dialog open.
 *
 * It fails on any difference inside UP (.up-root, .up-dialog, the first
 * paint), and on any change to the box, overflow, scrollbar or colour scheme
 * of html, body and #root, which frame it. Differences on the hub's own wrappers (#root, the toast area, the
 * off-screen crawler copy) show nothing and are counted apart. --rules lists
 * the hub rules that match UP's elements, selectors merged across pages: a
 * rule there that up.css lacks is the first suspect for a difference.
 *
 * Signed out it writes nothing and may run against the deployed site; its
 * first run on production, before up.css had the copy, found 140 to 1,016
 * differences on every page. Signed in, run it against a local server on the
 * scratch database (CLAUDE.md), as for audit-live.
 */
import { chromium } from "playwright";
import { fileURLToPath } from "url";
import path from "path";
import fs from "fs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith("--")) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : true]);
    return acc;
  }, []),
);
const BASE = String(args.base || "").replace(/\/$/, "");
if (!BASE) {
  console.error("Pass --base <origin>, e.g. --base http://up.localhost:3312");
  process.exit(2);
}
const SESSION = process.env.AUDIT_SESSION || "";
const AS = args.as || (SESSION ? "user" : "anon");

// The same route list and samples as audit-live.mjs --up.
const UP_SAMPLES = {
  "/quests/:slug": "/quests/nutritious-food",
  "/quests/:slug/council": "/quests/nutritious-food/council",
  "/leagues/:league": "/leagues/fire",
  "/upgrades/:slug": "/upgrades/school-meals-from-nearby-farms",
  "/invite/:token": "/invite/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "/join/:code": "/join/AAAAAAAAAAAA",
};
function upRoutes() {
  const src = fs.readFileSync(path.join(here, "..", "shared", "upRoutes.ts"), "utf8");
  const block = (src.match(/export const UP_ROUTE_PATTERNS[^=]*=\s*\[([\s\S]*?)\n\](?: as const)?;/) || [])[1] || "";
  const all = [...block.matchAll(/"(\/[^"]*)"/g)].map((m) => m[1]);
  const prefix = new URL(BASE).hostname.startsWith("up.") ? "" : "/up";
  return all.map((r) => (r.includes(":") ? UP_SAMPLES[r] : r)).filter(Boolean).map((r) => (prefix && r === "/" ? prefix : prefix + r));
}
const ROUTES = upRoutes().filter((r) => !args.only || r.includes(String(args.only)));
const HOME = ROUTES.find((r) => r === "/" || r === "/up");

const HUB_CSS = /\/assets\/index-[\w-]+\.css(\?|$)/;
const PROPS = [
  "display", "position", "box-sizing", "margin-top", "margin-right", "margin-bottom", "margin-left",
  "padding-top", "padding-right", "padding-bottom", "padding-left",
  "border-top-width", "border-right-width", "border-bottom-width", "border-left-width", "border-top-style", "border-top-color", "border-top-left-radius",
  "border-collapse", "border-spacing", "font-family", "font-size", "font-weight", "font-style", "line-height", "letter-spacing", "text-transform",
  "text-decoration-line", "text-underline-offset", "text-align", "text-indent", "color", "background-color", "background-image", "list-style-type",
  "opacity", "cursor", "vertical-align", "white-space", "appearance", "outline-style", "outline-color", "max-width", "min-width", "min-height",
  "overflow-x", "overflow-y", "z-index", "fill", "stroke", "content-visibility", "scroll-margin-top", "color-scheme", "touch-action", "tab-size",
  "text-rendering", "scrollbar-width", "scrollbar-color",
];
const VIEWPORTS = [
  { name: "phone", width: 412, height: 823, mobile: true },
  { name: "desktop", width: 1280, height: 900, mobile: false },
];

async function open(browser, route, vp, { hub, scripts = true, dialog = false }) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile,
    serviceWorkers: "block", reducedMotion: "reduce",
  });
  if (SESSION) await context.addCookies([{ name: "app_session_id", value: SESSION, domain: new URL(BASE).hostname, path: "/" }]);
  await context.route("**/*", (r) => {
    const u = r.request().url();
    if (!hub && HUB_CSS.test(u)) return r.abort();
    if (!scripts && /\.js(\?|$)/.test(u)) return r.abort();
    return r.continue();
  });
  const page = await context.newPage();
  await page.goto(BASE + route, { waitUntil: "networkidle", timeout: 90000 });
  await page.evaluate(() => document.fonts.ready);
  // Signed in, the server draws no first paint for the home page, so with
  // scripts blocked there is no UP on it to compare.
  if (!scripts && !(await page.$("#up-first-paint"))) {
    await context.close();
    return null;
  }
  // UpShell switches the print stylesheet on; do it here too, so the "on"
  // side has it with scripts blocked.
  if (hub) {
    await page.evaluate(async () => {
      const l = document.querySelector("link[data-up-hub-css]") || [...document.querySelectorAll('link[rel="stylesheet"]')].find((x) => /\/assets\/index-/.test(x.href));
      if (!l) return;
      l.media = "all";
      if (!l.sheet) await new Promise((r) => { l.addEventListener("load", r, { once: true }); setTimeout(r, 5000); });
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
  }
  if (dialog) {
    const b = page.getByRole("button", { name: /take a seat|sign in/i }).first();
    if (!(await b.count())) { await context.close(); return null; }
    await b.click();
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(300);
  return { context, page };
}

async function snapshot(page) {
  return page.evaluate((PROPS) => {
    const out = {};
    const pathOf = (el) => {
      const parts = [];
      for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
        const p = e.parentElement;
        const i = p ? [...p.children].indexOf(e) : 0;
        const cls = e.id === "__crawler_content__" ? "#crawler" : e.id === "root" ? "#root" : e.classList.length ? "." + [...e.classList].slice(0, 2).join(".") : "";
        parts.unshift(`${e.tagName.toLowerCase()}${cls}:${i}`);
      }
      return parts.join(">") || "html";
    };
    const els = [document.documentElement, ...document.body.querySelectorAll("*")];
    for (const el of els) {
      if (["SCRIPT", "STYLE", "LINK", "META", "NOSCRIPT", "TEMPLATE"].includes(el.tagName)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none") { out[pathOf(el)] = { display: "none" }; continue; }
      const r = el.getBoundingClientRect();
      const o = { box: [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 2) / 2).join(",") };
      for (const p of PROPS) o[p] = cs.getPropertyValue(p);
      out[pathOf(el)] = o;
    }
    return out;
  }, PROPS);
}

/** Hub rules matching UP's elements, by rule, with every selector that matched. */
async function hubRules(page, into) {
  const list = await page.evaluate(() => {
    const sheet = [...document.styleSheets].find((s) => s.href && /\/assets\/index-[\w-]+\.css/.test(s.href));
    if (!sheet) return [];
    const els = [document.documentElement, document.body, ...document.querySelectorAll(".up-root, .up-root *, .up-dialog, .up-dialog *")];
    const strip = (sel) => sel
      .replace(/::?(before|after|backdrop|selection|placeholder|marker|file-selector-button|-webkit-[\w-]+|-moz-[\w-]+)/g, "")
      .replace(/:(hover|focus-visible|focus-within|focus|active|visited|disabled|checked|enabled|placeholder-shown|-moz-focusring)(?![\w-])/g, "")
      .trim() || "*";
    const out = [];
    const walk = (rules, ctx) => {
      for (const rule of rules) {
        if (rule instanceof CSSLayerBlockRule) { walk(rule.cssRules, { ...ctx, layer: (ctx.layer ? ctx.layer + "." : "") + rule.name }); continue; }
        if (rule instanceof CSSMediaRule) { if (matchMedia(rule.conditionText).matches) walk(rule.cssRules, { ...ctx, media: [...(ctx.media || []), rule.conditionText] }); continue; }
        if (rule instanceof CSSSupportsRule) { if (CSS.supports(rule.conditionText)) walk(rule.cssRules, ctx); continue; }
        if (!(rule instanceof CSSStyleRule)) continue;
        const hits = rule.selectorText.split(/,(?![^(]*\))/).map((s) => s.trim()).filter((s) => {
          try { return els.some((e) => e.matches(strip(s))); } catch { return false; }
        });
        if (hits.length) out.push({ key: `${ctx.layer || "(unlayered)"}|${(ctx.media || []).join(" and ")}|${rule.selectorText}|${rule.style.cssText}`, layer: ctx.layer || "(unlayered)", media: (ctx.media || []).join(" and "), hits, css: rule.style.cssText });
      }
    };
    walk(sheet.cssRules, {});
    return out;
  });
  for (const r of list) {
    const had = into.get(r.key);
    if (had) for (const h of r.hits) had.hits.add(h);
    else into.set(r.key, { ...r, hits: new Set(r.hits) });
  }
}

const inUp = (k) => /\.up-root|\.up-dialog/.test(k);
// html, body and #root frame UP: their own box, overflow clamp, scrollbar and
// colour scheme shape the page, so those count. What they pass down by
// inheritance (font, line height) shows only through UP's elements, which
// are compared in full.
const isFrame = (k) => k === "html" || /^body:\d+$/.test(k) || /^body:\d+>div#root:\d+$/.test(k);
const FRAME_PROPS = new Set(["box", "display", "position", "margin-top", "margin-right", "margin-bottom", "margin-left",
  "padding-top", "padding-right", "padding-bottom", "padding-left", "border-top-width", "border-right-width", "border-bottom-width",
  "border-left-width", "overflow-x", "overflow-y", "max-width", "min-width", "min-height", "scrollbar-width", "scrollbar-color",
  "color-scheme", "background-color", "background-image", "(element)"]);
const browser = await chromium.launch();
const rules = new Map();
const cases = [];
for (const route of ROUTES) for (const vp of VIEWPORTS) cases.push({ route, vp, label: "page" });
for (const route of ROUTES.filter((r) => r === HOME || /\/quests(\/|$)/.test(r))) for (const vp of VIEWPORTS) cases.push({ route, vp, label: "first paint", scripts: false });
if (HOME) for (const vp of VIEWPORTS) cases.push({ route: HOME, vp, label: "dialog open", dialog: true });

let failing = 0;
let compared = 0;
const detail = [];
for (const c of cases) {
  const on = await open(browser, c.route, c.vp, { hub: true, scripts: c.scripts, dialog: c.dialog });
  if (!on) continue;
  const a = await snapshot(on.page);
  if (args.rules && c.label === "page") await hubRules(on.page, rules);
  await on.context.close();
  const off = await open(browser, c.route, c.vp, { hub: false, scripts: c.scripts, dialog: c.dialog });
  if (!off) continue;
  const b = await snapshot(off.page);
  await off.context.close();
  let up = 0;
  let outside = 0;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k];
    const y = b[k];
    // A margin shows only through where boxes land, and every box is compared.
    // Chromium sometimes resolves an auto margin as 0px off-screen while the
    // box stays put (seen on the live home page, 2026-12-17), so a margin
    // counts only when its element's box moved too.
    const props = !x || !y ? ["(element)"] : Object.keys(x).filter((p) => x[p] !== y[p] && !(p.startsWith("margin-") && x.box === y.box));
    const counted = inUp(k) ? props : isFrame(k) ? props.filter((p) => FRAME_PROPS.has(p)) : [];
    outside += props.length - counted.length;
    up += counted.length;
    for (const p of counted) {
      if (detail.length < 60) detail.push(`${c.route} ${c.vp.name} ${c.label}: ${k.split(">").slice(-3).join(">")} ${p}: on "${x?.[p] ?? "-"}" / off "${y?.[p] ?? "-"}"`);
    }
  }
  compared++;
  if (up) failing++;
  console.log(`${up ? "✗" : "✓"} ${c.route.padEnd(48)} ${c.vp.name.padEnd(8)} ${c.label.padEnd(12)} ${up} that change UP, ${outside} that show nothing`);
}
await browser.close();

if (detail.length) {
  console.log("\nDifferences inside UP (hub file on / off):");
  for (const d of detail) console.log("  " + d);
}
if (args.rules) {
  console.log("\nHub rules that match UP's elements (layer, media, matched selectors):");
  for (const r of rules.values()) console.log(`  [${r.layer}]${r.media ? " @media " + r.media : ""} ${[...r.hits].join(", ")} { ${r.css} }`);
}
if (failing) {
  console.log(`\n${failing} page state(s) look different without the hub's stylesheet. Copy the hub rule behind each into up.css's base block (ADR-84); --rules lists them.`);
  process.exit(1);
}
console.log(`\n✓ ${compared} page states look the same with and without the hub's stylesheet (as ${AS}).`);
