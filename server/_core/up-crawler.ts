/**
 * Server-side meta and crawler prose for the United Planet app (ADR-81).
 *
 * The UP app is chosen in the browser by host or by the /up prefix, so without
 * this a reader without JavaScript would get regencivics.earth's title and
 * description on United Planet's pages (the same miss CORE had until
 * 2026-08-30, server/_core/core-crawler.ts). Host or prefix first, then path.
 * Titles come from shared/upMeta.ts, which the app also uses for document.title.
 */

import fs from "fs";
import path from "path";
import { UP_LEAGUES, upQuestsInLeague } from "@shared/upGame";
import { upPageMeta } from "@shared/upMeta";
import { escapeHtml } from "./crawler-content";

export type UpPageContent = { title: string; description: string; bodyHtml: string };

function questList(): string {
  return UP_LEAGUES.map((l) => {
    const items = upQuestsInLeague(l.key)
      .map((q) => `<li>${escapeHtml(q.name)}: ${escapeHtml(q.line)}</li>`)
      .join("");
    return `<h2>${escapeHtml(l.name)}</h2><p>${escapeHtml(l.holds)}.</p><ul>${items}</ul>`;
  }).join("");
}

/** Meta and prose for a UP app path (relative to the UP root). */
export function getUpPageContent(appPath: string, upgrade?: { title: string; story: string } | null): UpPageContent {
  const meta = upPageMeta(appPath, upgrade);
  const intro = `<h1>${escapeHtml(meta.heading)}</h1><p>${escapeHtml(meta.description)}</p>`;
  const bodyHtml = appPath === "/" || appPath === "/quests"
    ? `${intro}<p>We don't predict the future. We remember it.</p>${questList()}`
    : intro;
  return { title: meta.title, description: meta.description, bodyHtml };
}

/** United Planet's share card, in R2 (scripts/upload-up-assets.mjs). */
export const UP_OG_IMAGE = "https://assets.regencivics.earth/up/brand/og-united-planet.png";
const UP_OG_ALT = "United Planet: We don't predict the future. We remember it.";
const UP_SITE = "United Planet · UP.Game";
/**
 * The Averta files up.css asks for, preloaded on every UP page. They are cut
 * to Latin (about 29 KB each, from 75 KB; Rye, 2026-12-17: the licence allows
 * it), and the cut is in scripts/upload-up-assets.mjs. A preload that names a
 * file the CSS doesn't is downloaded twice, so server/upShell.test.ts checks
 * this list against up.css.
 */
export const UP_FONTS = ["averta-light-latin.woff2", "averta-regular-latin.woff2", "averta-bold-latin.woff2"];
/** United Planet's night sky, --up-ink in up.css. */
export const UP_NIGHT = "#0b0420";

let upAssetsCache: { dir: string; js: string | null; css: string | null } | null = null;

/** The UP app's built chunk and stylesheet in dist/public/assets, read once. */
export function findUpAssets(assetsDir: string): { js: string | null; css: string | null } {
  if (upAssetsCache && upAssetsCache.dir === assetsDir) return upAssetsCache;
  let js: string | null = null;
  let css: string | null = null;
  try {
    for (const f of fs.readdirSync(assetsDir)) {
      if (!js && /^UpApp-[\w-]+\.js$/.test(f)) js = f;
      if (!css && /^UpApp-[\w-]+\.css$/.test(f)) css = f;
    }
  } catch {
    /* no build here: preload nothing */
  }
  upAssetsCache = { dir: assetsDir, js, css };
  return upAssetsCache;
}

let upCssTextCache: { path: string; text: string | null } | null = null;

/**
 * The UP stylesheet's text, for inlining into pages with a first paint
 * (ADR-84), read once. Null when it can't be inlined safely: missing, or holding a
 * "</style" that would end the element early.
 */
export function readUpCssText(assetsDir: string, css: string): string | null {
  const file = path.join(assetsDir, css);
  if (upCssTextCache && upCssTextCache.path === file) return upCssTextCache.text;
  let text: string | null = null;
  try {
    text = fs.readFileSync(file, "utf8");
    if (/<\/style/i.test(text)) text = null;
  } catch {
    text = null;
  }
  upCssTextCache = { path: file, text };
  return text;
}

/** The hub's own stylesheet in the built shell: index-<hash>.css. */
const HUB_CSS_LINK = /<link\b(?=[^>]*\brel="stylesheet")(?=[^>]*\bhref="\/assets\/index-[\w-]+\.css")[^>]*?\s*\/?>/;

/**
 * Shape the served shell for a United Planet page (ADR-81):
 * - link the UP stylesheet and preload the UP chunk and Averta, so they
 *   download beside the hub bundle instead of after it (the live Lighthouse
 *   run put the mobile LCP at 6 to 7 seconds behind that chain);
 * - send the hub's stylesheet as a print stylesheet, so it downloads without
 *   holding the first paint; UpShell (App.tsx) switches it on once it renders
 *   (ADR-84). UP needs none of it to look right: up.css carries the hub rules
 *   that reach UP's elements. On the phone Lighthouse run, the 64 KB file
 *   held the server-drawn hero until about 0.9 s and every script before it
 *   was counted against the paint;
 * - paint the page United Planet's night colour from the first byte, where the
 *   hub's green loading placeholder and theme colour showed before;
 * - with `firstPaint` (the home page signed out, and the Quest pages), draw
 *   the nav and the page as plain HTML before #root
 *   (server/_core/up-first-paint.tsx), with the UP stylesheet inline so the
 *   page paints from this one response. A print
 *   link to the same file stays, because Vite's chunk loader skips a
 *   stylesheet already linked and would otherwise fetch it before the app
 *   mounts. Only with a built stylesheet: unstyled, the page would be worse
 *   than the placeholder;
 * - drop the hub's Quicksand preload, which the UP app never uses;
 * - name United Planet in the share card's site name and image alt text.
 * Function replacements throughout, as in injectMetaTags.
 */
export function applyUpShell(html: string, assetsDir: string, opts: { firstPaint?: string } = {}): string {
  const { js, css } = findUpAssets(assetsDir);
  const firstPaint = css && opts.firstPaint ? opts.firstPaint : "";
  const inlineCss = firstPaint && css ? readUpCssText(assetsDir, css) : null;
  const links = [
    `<style>html,body{background-color:${UP_NIGHT}}</style>`,
    css && inlineCss ? `<style data-up-css>${inlineCss}</style>` : "",
    css ? `<link rel="stylesheet" href="/assets/${css}"${inlineCss ? ' media="print"' : ""} />` : "",
    js ? `<link rel="modulepreload" crossorigin href="/assets/${js}" />` : "",
    ...UP_FONTS.map((f) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="/api/up/fonts/${f}" />`),
  ].filter(Boolean).join("\n    ");
  const placeholder = firstPaint ? "" : `<div style="min-height:100vh;background:${UP_NIGHT}" aria-hidden="true"></div>`;
  return html
    .replace(HUB_CSS_LINK, (link) => (css ? link.replace(/\s*\/?>$/, ` media="print" data-up-hub-css>`) : link))
    .replace(/\s*<link rel="preload" as="font" type="font\/woff2" crossorigin href="\/fonts\/quicksand-latin\.woff2" \/>/, () => "")
    .replace(/(<meta name="theme-color" content=")[^"]*(")/, `$1${UP_NIGHT}$2`)
    .replace(/(<meta property="og:site_name" content=")[^"]*(")/, (_m, open: string, close: string) => `${open}${escapeHtml(UP_SITE)}${close}`)
    .replace(/(<meta property="og:image:alt" content=")[^"]*(")/, (_m, open: string, close: string) => `${open}${escapeHtml(UP_OG_ALT)}${close}`)
    .replace(/(<meta name="twitter:image:alt" content=")[^"]*(")/, (_m, open: string, close: string) => `${open}${escapeHtml(UP_OG_ALT)}${close}`)
    // United Planet writes British English; the hub's shell says en_US.
    .replace(/(<meta property="og:locale" content=")[^"]*(")/, "$1en_GB$2")
    .replace(/<div id="root">[\s\S]*?<div class="loading-placeholder"[^>]*><\/div>\s*<\/div>/, () => `${firstPaint}<div id="root">${placeholder}</div>`)
    .replace("</head>", () => `    ${links}\n  </head>`);
}
