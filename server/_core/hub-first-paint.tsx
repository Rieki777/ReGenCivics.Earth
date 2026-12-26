/**
 * The hub's first paint (ADR-89): "/" and "/fund" drawn as HTML before #root
 * for a visitor without a session, so a phone shows the page's words and its
 * painting before the app's JavaScript (about 240 KB compressed) arrives.
 *
 * The block is the app's own components rendered here, inside the same
 * providers App.tsx and main.tsx give them, so it cannot drift from what the
 * app draws. Auth is still "loading" on the server, which is also the app's
 * first frame, so the nav matches too. FirstPaintContext tells the components
 * they are being drawn here (client/src/lib/firstPaint.ts): fades start
 * finished, the quote screen stays away, the welcome dialog is drawn open.
 *
 * The block sits over the top of the page (position absolute, below the
 * app's sticky header), so #root starts at the top and nothing moves when it
 * goes. Home.tsx and Fund.tsx remove it in their first layout effect, in the
 * same frame they paint their own copy.
 *
 * The inline script at its top runs before the block is painted. It reads
 * what only the browser knows: whether this visitor has seen the welcome
 * dialog (data-fp-intro on <html>) and whether they have been here before
 * (data-fp-return, which picks "Welcome" or "Welcome Back"). It also keeps
 * taps: Skip and close work at once; every other button that needs the app
 * (data-fp-tap) is remembered, and the component that owns it honours the tap
 * as it mounts (tappedEarly and earlyTaps in client/src/lib/firstPaint.ts).
 * A button added to these pages needs its own data-fp-tap, or an early tap on
 * it does nothing. And a link followed before the app starts takes ?ref, ?src
 * and ?ctx along: only the app writes down who invited someone, and it hasn't
 * run yet.
 *
 * Anything rendered here must load and render without a browser.
 * server/hubFirstPaint.test.tsx renders both pages in Node to hold that.
 */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpLink } from "@trpc/client";
import superjson from "superjson";
import { Router } from "wouter";
import { trpc } from "../../client/src/lib/trpc";
import { FirstPaintContext, HUB_FIRST_PAINT_ID } from "../../client/src/lib/firstPaint";
import { LanguageProvider } from "../../client/src/contexts/LanguageContext";
import { ThemeProvider } from "../../client/src/contexts/ThemeContext";
import { TooltipProvider } from "../../client/src/components/ui/tooltip";
import Navigation from "../../client/src/components/Navigation";
import { RegenIntroGate } from "../../client/src/components/RegenIntroGate";
import { HomeFrame, HomeWelcome } from "../../client/src/pages/homeFirstView";
import Fund from "../../client/src/pages/Fund";

/** The paths the server draws. */
export const HUB_FIRST_PAINT_PATHS = ["/", "/fund"] as const;

function pageFor(path: string): ReactElement | null {
  if (path === "/") {
    return (
      <HomeFrame loading>
        <HomeWelcome onShowFullPage={() => {}} />
      </HomeFrame>
    );
  }
  if (path === "/fund") return <Fund />;
  return null;
}

/**
 * Goes in <head>, ahead of the stylesheet (hubFirstPaintHeadScript): placed
 * in the block it had to wait for the stylesheet before it could run, and the
 * parser with it, so the block was read only after the stylesheet arrived and
 * showed about a second later on a throttled phone. Same keys and tests as
 * RegenIntroGate and useIsReturnVisitor.
 */
const HEAD_SCRIPT = `(function(){
var d=document.documentElement,ls;
d.classList.add("fp-wait");
window.__hubFpApp=function(){var u=window.__hubFpEntry;if(!u||window.__hubFpStarted)return;if(!document.getElementById("root")){document.addEventListener("DOMContentLoaded",window.__hubFpApp);return}window.__hubFpStarted=1;var e=document.createElement("script");e.type="module";e.crossOrigin="";e.src=u;document.head.appendChild(e)};
setTimeout(window.__hubFpApp,4000);
window.addEventListener("load",function(){setTimeout(window.__hubFpApp,0)});
try{ls=window.localStorage}catch(e){}
try{if(!ls||!ls.getItem("regen-intro-seen"))d.setAttribute("data-fp-intro","")}catch(e){d.setAttribute("data-fp-intro","")}
try{if(parseInt(ls.getItem("regen_civics_visit_count")||"0",10)>=1&&ls.getItem("regen_civics_onboarding_dismissed")!=="true")d.setAttribute("data-fp-return","")}catch(e){}
document.addEventListener("click",function(e){
var on=e.target&&e.target.closest?e.target:null;if(!on)return;
var l=on.closest("#${HUB_FIRST_PAINT_ID} a[href^='/']");
if(l&&location.search)try{var from=new URLSearchParams(location.search),to=new URL(l.href);["ref","src","ctx"].forEach(function(k){if(from.get(k)&&!to.searchParams.has(k))to.searchParams.set(k,from.get(k))});l.href=to.href}catch(x){}
var t=on.closest("#${HUB_FIRST_PAINT_ID} [data-fp-tap]");
if(!t)return;
var n=t.getAttribute("data-fp-tap");
if(n==="intro-close"){try{ls.setItem("regen-intro-seen","true")}catch(x){}d.removeAttribute("data-fp-intro");return}
var a=window.__hubFpTaps=window.__hubFpTaps||[],i=a.indexOf(n);if(i>=0)a.splice(i,1);a.push(n);
t.setAttribute("aria-busy","true");
},true);
})();`;

/**
 * Shows the block once it is all parsed and its fonts are in, or 2.5 s after
 * the parse at the latest. Normally the fonts (preloaded, 80 KB) are in before
 * the stylesheet. Fonts held back past the cap re-wrap the words when they
 * land (layout shift 0.06 on home, 0.14 on /fund with Verdana as the
 * fallback, in a test that delayed them 4 s); 2.5 s keeps that rare. Shown
 * earlier, a phone painted it in stages, as the HTML streamed in and each
 * font swapped, and its words moved several times in the first second
 * (measured, throttled phone). Without JavaScript the head script never
 * hides it.
 */
const SHOW_SCRIPT = `(function(){
var d=document.documentElement;function show(){d.classList.remove("fp-wait");if(window.__hubFpApp)requestAnimationFrame(function(){requestAnimationFrame(function(){setTimeout(window.__hubFpApp,0)})})}
var f=document.fonts;if(!f||!f.load){show();return}
var t=setTimeout(show,2500);
Promise.all(["1em Quicksand","1em Nunito","1em Righteous"].map(function(x){return f.load(x)})).then(function(){clearTimeout(t);show()},function(){clearTimeout(t);show()});
})();`;

const FONT_PRELOADS = ["nunito-latin.woff2", "righteous-latin.woff2"]
  .map((f) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="/fonts/${f}">`)
  .join("");

const BLOCK_CSS =
  // The page's own green: without it the app's dark loading screen showed
  // through beside /fund's breadcrumb while the app took over.
  `#${HUB_FIRST_PAINT_ID}{position:absolute;top:0;left:0;right:0;z-index:45;background:#1a472a}` +
  // Laid out while it waits (hidden, not display:none), so showing it is a
  // repaint and not a first layout of the whole page on a slow phone's CPU.
  `html.fp-wait #${HUB_FIRST_PAINT_ID}{visibility:hidden}` +
  // The welcome dialog, only for a first visit.
  `html:not([data-fp-intro]) #${HUB_FIRST_PAINT_ID} [data-fp-intro-dialog]{display:none}` +
  // One greeting of the two.
  `html[data-fp-return] #${HUB_FIRST_PAINT_ID} .fp-newcomer,html:not([data-fp-return]) #${HUB_FIRST_PAINT_ID} .fp-return{display:none}` +
  // A tap that waits for the app shows it was heard.
  `#${HUB_FIRST_PAINT_ID} [aria-busy="true"]{opacity:.6;transition:opacity .15s}`;

/**
 * A drawing is kept for a minute. Everyone without a session gets the same
 * one, and drawing it takes 7 to 8 ms of the server's only thread, so a hall
 * of people opening the site together would have waited in line for it. A page
 * that failed is kept as "none", so it is tried and logged once a minute.
 */
const KEEP_MS = 60_000;
const kept = new Map<string, { html: string | undefined; until: number }>();

/**
 * The first paint for this path, or undefined where the server draws none:
 * other paths, signed-in visitors (their header and home differ, and a swap
 * would jump), maintenance mode (App.tsx shows a notice and no page), and any
 * render that throws (the app draws the page anyway).
 */
export function hubFirstPaintHtml(path: string, { signedIn = false }: { signedIn?: boolean } = {}): string | undefined {
  if (signedIn || process.env.VITE_MAINTENANCE_MODE === "true") return undefined;
  const page = pageFor(path);
  if (!page) return undefined;
  const last = kept.get(path);
  if (last && Date.now() < last.until) return last.html;
  const html = draw(path, page);
  kept.set(path, { html, until: Date.now() + KEEP_MS });
  return html;
}

function draw(path: string, page: ReactElement): string | undefined {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const trpcClient = trpc.createClient({
    links: [httpLink({ url: "http://first-paint.invalid/api/trpc", transformer: superjson })],
  });
  let body: string;
  try {
    body = renderToStaticMarkup(
      <FirstPaintContext.Provider value>
        <trpc.Provider client={trpcClient} queryClient={queryClient}>
          <QueryClientProvider client={queryClient}>
            <LanguageProvider>
              <Router ssrPath={path}>
                <ThemeProvider defaultTheme="dark" switchable={false}>
                  <TooltipProvider>
                    <Navigation firstPaint />
                    <main id="main-content" tabIndex={-1} className="pb-[calc(5rem_+_env(safe-area-inset-bottom,0px))]">
                      {page}
                    </main>
                    <RegenIntroGate />
                  </TooltipProvider>
                </ThemeProvider>
              </Router>
            </LanguageProvider>
          </QueryClientProvider>
        </trpc.Provider>
      </FirstPaintContext.Provider>,
    );
  } catch (err) {
    console.error(`[hub] first paint failed for ${path}`, err);
    return undefined;
  }
  return (
    // The copy paints before the app, so the fonts it shows must be there by
    // then too: a body or button font landing later re-wraps the words and
    // moves them (measured: two shifts at 2.9 s and 4.0 s on a throttled
    // phone). index.html preloads Quicksand; these are Nunito (body) and
    // Righteous (the Participate button).
    FONT_PRELOADS +
    `<style data-hub-first-paint>${BLOCK_CSS}</style>` +
    `<div id="${HUB_FIRST_PAINT_ID}" data-path="${path}">` +
    body +
    `<script nonce="{{NONCE}}">${SHOW_SCRIPT}</script>` +
    `</div>`
  );
}

/**
 * The head half of the first paint: marks <html> before anything renders,
 * and holds the address of the app's entry for the loader.
 */
export function hubFirstPaintHeadScript(entry: string | null): string {
  const set = entry ? `window.__hubFpEntry=${JSON.stringify(entry)};` : "";
  return `<script nonce="{{NONCE}}">${set}${HEAD_SCRIPT}</script>`;
}

/**
 * The app starts after the drawn page is on screen. Its entry script, left
 * where Vite put it, ran as soon as it arrived and its long tasks on a slow
 * phone's CPU held back the first frame of the page that was already there
 * (measured: first paint 3.4 to 3.7 s with the app blocked, 4.4 to 4.7 s
 * with it). The entry becomes a loader the show script calls two frames
 * after the page appears, with the window's load event and a 4 s timer
 * behind it so the app always starts. Its modulepreloads keep downloading
 * meanwhile, so nothing waits on the network. A page without the entry tag
 * is returned unchanged.
 *
 * The app never starts before its own #root is there: on a connection that
 * stalled half way through the page the 4 s timer started a cached app with
 * nowhere to draw, which it took for a broken build, so it threw its caches
 * away and reloaded.
 */
export function startAppAfterFirstPaint(html: string): { html: string; entry: string | null } {
  const m = html.match(/<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"[^>]*><\/script>/);
  if (!m) return { html, entry: null };
  // Still fetched from the start, at low priority; only running it waits.
  const preload = `<link rel="modulepreload" fetchpriority="low" crossorigin href="${m[1]}">`;
  return { html: html.replace(m[0], () => preload), entry: m[1] };
}
