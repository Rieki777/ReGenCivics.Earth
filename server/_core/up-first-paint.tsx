/**
 * The United Planet pages' first paint (ADR-82, ADR-85).
 *
 * The UP app renders only after the hub's shared JavaScript and the UP chunk
 * have loaded, so on a slow phone its first words came about 5 seconds in. For
 * the home, Quest and Council pages the server now draws the nav and the page
 * as plain HTML before #root, styled by the UP stylesheet in the head. When
 * the app mounts it removes this block in the same frame it paints its own
 * copy (UpApp.tsx), so nothing flashes or moves.
 *
 * The page itself is the app's own component, rendered here: UpHomeHero,
 * UpQuestsView, UpQuestView or UpCouncilView. A component drawn here may import
 * only what runs without a browser, so no tRPC, no auth hook and no upUi. The
 * nav uses both, so its markup is written out below, and
 * client/src/pages/up/upFirstPaint.test.tsx fails if it drifts from UpNav, or
 * if a page starts to look different from what is drawn here before its data
 * loads.
 */

import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { UP_EARLY_PRESS_JS, UP_EARLY_SIGN_IN } from "@shared/upEarlyPress";
import { getUpQuest, upNextGameChip } from "@shared/upGame";
import { UP_NAV, upBrandImg } from "@shared/upRoutes";
import { NO_UP_WORDS, type UpWords } from "@shared/upWords";
import { UpCouncilView } from "../../client/src/pages/up/UpCouncilView";
import { UpHomeHero } from "../../client/src/pages/up/UpHomeHero";
import { UpQuestsView } from "../../client/src/pages/up/UpQuestsView";
import { UpQuestView } from "../../client/src/pages/up/UpQuestView";
import { UpWordsProvider } from "../../client/src/pages/up/UpWords";

export const UP_FIRST_PAINT_ID = "up-first-paint";

/**
 * Draws the words again, in Averta, as soon as Averta arrives. A slow phone
 * shows this drawing in its own font first, and a font swapped in place counts
 * for nothing as a paint. The first Averta paint was then the app's copy, and
 * wherever Averta set a paragraph or the heading a little larger, the page's
 * largest paint waited for the app: 4 to 6 seconds on the Quest pages, where
 * the words were there after 2 (2026-12-23). Nothing moves, because the font
 * has already changed. What someone has focused or selected is left alone.
 */
export const UP_REPAINT_JS =
  `document.fonts&&document.fonts.addEventListener("loadingdone",function(){` +
  `var d=document.getElementById("${UP_FIRST_PAINT_ID}"),s=getSelection();` +
  `if(d)d.querySelectorAll("main h1,main p").forEach(function(e){` +
  `if(!e.contains(document.activeElement)&&!(s&&s.rangeCount&&s.containsNode(e,true)))e.replaceWith(e.cloneNode(true))})})`;

/** Text and attribute escaping, as React does it. */
function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

/** UpNav as it renders signed out, with the phone menu closed, on `appPath`. */
export function upNavHtml(base: string, appPath = "/", now: Date = new Date()): string {
  const chip = upNextGameChip(now);
  const links = UP_NAV.map((l) => {
    const current = appPath === l.href || appPath.startsWith(l.href + "/") ? ` aria-current="page"` : "";
    return `<a href="${esc(base + l.href)}"${current}>${esc(l.label)}</a>`;
  }).join("");
  return (
    `<header class="up-nav"><div class="up-wrap">` +
    `<a href="${esc(base + "/")}" class="up-brand" aria-label="UP.Game home">` +
    `<img class="up-brand-icon" src="${esc(upBrandImg("up-icon-reverse.png", 96))}" alt="" width="34" height="34"/>` +
    `<img src="${esc(upBrandImg("upgame-wordmark-white.png", 320))}" alt="UP.Game" width="128" height="22"/></a>` +
    `<nav id="up-nav-links" class="up-nav-links" aria-label="United Planet">${links}` +
    `<button type="button" class="up-nav-signin" data-up-early="${UP_EARLY_SIGN_IN}">Sign in</button></nav>` +
    (chip
      ? `<a href="${esc(base + "/games")}" class="up-nav-chip" aria-label="${esc(chip.ariaLabel)}"><span class="up-nav-chip-dot" aria-hidden="true"></span>${esc(chip.label)}</a>`
      : "") +
    `<button type="button" class="up-nav-toggle" aria-expanded="false" aria-controls="up-nav-links">Menu</button>` +
    `</div></header>`
  );
}

/**
 * What goes in <main> at this path, or null where the server draws nothing.
 * The home page's is for signed-out visitors only: someone with a passport
 * gets a different home, and a swap would jump. The Quest pages are the same
 * for everyone until their Upgrades load, and a Council's until its people do.
 */
function pageFor(appPath: string, signedIn: boolean, now: Date): ReactElement | null {
  if (appPath === "/") return signedIn ? null : <UpHomeHero now={now} />;
  if (appPath === "/quests") return <UpQuestsView upgradeCount={() => null} />;
  const [, slug, council] = appPath.match(/^\/quests\/([^/]+)(\/council)?$/) ?? [];
  const quest = getUpQuest(slug);
  if (!quest) return null;
  return council ? <UpCouncilView quest={quest} members={null} /> : <UpQuestView quest={quest} upgrades={null} />;
}

/**
 * The whole first paint: the app's root, skip link, nav and the page inside
 * <main>. Undefined for a page the server doesn't draw. `appPath` is relative
 * to the UP root (upAppPath in shared/upRoutes.ts). The block says when it was
 * drawn for a visitor without a session, because the home page shows its
 * signed-out view at once to them (SERVED_SIGNED_OUT in UpHome.tsx). `words`
 * are the ones an editor changed, the same set applyUpShell puts in the page.
 */
export function upFirstPaintHtml(
  base: string,
  appPath: string,
  { signedIn = false, now = new Date(), words = NO_UP_WORDS }: { signedIn?: boolean; now?: Date; words?: UpWords } = {},
): string | undefined {
  const page = pageFor(appPath, signedIn, now);
  if (!page) return undefined;
  let body: string;
  try {
    body = renderToStaticMarkup(
      <Router base={base} ssrPath={base + appPath}>
        <UpWordsProvider value={words}>{page}</UpWordsProvider>
      </Router>,
    );
  } catch (err) {
    // The app draws the page anyway, only later. Never fail the request.
    console.error(`[up] first paint failed for ${appPath}`, err);
    return undefined;
  }
  return (
    `<div id="${UP_FIRST_PAINT_ID}" class="up-root"${signedIn ? "" : " data-signed-out"}>` +
    `<a href="#up-main" class="up-skip-link">Skip to main content</a>` +
    upNavHtml(base, appPath, now) +
    `<main id="up-main" class="up-main">${body}</main>` +
    `<script nonce="{{NONCE}}">${UP_REPAINT_JS}</script>` +
    // The menu, "Sign in" and "Join this Quest". It leaves with the rest of the drawing.
    `<script nonce="{{NONCE}}">${UP_EARLY_PRESS_JS}</script>` +
    `</div>`
  );
}
