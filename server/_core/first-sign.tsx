/**
 * The first sign of life (ADR-100): the turning seed and a quote come with the
 * page itself, so a phone on a slow line shows them within a second. Until
 * 2026-12 it showed an empty green screen until the app's code had arrived and
 * run, a little over three seconds.
 *
 * It is the app's own waiting screen (client/src/components/TaoSpinner.tsx),
 * rendered here into #root. The app carries on from it: the same quote, the
 * seed at the same turn, both in the same place, until the page is there.
 *
 * Nothing may hold it back, so the hub's stylesheet no longer blocks the first
 * drawing. Everything this needs is written on the elements and in index.html;
 * the app waits for the stylesheet before it draws (client/src/lib/whenStyled.ts).
 *
 * Not on the pages the server draws in full (ADR-89), not on CORE or United
 * Planet, and only for a browser that is opening a page: a program that reads
 * it would take a stray quote for the page's text.
 */
import type { Request } from "express";
import { renderToStaticMarkup } from "react-dom/server";
import { FIRST_QUOTE_ID, SeedAndQuote, taoQuotes } from "../../client/src/components/TaoSpinner";
import { isReader } from "./readers";
import { isPageLoad } from "./security";

const PLACEHOLDER = /<div class="loading-placeholder"[^>]*><\/div>/;
/** The hub's own stylesheet, as the build writes it. */
const STYLESHEET = /<link rel="stylesheet" crossorigin href="(\/assets\/index-[\w-]+\.css)">/;

/** The shell with its first sign of life, or the shell as it was. `bare`: the page has no header to stand below. */
export function withFirstSign(html: string, req: { headers: Request["headers"] }, { bare = false, draw = Math.random }: { bare?: boolean; draw?: () => number } = {}): string {
  const sheet = html.match(STYLESHEET)?.[1];
  // Without the built stylesheet (dev) or the placeholder there is nothing to put it on.
  if (!sheet || !PLACEHOLDER.test(html) || !isPageLoad(req) || isReader(String(req.headers["user-agent"] ?? ""))) return html;
  const n = Math.floor(draw() * taoQuotes.length) % taoQuotes.length;
  const sign = renderToStaticMarkup(<SeedAndQuote size={72} quote={taoQuotes[n]!} />);
  return html
    .replace(STYLESHEET, () => [
      `<link rel="preload" as="style" crossorigin href="${sheet}">`,
      // A print stylesheet is fetched without holding anything up. It counts for the screen as soon as it is here.
      `<link rel="stylesheet" crossorigin href="${sheet}" media="print" data-hub-css>`,
      // One that failed is noted, so the app doesn't wait for it (client/src/lib/whenStyled.ts).
      `<script nonce="{{NONCE}}">(function(){var l=document.querySelector("link[data-hub-css]"),on=function(){l.media="all"};l.sheet?on():(l.addEventListener("load",on,{once:true}),l.addEventListener("error",function(){l.dataset.failed="1"},{once:true}))})()</script>`,
      // Without scripts nothing is on its way. Asked for in the same way as above, or it is fetched twice.
      `<noscript><style>#${FIRST_QUOTE_ID}{display:none}</style><link rel="stylesheet" crossorigin href="${sheet}"></noscript>`,
    ].join("\n    "))
    .replace(PLACEHOLDER, () => `<div class="loading-placeholder" id="${FIRST_QUOTE_ID}" data-quote="${n}" data-nosnippet${bare ? ' style="--head:0px"' : ""}><div>${sign}</div></div>
      <script nonce="{{NONCE}}">document.querySelectorAll("#${FIRST_QUOTE_ID} svg").forEach(function(s){s.getAnimations&&s.getAnimations().forEach(function(a){a.startTime=0})})</script>`);
}
