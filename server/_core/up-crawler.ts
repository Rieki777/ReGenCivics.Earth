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
import { UP_COUNCIL_LEAD, UP_COUNCIL_WAYS } from "@shared/upCouncil";
import { getUpLeague, getUpQuest, UP_EMBASSIES, UP_GAMES_2027, UP_LEAGUES, upQuestsInLeague, type UpLeagueKey } from "@shared/upGame";
import { UP_SITE_DESCRIPTION, UP_SITE_NAME, upPageMeta } from "@shared/upMeta";
import { UP_ORIGIN, upBrandImg } from "@shared/upRoutes";
import { formatDateRange } from "../../client/src/pages/up/upMarks";
import { leagueInWords, NO_UP_WORDS, questInWords, UP_WORDS_TAG, type UpWords } from "@shared/upWords";
import { escapeHtml } from "./crawler-content";

export type UpPageContent = { title: string; description: string; bodyHtml: string; jsonld?: object };

function questsOf(league: UpLeagueKey, words: UpWords): string {
  const items = upQuestsInLeague(league).map((q) => questInWords(q, words)).map((q) => `<li>${escapeHtml(q.name)}: ${escapeHtml(q.line)}</li>`);
  return `<ul>${items.join("")}</ul>`;
}

function questList(words: UpWords): string {
  return UP_LEAGUES.map((l) => leagueInWords(l, words)).map((l) => `<h2>${escapeHtml(l.name)}</h2><p>${escapeHtml(l.holds)}.</p>${questsOf(l.key, words)}`).join("");
}

/** The words a page needs its data for, from the same shared lists the page reads. */
function pageList(appPath: string, words: UpWords): string {
  if (appPath === "/" || appPath === "/quests") return `<p>We don't predict the future. We remember it.</p>${questList(words)}`;
  if (appPath === "/games") {
    const games = UP_GAMES_2027.map((g) =>
      `<li>${escapeHtml(g.title)}: ${escapeHtml(g.place)}, ${escapeHtml(formatDateRange(g.start, g.end))}.${g.note ? ` ${escapeHtml(g.note)}` : ""}</li>`);
    return `<ol>${games.join("")}</ol>`;
  }
  if (appPath === "/embassies") {
    const places = UP_EMBASSIES.map((e) => `<li>${escapeHtml(e.name)}, ${escapeHtml(e.place)}: ${escapeHtml(e.line)} ${escapeHtml(e.status)}</li>`);
    return `<ul>${places.join("")}</ul>`;
  }
  // How a Council works. Who is on one is never written here: the page shows
  // each name once that person has said yes, and can take it away again.
  if (getUpQuest(appPath.match(/^\/quests\/([^/]+)\/council$/)?.[1])) {
    const ways = UP_COUNCIL_WAYS.map((w) => `<li>${escapeHtml(w.title)}: ${escapeHtml(w.words)}</li>`);
    return `<p>${escapeHtml(UP_COUNCIL_LEAD)}</p><h2>How someone joins</h2><ul>${ways.join("")}</ul><p>Playing needs none of this. Anyone with a passport can join this Quest's missions.</p>`;
  }
  const league = getUpLeague(appPath.match(/^\/leagues\/([^/]+)$/)?.[1]);
  return league ? questsOf(league.key, words) : "";
}

/** Who this site is, on the home page: search engines read a site's name from there. */
const UP_WEBSITE = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: UP_SITE_NAME,
  url: `${UP_ORIGIN}/`,
  description: UP_SITE_DESCRIPTION,
  inLanguage: "en-GB",
};

/** Meta and prose for a UP app path (relative to the UP root), in the words an editor changed where there are any. */
export function getUpPageContent(appPath: string, upgrade?: { title: string; story: string } | null, words: UpWords = NO_UP_WORDS): UpPageContent {
  const meta = upPageMeta(appPath, upgrade, words);
  const intro = `<h1>${escapeHtml(meta.heading)}</h1><p>${escapeHtml(meta.description)}</p>`;
  return {
    title: meta.title,
    description: meta.description,
    bodyHtml: intro + pageList(appPath, words),
    ...(appPath === "/" ? { jsonld: UP_WEBSITE } : {}),
  };
}

/** United Planet's share card, in R2 (scripts/upload-up-assets.mjs). */
export const UP_OG_IMAGE = "https://assets.regencivics.earth/up/brand/og-united-planet.png";
const UP_OG_ALT = "United Planet: We don't predict the future. We remember it.";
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

/**
 * The edited words inside the page, for the app to start from, so it draws the
 * same ones this page was drawn with (client/src/pages/up/UpWordsFromPage.tsx).
 * Data, not a script: nothing runs it. "<" is escaped so no words can end the
 * element early.
 */
export function upWordsTag(words: UpWords): string {
  return `<script type="application/json" id="${UP_WORDS_TAG}">${JSON.stringify(words).replace(/</g, "\\u003c")}</script>`;
}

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

/**
 * The structured data in the shell, which describes the hub. A page of another
 * body, United Planet's or the church's, goes without it and carries its own.
 */
const SHELL_JSONLD = /\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/g;

export function withoutShellJsonLd(shell: string): string {
  return shell.replace(SHELL_JSONLD, "");
}

/**
 * What the hub's head says about the hub, none of it true of United Planet:
 * its organisation, course and questions as structured data, its author,
 * keywords and accounts, its blog feed, its icons, and the app it installs as.
 * AI assistants read all of it on every UP page until 2026-12-23.
 */
const HUB_ONLY: readonly RegExp[] = [
  SHELL_JSONLD,
  /\s*<meta name="(?:title|keywords|author|googlebot|bingbot|geo\.region|geo\.placename|twitter:site|twitter:creator)"[^>]*>/g,
  /\s*<meta property="article:publisher"[^>]*>/g,
  /\s*<link rel="alternate" type="application\/rss\+xml"[^>]*>/g,
  /\s*<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*>/g,
];

/**
 * United Planet's icon. UpApp.tsx leaves the tab's icon alone when it finds
 * this one. A phone's home screen gets the stored PNG: pictures at a width
 * come as WebP (ADR-95), which not every iPhone takes for that.
 */
const upIconLinks = [
  `<link rel="icon" data-up-icon href="${escapeHtml(upBrandImg("up-icon-color.png", 96))}" />`,
  `<link rel="apple-touch-icon" data-up-icon href="https://assets.regencivics.earth/up/brand/up-icon-color.png" />`,
];

/** The hub's own stylesheet in the built shell: index-<hash>.css. */
const HUB_CSS_LINK = /<link\b(?=[^>]*\brel="stylesheet")(?=[^>]*\bhref="\/assets\/index-[\w-]+\.css")[^>]*?\s*\/?>/;

/**
 * The head's links to the two files United Planet's host answers with its
 * own: llms.txt and the sitemap (server/lib/upMachineFiles.ts). The shell
 * gives each as a path, which a browser reads against the host the page was
 * asked on.
 */
const OWN_FILE_LINKS = /(<link\b[^>]*\bhref=")(\/(?:llms\.txt|sitemap\.xml))(")/g;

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
 * - with `firstPaint` (the home page signed out, the Quest and Council pages), draw
 *   the nav and the page as plain HTML before #root
 *   (server/_core/up-first-paint.tsx), with the UP stylesheet inline so the
 *   page paints from this one response. A print
 *   link to the same file stays, because Vite's chunk loader skips a
 *   stylesheet already linked and would otherwise fetch it before the app
 *   mounts. Only with a built stylesheet: unstyled, the page would be worse
 *   than the placeholder;
 * - carry the edited words, so the app shows the ones drawn here: after the
 *   drawing, which never waits for them, and before #root. Without `words` the
 *   page has none, and the app asks for them itself;
 * - drop the hub's Quicksand preload, which the UP app never uses;
 * - name United Planet in the share card's site name and image alt text;
 * - take out what the hub's head says about the hub (HUB_ONLY), and put United
 *   Planet's icon in place of the hub's;
 * - give the head's links to llms.txt and the sitemap United Planet's own
 *   address (OWN_FILE_LINKS): a United Planet page also answers under /up on
 *   the hub's host, and there a path alone would lead to the hub's files;
 * - with `listed: false` (a page for one person, or no page at all), ask
 *   search engines to leave it out.
 * Function replacements throughout, as in injectMetaTags.
 */
export function applyUpShell(html: string, assetsDir: string, opts: { firstPaint?: string; listed?: boolean; words?: UpWords | null } = {}): string {
  const { js, css } = findUpAssets(assetsDir);
  const firstPaint = css && opts.firstPaint ? opts.firstPaint : "";
  const inlineCss = firstPaint && css ? readUpCssText(assetsDir, css) : null;
  const links = [
    ...upIconLinks,
    `<style>html,body{background-color:${UP_NIGHT}}</style>`,
    css && inlineCss ? `<style data-up-css>${inlineCss}</style>` : "",
    css ? `<link rel="stylesheet" href="/assets/${css}"${inlineCss ? ' media="print"' : ""} />` : "",
    js ? `<link rel="modulepreload" crossorigin href="/assets/${js}" />` : "",
    ...UP_FONTS.map((f) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="/api/up/fonts/${f}" />`),
  ].filter(Boolean).join("\n    ");
  const placeholder = firstPaint ? "" : `<div style="min-height:100vh;background:${UP_NIGHT}" aria-hidden="true"></div>`;
  return HUB_ONLY.reduce((out, tag) => out.replace(tag, () => ""), html)
    .replace(OWN_FILE_LINKS, (_m, open: string, file: string, close: string) => `${open}${UP_ORIGIN}${file}${close}`)
    .replace(/(<meta name="robots" content=")[^"]*(")/, (tag) => (opts.listed === false ? '<meta name="robots" content="noindex, follow"' : tag))
    .replace(HUB_CSS_LINK, (link) => (css ? link.replace(/\s*\/?>$/, ` media="print" data-up-hub-css>`) : link))
    .replace(/\s*<link rel="preload" as="font" type="font\/woff2" crossorigin href="\/fonts\/quicksand-latin\.woff2" \/>/, () => "")
    .replace(/(<meta name="theme-color" content=")[^"]*(")/, `$1${UP_NIGHT}$2`)
    .replace(/(<meta property="og:site_name" content=")[^"]*(")/, (_m, open: string, close: string) => `${open}${escapeHtml(UP_SITE_NAME)}${close}`)
    .replace(/(<meta property="og:image:alt" content=")[^"]*(")/, (_m, open: string, close: string) => `${open}${escapeHtml(UP_OG_ALT)}${close}`)
    .replace(/(<meta name="twitter:image:alt" content=")[^"]*(")/, (_m, open: string, close: string) => `${open}${escapeHtml(UP_OG_ALT)}${close}`)
    // United Planet writes British English; the hub's shell says en_US.
    .replace(/(<meta property="og:locale" content=")[^"]*(")/, "$1en_GB$2")
    .replace(/<div id="root">[\s\S]*?<div class="loading-placeholder"[^>]*><\/div>\s*<\/div>/, () => `${firstPaint}${opts.words ? upWordsTag(opts.words) : ""}<div id="root">${placeholder}</div>`)
    .replace("</head>", () => `    ${links}\n  </head>`);
}
