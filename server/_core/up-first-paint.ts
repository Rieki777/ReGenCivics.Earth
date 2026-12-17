/**
 * The United Planet home page's first paint (ADR-81).
 *
 * The UP app renders only after the hub's shared JavaScript and the UP chunk
 * have loaded, so on a phone the headline appeared about 6 seconds in (the live
 * Lighthouse run, 2026-12-17). For a visitor without a session the server now
 * draws the nav and the hero as plain HTML before #root, styled by the UP
 * stylesheet in the head. When the app mounts it removes this block in the
 * same frame it paints its own copy (UpApp.tsx), so nothing flashes or moves.
 *
 * This markup mirrors UpNav (signed out, menu closed) and UpHomeHero.
 * client/src/pages/up/UpHomeHero.test.tsx renders both and fails if they
 * drift. Signed-in visitors never get it: their home differs, and a swap
 * would jump.
 */

import { upNextGameChip, upNowLine } from "@shared/upGame";
import { UP_NAV, upBrandImg } from "@shared/upRoutes";

export const UP_FIRST_PAINT_ID = "up-first-paint";

/** Text and attribute escaping, as React does it. */
function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

/** UpNav as it renders signed out, with the phone menu closed. */
export function upNavHtml(base: string, now: Date = new Date()): string {
  const chip = upNextGameChip(now);
  const links = UP_NAV.map((l) => `<a href="${esc(base + l.href)}">${esc(l.label)}</a>`).join("");
  return (
    `<header class="up-nav"><div class="up-wrap">` +
    `<a href="${esc(base || "/")}" class="up-brand" aria-label="UP.Game home">` +
    `<img class="up-brand-icon" src="${esc(upBrandImg("up-icon-reverse.png", 96))}" alt="" width="34" height="34"/>` +
    `<img src="${esc(upBrandImg("upgame-wordmark-white.png", 320))}" alt="UP.Game" width="128" height="22"/></a>` +
    `<nav id="up-nav-links" class="up-nav-links" aria-label="United Planet">${links}` +
    `<button type="button" class="up-nav-signin">Sign in</button></nav>` +
    (chip
      ? `<a href="${esc(base + "/games")}" class="up-nav-chip" aria-label="${esc(chip.ariaLabel)}"><span class="up-nav-chip-dot" aria-hidden="true"></span>${esc(chip.label)}</a>`
      : "") +
    `<button type="button" class="up-nav-toggle" aria-expanded="false" aria-controls="up-nav-links">Menu</button>` +
    `</div></header>`
  );
}

/** UpHomeHero. */
export function upHeroHtml(now: Date = new Date()): string {
  return (
    `<section class="up-orbit-hero" aria-labelledby="up-hero-title">` +
    `<div class="up-wrap up-orbit-hero-text">` +
    `<p class="up-eyebrow">United Planet · 2027, the year of Quests</p>` +
    `<h1 class="up-orbit-title" id="up-hero-title">${esc("We don't predict the future.")} <span>We remember it.</span></h1>` +
    `<p class="up-orbit-lead">Choose a mission from the Upgrades surfaced across 43 UP Games, take a seat, and meet the team that remembers it with you.</p>` +
    `<div class="up-row up-orbit-ctas">` +
    `<a href="#up-missions" class="up-btn up-btn-lg">Take a seat on a mission</a>` +
    `<a href="#up-quests" class="up-btn up-btn-ghost up-btn-lg">Enter the 16 Quests</a>` +
    `</div></div>` +
    `<div class="up-horizon"><div class="up-horizon-planet" aria-hidden="true"></div><ol class="up-timeline">` +
    `<li><span class="up-timeline-dot" aria-hidden="true"></span><strong>43 games so far</strong><span>Played in 28 countries, and every one of them filmed.</span></li>` +
    `<li class="up-timeline-now"><span class="up-timeline-dot" aria-hidden="true"><span class="up-pulse"></span></span><strong>2027 · You are here</strong><span>${esc(upNowLine(now))}</span></li>` +
    `<li><span class="up-timeline-dot" aria-hidden="true"></span><strong>The achieved future</strong><span>Where every Gaian speaks from, in the past tense.</span></li>` +
    `</ol></div></section>`
  );
}

/** The whole first paint: the app's root, skip link, nav and the hero inside <main>. */
export function upFirstPaintHtml(base: string, now: Date = new Date()): string {
  return (
    `<div id="${UP_FIRST_PAINT_ID}" class="up-root">` +
    `<a href="#up-main" class="up-skip-link">Skip to main content</a>` +
    upNavHtml(base, now) +
    `<main id="up-main" class="up-main">${upHeroHtml(now)}</main>` +
    `</div>`
  );
}
