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
 * Planet, and not for crawlers, who would read a stray quote as the page's text.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { FIRST_QUOTE_ID, SeedAndQuote, taoQuotes } from "../../client/src/components/TaoSpinner";

const NOT_A_PERSON = /bot\b|crawl|spider|slurp|GPT|Claude|Perplexity|facebookexternalhit|preview/i;
const PLACEHOLDER = /<div class="loading-placeholder"[^>]*><\/div>/;
/** The hub's own stylesheet, as the build writes it. */
const STYLESHEET = /<link rel="stylesheet" crossorigin href="(\/assets\/index-[\w-]+\.css)">/;

/** The shell with its first sign of life, or the shell as it was. */
export function withFirstSign(html: string, userAgent: string, draw: () => number = Math.random): string {
  const sheet = html.match(STYLESHEET)?.[1];
  // Without the built stylesheet (dev) or the placeholder there is nothing to put it on.
  if (!sheet || !PLACEHOLDER.test(html) || NOT_A_PERSON.test(userAgent)) return html;
  const n = Math.floor(draw() * taoQuotes.length) % taoQuotes.length;
  const sign = renderToStaticMarkup(<SeedAndQuote size={72} quote={taoQuotes[n]!} />);
  return html
    .replace(STYLESHEET, () => [
      `<link rel="preload" as="style" crossorigin href="${sheet}">`,
      // A print stylesheet is fetched without holding anything up. It counts for the screen as soon as it is here.
      `<link rel="stylesheet" crossorigin href="${sheet}" media="print" data-hub-css>`,
      `<script nonce="{{NONCE}}">(function(){var l=document.querySelector("link[data-hub-css]"),on=function(){l.media="all"};l.sheet?on():l.addEventListener("load",on,{once:true})})()</script>`,
      `<noscript><link rel="stylesheet" href="${sheet}"></noscript>`,
    ].join("\n    "))
    .replace(PLACEHOLDER, () => `<div class="loading-placeholder" id="${FIRST_QUOTE_ID}" data-quote="${n}" data-nosnippet><div>${sign}</div></div>
      <script nonce="{{NONCE}}">document.querySelectorAll("#${FIRST_QUOTE_ID} svg").forEach(function(s){s.getAnimations&&s.getAnimations().forEach(function(a){a.startTime=0})})</script>`);
}
