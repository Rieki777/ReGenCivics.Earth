import { ALLIANCE_SHARE } from "../../shared/allianceApplication";
import { BOUNTIES_META } from "../../shared/bountyCopy";
import express, { type Express, type Request } from "express";
import { COOP } from "../../shared/fund";
import { SITE_DESCRIPTION } from "../../shared/siteCopy";
import fs from "fs";
import { type Server } from "http";
import { nanoid } from "nanoid";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import viteConfig from "../../vite.config";
import { resolveCrawlerContent, wrapForInjection, type CrawlerContent } from "./crawler-content";
import { blogPostWords, withBlogWords } from "./blog-words";
import { escapeHtml, keepBraces, keepJsonBraces, pageWords, pageWordsOn, WAIT_FOR_WORDS, wordsNotHere } from "./page-words";
import { isCoreErrand, isCoreHost, isCorePage, getCorePageContent } from "./core-crawler";
import { applyUpShell, getUpPageContent, UP_OG_IMAGE, withoutShellJsonLd } from "./up-crawler";
import { upUpgradeShare } from "../lib/upUpgradeShare";
import { startUpWords, upWordsForPage } from "../lib/upWords";
import { upFirstPaintHtml } from "./up-first-paint";
import { withFirstSign } from "./first-sign";
import { isReader } from "./readers";
import { withLimit } from "../lib/timeLimit";
import { postIsEdited } from "../lib/editedPosts";
import { recordAnswer, type RecordAnswer } from "../lib/recordExists";
import { pageHead } from "../lib/pageHead";
import { hubFirstPaintHeadScript, hubFirstPaintHtml, startAppAfterFirstPaint } from "./hub-first-paint";
import { COOKIE_NAME } from "@shared/const";
import { isBareRoute } from "@shared/bareRoutes";
import { isUpPage, upPageIsPersonal } from "@shared/upMeta";
import { upAppPath, isUpHostname, UP_ORIGIN, UP_PATH_BASE } from "@shared/upRoutes";
import { CORE_SITE_URL } from "@shared/villageOsOffer";
import { LEARN_SLUGS } from "@shared/learnContent";
import { matchesAppRoute } from "@shared/appRoutes";
import { firstPictureTag } from "@shared/firstPictures";
import { ACTIVE_SEASON, SEASON_SCHEDULES } from "@shared/seasonSchedule";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Rewrites the shell's head tags for one request.
 *
 * `title` and `description` are NOT always ours. For /community/post/:id and
 * /project/:key they come from crawler-content.ts, which builds them from the
 * forum post title and the project and campaign text, all of which are text a
 * signed-in member can write. Until 2026-08-03 the title went into the <title> element
 * with no escaping at all (the attributes got quote-escaping only), so a post
 * titled
 *
 *     </title><link rel="canonical" href="https://spam.example/"><title>x
 *
 * closed the element early and injected an attacker-controlled canonical AHEAD
 * of the real one. That is the exact shape of the blog bug fixed the same day:
 * the first canonical is the one a crawler acts on, and conflicting canonicals
 * get ignored entirely. A single forum post could have pointed a crawlable
 * ReGen Civics URL at someone else's domain. The same hole took arbitrary
 * <meta http-equiv="refresh"> and any other head markup.
 *
 * Everything interpolated here is escaped now, element text and attribute
 * values alike. `canonical` and `ogImage` are server-built from BASE_URL and a
 * matched numeric id, never from user text, but they get the same treatment so
 * there is no "which of these is safe" question to get wrong later. A
 * "{{" in a value stays text too (page-words.ts).
 *
 * `robots` is given only for a page the app itself keeps out of search (its
 * SEO component writes "noindex, nofollow" once the page loads). The shell
 * says "index, follow" three times: once for every crawler and once each for
 * two named ones. All three get the page's value, so the head a crawler is
 * served says what the head a browser ends on says, and no tag in it says
 * the opposite. Without `robots` the shell's tags stand.
 */
export function injectMetaTags(
  shell: string,
  meta: { title: string; description: string; canonical: string; ogImage: string; robots?: string },
): string {
  const asText = (value: string) => keepBraces(escapeHtml(value));
  const title = asText(meta.title);
  const desc = asText(meta.description);
  const canonical = asText(meta.canonical);
  const ogImage = asText(meta.ogImage);
  const robots = meta.robots ? escapeHtml(meta.robots) : null;

  // Non-global replaces on purpose: the shell carries exactly one of each tag
  // and a second one would be a shell bug, not something to paper over here.
  // server/vite-meta.test.ts asserts the counts stay at one.
  //
  // Function replacements, never a replacement string: in a string, "$2" or
  // "$&" inside the value is read as a back-reference. A project description
  // saying "we need $20,000" put the attribute's closing quote in the middle
  // of og:description and cut it off (escaping does not touch "$").
  const attr = (value: string) => (_m: string, open: string, close: string) => `${open}${value}${close}`;
  // The one global replace: the three robots tags, each of which the shell
  // carries once.
  const head = robots === null
    ? shell
    : shell.replace(/(<meta name="(?:robots|googlebot|bingbot)" content=")[^"]*(")/g, attr(robots));
  return head
    .replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, attr(desc))
    // Open Graph
    .replace(/(<meta property="og:title" content=")[^"]*(")/, attr(title))
    .replace(/(<meta property="og:description" content=")[^"]*(")/, attr(desc))
    .replace(/(<meta property="og:url" content=")[^"]*(")/, attr(canonical))
    .replace(/(<meta property="og:image" content=")[^"]*(")/, attr(ogImage))
    // Twitter Card
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, attr(title))
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, attr(desc))
    .replace(/(<meta name="twitter:url" content=")[^"]*(")/, attr(canonical))
    .replace(/(<meta name="twitter:image" content=")[^"]*(")/, attr(ogImage))
    .replace(/(<link rel="canonical" href=")[^"]*(")/, attr(canonical));
}

/**
 * Put crawler content into the served shell: JSON-LD before </head>, the
 * prose block in front of <div id="root">.
 *
 * Both are function replacements, never replacement strings. The prose carries
 * text people wrote (a campaign description, a need title, a forum post), and
 * escapeHtml leaves "$" alone, so in a replacement string "$'" pasted the rest
 * of the shell inside the off-screen crawler div. That closed the div early and
 * left the steward's text sitting visibly in <body>, outside the app, on every
 * visit. "$`" copied the whole <head> into the body and "$&" added a second
 * #root. Pinned by server/vite-meta.test.ts.
 *
 * JSON-LD carries the same kind of text. JSON.stringify leaves "<" alone, so a
 * "</script>" in it would close the element early; "<" becomes its JSON escape,
 * which parses to the same string, and so does a "{{" (page-words.ts).
 */
export function injectCrawlerContent(
  html: string,
  content: { bodyHtml: string; jsonld?: object | null },
): string {
  let out = html;
  if (content.jsonld) {
    const ld = keepJsonBraces(JSON.stringify(content.jsonld).replace(/</g, "\\u003c"));
    out = out.replace(
      /<\/head>/i,
      () => `<script type="application/ld+json">${ld}</script></head>`,
    );
  }
  return out.replace(/<div id="root">/i, () => `${content.bodyHtml}<div id="root">`);
}

export async function setupVite(app: Express, server: Server) {
  const serverOptions = {
    middlewareMode: true,
    hmr: { server },
    allowedHosts: true as const,
  };

  const projectRoot = path.resolve(__dirname, "../..");
  const clientRoot = path.join(projectRoot, "client");
  const configPath = path.join(projectRoot, "vite.config.ts");

  const vite = await createViteServer({
    ...viteConfig,
    configFile: configPath,
    root: clientRoot,
    server: serverOptions,
    appType: "custom",
  });

  app.use(vite.middlewares);
  app.use("*", async (req, res, next) => {
    const url = req.originalUrl;

    // Skip API routes - they should never get the SPA HTML fallback
    if (url.startsWith("/api/")) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    try {
      const clientTemplate = path.resolve(
        __dirname,
        "../..",
        "client",
        "index.html"
      );

      // always reload the index.html file from disk incase it changes
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid()}"`
      );
      const page = await vite.transformIndexHtml(url, template);
      res.status(200).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
}

/** The hub page with its first paint (ADR-89): head script, block, deferred app. */
function withHubFirstPaint(html: string, block: string): string {
  const { html: deferred, entry } = startAppAfterFirstPaint(lowPriorityScripts(html));
  return deferred
    .replace(/<head>/i, (h) => `${h}${hubFirstPaintHeadScript(entry)}`)
    .replace('<div id="root">', () => `${block}<div id="root">`);
}

/**
 * A page the server draws (ADR-89) needs no JavaScript to paint, only its
 * HTML, stylesheet and fonts; the app's scripts asked for at high priority
 * shared a slow phone's link with those and held the first paint back. They
 * follow at low priority.
 */
function lowPriorityScripts(html: string): string {
  return html
    .replace(/<script type="module"(?![^>]*fetchpriority)/g, '<script type="module" fetchpriority="low"')
    .replace(/<link rel="modulepreload"(?![^>]*fetchpriority)/g, '<link rel="modulepreload" fetchpriority="low"');
}

/**
 * How long a page may wait for its words (crawler-content.ts), in milliseconds.
 *
 * They are for programs that read a page without running it. Somebody's browser
 * draws the page itself and shows nothing at all until this answer has begun,
 * so it takes the words only when they are at hand: opened from California, a
 * project's page stood white for a second and a half while they were put
 * together (2026-12-25). They are finished all the same and kept for the next
 * one who asks. A program waits, but not for a database that has gone, and so
 * does whatever doesn't say that it is a browser opening a page: a link
 * preview without a name would lose the page's title.
 *
 * A browser that runs no scripts has nothing to draw the page with. The page it
 * is given without words sends it on to the one that waits (wordsNotHere in
 * page-words.ts), so nobody else waits for it.
 */
const isBrowser = (req: { headers: Request["headers"] }): boolean =>
  req.headers["sec-fetch-mode"] === "navigate" && !isReader(String(req.headers["user-agent"] ?? ""));
const asksToWait = (req: { originalUrl: string }): boolean => req.originalUrl.split("?")[1] === WAIT_FOR_WORDS;
const waitsForWords = (req: { headers: Request["headers"]; originalUrl: string }): number =>
  isBrowser(req) && !asksToWait(req) ? 100 : 4_000;

/** Somebody signed in, as far as a page can tell before anybody is asked. */
const hasSessionCookie = (req: { headers: Request["headers"] }): boolean =>
  new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=`).test(String(req.headers.cookie ?? ""));

/**
 * `buildDir` is for tests. server/not-found-serving.test.ts points it at a
 * folder holding a small index.html, so the routing below can be checked over
 * HTTP on a machine that has no build. The running server passes nothing and
 * reads the real build.
 */
export function serveStatic(app: Express, buildDir?: string) {
  const distPath =
    buildDir ??
    (process.env.NODE_ENV === "development"
      ? path.resolve(__dirname, "../..", "dist", "public")
      : path.resolve(__dirname, "public"));
  if (!fs.existsSync(distPath)) {
    console.error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`
    );
  }

  startUpWords();

  // Per-request nonce substitution helper. Replaces every `{{NONCE}}`
  // placeholder AND adds `nonce="..."` to every external <script src>
  // tag and every <link rel="modulepreload"> tag that does not already
  // have one. CSP `'strict-dynamic'` requires a nonce on every script
  // load (including modulepreload, which is governed by script-src-elem).
  // Without this, the main bundle and its preloaded chunks are blocked.
  const applyNonce = (html: string, nonce: string): string => {
    return html
      .replaceAll("{{NONCE}}", nonce)
      .replace(
        /<script(?![^>]*\bnonce=)([^>]*\bsrc=)/g,
        `<script nonce="${nonce}"$1`
      )
      .replace(
        /<link(?![^>]*\bnonce=)([^>]*\brel="modulepreload")/g,
        `<link nonce="${nonce}"$1`
      );
  };

  // Dedicated HTML handlers MUST run BEFORE express.static so we can
  // substitute the per-request CSP nonce into the inline <style> and
  // <script> blocks. Without this, the static middleware would serve the
  // raw template with `{{NONCE}}` placeholders intact and the page would
  // be blocked by strict CSP.
  let offlineHtmlCache: string | null = null;
  app.get("/offline.html", (_req, res) => {
    const offlinePath = path.resolve(distPath, "offline.html");
    if (!offlineHtmlCache || process.env.NODE_ENV === "development") {
      try { offlineHtmlCache = fs.readFileSync(offlinePath, "utf-8"); } catch { /* fall through */ }
    }
    if (!offlineHtmlCache) {
      res.sendFile(offlinePath);
      return;
    }
    const nonce = (res.locals.nonce as string) || "";
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    // no-store (not no-cache): prevents browsers from revalidating via
    // 304 with a stale body. With nonce-based CSP, a 304 response would
    // serve cached HTML carrying an old nonce alongside a fresh CSP
    // header carrying a new nonce, and the browser would block every
    // inline script and style as a nonce mismatch.
    res.setHeader("Cache-Control", "no-store, must-revalidate");
    res.send(applyNonce(offlineHtmlCache, nonce));
  });

  // Same treatment for the root index.html: serve the substituted template
  // for `/` directly so the static middleware does not return the raw file
  // with placeholders. The catch-all below handles every other SPA route.
  // There is deliberately NO dedicated `/` handler here any more.
  //
  // There used to be one, and it substituted a nonce and nothing else: no
  // meta, no JSON-LD, no crawler body. The church host was routed past it to
  // the catch-all when core-crawler landed, for exactly that reason, and the
  // note left behind said so. The hub host was not, so the homepage kept
  // answering with an empty shell while `PAGE_CONTENT["/"]` sat in
  // crawler-content.ts fully written and never served.
  //
  // Measured on production 2026-09-23 by the phase -2 baseline: `/` returned
  // 16.6 KB of HTML, a correct <title>, and zero characters of body text. The
  // most linked page on the site was the one page an agent could not read, and
  // the content for it had already been written.
  //
  // The handler existed to beat express.static to `/`. That reason is gone:
  // the static middleware below is mounted with `index: false`, so it does not
  // answer a directory request at all, and `/` falls through to the catch-all.
  // The catch-all applies the same nonce, sets the same no-store header, and
  // additionally injects meta, JSON-LD and the crawler body. It is strictly
  // the better handler for this route.
  //
  // If a fast path for `/` is ever wanted again, it has to call
  // resolveCrawlerContent, or this regression comes straight back.

  // Vite hashes all asset filenames (e.g. index-abc123.js), so it's safe to
  // cache them for 1 year. HTML is explicitly excluded so every .html
  // request flows through the nonce-substituting handlers above and the
  // catch-all below. Without this skip, express.static would serve the
  // raw template files with `{{NONCE}}` placeholders intact and strict
  // CSP would block every inline script and style.
  app.use(express.static(distPath, {
    maxAge: "1y",
    immutable: true,
    etag: true,
    extensions: false,
    index: false,
    // `redirect: false` because the blog prerender writes real directories
    // (dist/public/blog/<slug>/index.html). With the default `redirect: true`,
    // express.static answers a request for a directory path with a 301 to the
    // trailing-slash form, so every URL we publish for a blog post cost a
    // crawler an extra hop: sitemap and llms.txt advertise /blog/<slug>, that
    // 301'd to /blog/<slug>/, and the page served there declared its canonical
    // as /blog/<slug> again. Measured on 2026-08-03 across 10 published URLs
    // (/community, /blog, /map, /ship and 6 posts). With redirect off, the
    // request falls through to the blog handler below, which matches both
    // forms and serves 200 at the URL we actually advertise.
    redirect: false,
    setHeaders(res, filePath) {
      // Don't cache HTML or service worker files, they must always reflect the latest deploy
      if (filePath.endsWith(".html") || filePath.endsWith("sw.js") || filePath.endsWith("registerSW.js")) {
        res.setHeader("Cache-Control", "no-cache");
      }
    },
  }));

  // (injectMetaTags lives at module scope, below, so it can be tested.)

  // ── Server-side meta tag injection ──────────────────────────────────────────
  // Google's crawler often sees the empty <div id="root"></div> SPA shell before
  // React hydrates. This catch-all handler injects per-route meta tags directly
  // into the served HTML so crawlers see real titles/descriptions immediately.
  // This is NOT full SSR, it's lightweight meta tag pre-population.
  //
  // The meta tag map mirrors client/src/components/SEO.tsx `pageSEO`. Keep them in sync.
  const BASE_URL = "https://regencivics.earth";
  const DEFAULT_META = {
    title: "ReGen Civics: Infinite Game for the ReGenerative Renaissance",
    description: SITE_DESCRIPTION,
    image: `${BASE_URL}/og-default.jpg`,
  };
  // The crowdpool lane's binding wording (Phase 0 spec), verbatim wherever a
  // surface describes crowdpooling.
  const CROWDPOOLING =
    "Crowdpooling coordinates and accounts for what people bring to land projects: " +
    "time, things, skills, land and money. Money goes through outside partners each " +
    "project holds, never through ReGen Civics. The campaigns shown today are " +
    "examples; real campaigns open when Season 2 starts crowdpooling.";
  const INTEREST_META = { title: "Sign a Letter of Intent: ReGen Civics", description: COOP.loiPromise };
  const DISCLAIMERS_META = { title: "Disclaimers: ReGen Civics", description: "Legal disclaimers for the ReGen Civics website and platform." };
  const ROUTE_META: Record<string, { title: string; description: string; image?: string }> = {
    "/fund":        { title: `${COOP.name}: ${COOP.statusLabel}`, description: COOP.statementShort, image: `${BASE_URL}/og/fund.jpg` },
    "/game":        { title: "The Infinite Game: ReGen Civics", description: "A real-world game for the ReGenerative Renaissance. Complete quests, earn $ReGen tokens, and help build the world we all want to live in.", image: `${BASE_URL}/og/game.jpg` },
    "/quest":       { title: "Quests: ReGen Civics", description: "Rites of passage, seasonal practices, and community challenges. Complete quests, earn tokens, and deepen your regenerative path.", image: `${BASE_URL}/og/quest.jpg` },
    "/bounties":    BOUNTIES_META,
    "/schedule":    { title: "Events & Sessions: ReGen Civics", description: "ReGen Civics community sessions: the dates of any ahead, and recordings of past ones, free to watch.", image: `${BASE_URL}/og/schedule.jpg` },
    "/community":   { title: "Community: ReGen Civics", description: "A growing network of regenerators, land projects, and organizations building the ReGenerative Renaissance together.", image: `${BASE_URL}/og/community.jpg` },
    "/governance":  { title: "Governance: ReGen Civics", description: "Voice-based governance rooted in land and contribution. How ReGen Civics makes decisions, and who has a say.", image: `${BASE_URL}/og/governance.jpg` },
    "/map":         { title: "Regenerative Land Map: ReGen Civics", description: "Explore a living map of regenerative land projects and organizations across the globe.", image: `${BASE_URL}/og/map.jpg` },
    "/opportunity": { title: `The ${COOP.treasuryLabel}: ${COOP.name} | ReGen Civics`, description: COOP.statementShort, image: `${BASE_URL}/og/opportunity.jpg` },
    "/blog":        { title: "Blog: ReGen Civics", description: "Insights, stories, and updates from the ReGenerative Renaissance." },
    "/connect":     { title: "Connect: ReGen Civics", description: "This short form helps us know what types of opportunities to connect with you about, so all our communications are relevant to you.", image: `${BASE_URL}/og/connect.jpg` },
    "/apply":       { title: "Apply: ReGen Civics Incubator", description: "Apply to have your land project supported through the ReGen Civics incubator.", image: `${BASE_URL}/og/apply.jpg` },
    // Alliance Partners, not land projects: its own preview (ADR-73). Longest prefix wins.
    "/apply/alliance": { title: ALLIANCE_SHARE.title, description: ALLIANCE_SHARE.description, image: `${BASE_URL}${ALLIANCE_SHARE.image}` },
    "/tokenomics":  { title: "Tokenomics: ReGen Civics", description: COOP.tokensNote, image: `${BASE_URL}/og/tokenomics.jpg` },
    "/land":        { title: "Land Projects: ReGen Civics", description: "Regenerative land projects healing soils, communities, and bioregions.", image: `${BASE_URL}/og/land.jpg` },
    "/ally":        { title: "Allies & Partners: ReGen Civics", description: "Organizations and individuals working alongside ReGen Civics to build the ReGenerative Renaissance.", image: `${BASE_URL}${ALLIANCE_SHARE.image}` },
    "/seasons":     { title: "Seasons: The ReGen Civics Year", description: "The ReGen Civics year turns through four seasons: land projects design their games in winter, crowdpool in spring, build on the land in summer, and rest in fall.", image: `${BASE_URL}/og/seasons.jpg` },
    "/team":        { title: "Team: ReGen Civics", description: "The people behind ReGen Civics. Community builders, developers, land stewards, and movement catalysts.", image: `${BASE_URL}/og/team.jpg` },
    "/crowd-pooling": { title: "Map your Character Gifts: ReGen Civics", description: CROWDPOOLING, image: `${BASE_URL}/og/crowd-pooling.jpg` },
    "/create-campaign": { title: "Bring your land project to crowdpooling: ReGen Civics", description: "What a land project shows before its crowdpooling campaign opens, and how to start one." },
    "/economy":     { title: "The Regenerative Economy: ReGen Civics", description: "A real economic system built through gameplay. Contribution scores, gratitude tokens, seasonal harvests.", image: `${BASE_URL}/og/economy.jpg` },
    "/proposals":   { title: "Community Proposals: ReGen Civics", description: "Shape the direction of ReGen Civics. Submit proposals, signal your support, help the community decide.", image: `${BASE_URL}/og/proposals.jpg` },
    "/game-mechanics": { title: "Game Mechanics: ReGen Civics", description: "See every variable that powers the game. Simulate changes. Export proposals.", image: `${BASE_URL}/og/game-mechanics.jpg` },
    "/local-food-economy": { title: "Local Food Economy: ReGen Civics", description: "Build regenerative food systems in your bioregion. Rate producers, support local farms.", image: `${BASE_URL}/og/local-food-economy.jpg` },
    "/play":        { title: "Play the Game: ReGen Civics", description: "Complete quests, earn $ReGen tokens, and contribute to regenerative projects. The Infinite Game is open to everyone." },
    "/socials":     { title: "Socials: ReGen Civics", description: "Find us on WhatsApp, Discord, YouTube, and beyond. Connect with the regenerative community." },
    "/marketplace": { title: "Connection Hub: ReGen Civics", description: "Share what you can offer and find help with what you need. A space for regenerators to connect." },
    "/calculator":  { title: "Contribution Calculator: ReGen Civics", description: "Claim your regenerative work in the ReGen Game across the nine forms of capital." },
    "/newsletter":  { title: "Newsletter: ReGen Civics", description: "Stay updated on the ReGenerative Renaissance. Community news, season updates, and quest announcements." },
    // /crowd-pooling-projects answers a 301 to /campaigns before this handler
    // runs (shared/redirects.ts), so the meta lives on the real route. The
    // title is the one the page sets once it has loaded
    // (pageSEO.crowdPoolingProjects in client/src/components/SEO.tsx). The
    // page's words describe themselves by the list (crawler-content.ts), so
    // this description is served only when the list cannot be read.
    "/campaigns":   { title: "Land Project Campaigns | ReGen Civics Crowd Pooling", description: CROWDPOOLING, image: `${BASE_URL}/og/crowd-pooling.jpg` },
    "/co-creators-guide": { title: "Co-Creators Guide: ReGen Civics", description: "A guide for co-creators building the ReGenerative Renaissance together." },
    "/claim-seeds": { title: "Claim SEEDS: ReGen Civics", description: "Former SEEDS token holders can claim their $ReGen allocation here." },
    // /risk-disclosure redirects to /disclaimers (Phase 0); mirror it meanwhile.
    "/risk-disclosure": DISCLAIMERS_META,
    "/terms-of-use": { title: "Terms of Use: ReGen Civics", description: "Terms governing use of the ReGen Civics platform." },
    "/privacy-policy": { title: "Privacy Policy: ReGen Civics", description: "How ReGen Civics handles your data." },
    "/disclaimers": DISCLAIMERS_META,
    "/glossary":    { title: "Glossary: ReGen Civics", description: "Key terms and concepts in the ReGen Civics ecosystem." },
    // Prefix match, so /learn/:slug inherits this when the crawler-content
    // lookup fails. Normally crawler-content.ts overrides title + description
    // per article from shared/learnContent.
    "/learn":       { title: "Learn: Land, Community, Funding, Governance | ReGen Civics", description: "Practical answers on starting a community on your land, intentional community structures and funding, ecovillages, governance models, crowd pooling, and the nine forms of capital." },
    "/features":    { title: "Feature Suggestions: ReGen Civics", description: "Suggest and vote on new features for the ReGen Civics platform.", image: `${BASE_URL}/og/features.jpg` },
    "/bionomics":   { title: "Bionomics: ReGen Civics", description: "A living economy modelled on ecosystems. How ReGen Civics builds bioregional value flows.", image: `${BASE_URL}/og/bionomics.jpg` },
    "/hymn-book":   { title: "Hymn Book: ReGen Civics", description: "Songs of the ReGenerative Renaissance. A growing collection of hymns from the movement.", image: `${BASE_URL}/og/hymn-book.jpg` },
    // /investor redirects to /loi, the cooperative interest form (Phase 0).
    // /investor/contact stays as a general partner contact page, and it would
    // otherwise inherit the /investor entry by prefix, so it gets its own.
    "/investor":    INTEREST_META,
    "/investor/contact": { title: "Partner Contact: ReGen Civics", description: "Get in touch with the ReGen Civics team about partnerships." },
    "/loi":         INTEREST_META,
    "/tools":       { title: "Regen Civilization Tools Library", description: "A curated collection of tools that regenerative land projects and communities actually use.", image: `${BASE_URL}/og/tools.jpg` },
    "/heal-the-land": { title: "Heal the Land, Heal Ourselves | Church of the Regenerative Earth", description: "By bringing life back to the ecosystems around us, we bring life back into ourselves. Food outreach, gardening days, and land residency through the Church of the Regenerative Earth." },
    "/ship":        { title: "The ReGen Ship: Sail Cascadia, Plant As You Go", description: "Visiting the most beautiful places on earth in reverence and regeneration.", image: `${BASE_URL}/images/ship/ship-zion-redrock-hero.jpg` },
    "/network":     { title: "The Network of Regenerative Games: ReGen Civics", description: "Land projects running their own coordination game, built with ReGen Civics and owned outright by the project." },
    "/custom-games": { title: "Custom Games for Land Projects: ReGen Civics", description: "Your own coordination game: your domain, your brand, your data. Built with ReGen Civics, owned 100% by your project." },
    "/custom-games/apply": { title: "Design Your Game: Custom Games Application | ReGen Civics", description: "Start your project's coordination game: a guided intake that turns your community's vision, people, and economy into a working game design." },
    "/assembly":    { title: "Assembly | ReGen Civics", description: "The Game's community-governed space. Raise proposals, signal where you stand, and help decide what advances to an on-chain vote. Home of the Evolution Engine." },
    // Four pages with a head of their own. Each entry is the title its page
    // sets once it has loaded, and a description in its page's own words that
    // is true in every state of the page (server/page-heads-served.test.ts
    // holds them to the page files). Each is for its own page alone
    // (OWN_PAGE_ONLY, below).
    // /season-schedule's page describes itself by how to sign up while a
    // session is ahead, and its words then carry that description in place of
    // this one (server/_core/crawler-season.ts).
    "/season2":     { title: "Season Two: Show Us Your Play in the Infinite Game | ReGen Civics", description: "Season Two selects thirteen regenerative land projects across every stage, scale, and approach. We build your models together, then launch the whole cohort, with every community project that's ready, into one shared crowdpooling campaign.", image: `${BASE_URL}/og/season2.jpg` },
    "/season-schedule": { title: "Season Schedule | ReGen Civics", description: `The weeks of ${SEASON_SCHEDULES[ACTIVE_SEASON].name} so far, with their recordings, and the projects taking part.` },
    "/showcase":    { title: "Project Showcase | ReGen Civics", description: "Explore the growing network of regenerative land projects and alliance organizations co-creating a sustainable future." },
    "/plays":       { title: "Plays | ReGen Civics", description: "A library of plays: whole visions for how a community meets its needs, and packaged cultures from communities already running their own game." },
  };
  // Entries that describe one page and are not passed down to the pages under
  // it. A week's live board, a play and the form to submit one each set a
  // title and a description of their own once they have loaded, and the
  // parent's words are about the parent. Theirs are in shared/pageHeads.ts
  // with every other page that has no entry above, and the page handler below
  // puts them over whatever the address inherits here.
  const OWN_PAGE_ONLY = new Set(["/season2", "/season-schedule", "/showcase", "/plays"]);

  let indexHtmlCache: string | null = null;
  const blogHtmlCache = new Map<string, string>();

  // Blog prerender handler. The post-build script
  // (scripts/prerender-blog.mjs) emits dist/public/blog/<slug>/index.html
  // for every entry in client/src/data/blogPosts.ts. Serve those files
  // first so crawlers and LLMs see article body, BlogPosting JSON-LD,
  // canonical URL, and OG tags in the initial response. The SPA bundle
  // hydrates on top of the prerendered shell so React routing still works.
  //
  // The blog is the hub's. On United Planet's host a post is no page, and on
  // the church's the handler below leads to its address here.
  app.get(/^\/blog\/([a-z0-9-]+)\/?$/i, async (req, res, next) => {
    if (isUpHostname(req.headers.host) || isCoreHost(req.headers.host)) return next();
    const slug = req.params[0];
    const filePath = path.resolve(distPath, "blog", slug, "index.html");
    if (!fs.existsSync(filePath)) return next();

    let html = blogHtmlCache.get(slug) ?? null;
    if (!html || process.env.NODE_ENV === "development") {
      try {
        html = fs.readFileSync(filePath, "utf-8");
        blogHtmlCache.set(slug, html);
      } catch {
        return next();
      }
    }
    if (!html) return next();

    // The post's own words in the open, for a visitor without a session, as the
    // handler below does it. A post that shows words saved on the page keeps
    // its file as it is, and so does one nobody has an answer about in time.
    if (pageWordsOn() && !hasSessionCookie(req)) {
      try {
        const words = blogPostWords(slug);
        if (words && (await withLimit(waitsForWords(req), () => postIsEdited(slug))) === false) html = withBlogWords(html, words);
      } catch {
        // The file as it is.
      }
    }

    const nonce = (res.locals.nonce as string) || "";
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store, must-revalidate");
    // Most people come to a post from a search or a link, on a phone and for the first time.
    res.send(applyNonce(withFirstSign(html, req), nonce));
  });

  app.use("*", async (_req, res) => {
    if (_req.originalUrl.startsWith("/api/")) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    const indexPath = path.resolve(distPath, "index.html");

    // Read once and cache; bust on NODE_ENV=development
    if (!indexHtmlCache || process.env.NODE_ENV === "development") {
      try { indexHtmlCache = fs.readFileSync(indexPath, "utf-8"); } catch { /* fall through */ }
    }

    if (!indexHtmlCache) {
      res.sendFile(indexPath);
      return;
    }

    // Find the best matching route (longest prefix match)
    const reqPath = _req.originalUrl.split("?")[0].replace(/\/$/, "") || "/";
    const onCoreHost = isCoreHost(_req.headers.host);
    let meta = DEFAULT_META;
    let bestLen = 0;
    for (const [route, routeMeta] of Object.entries(ROUTE_META)) {
      if (reqPath === route || (!OWN_PAGE_ONLY.has(route) && reqPath.startsWith(route + "/"))) {
        if (route.length > bestLen) {
          bestLen = route.length;
          meta = { ...DEFAULT_META, ...routeMeta };
        }
      }
    }

    // ── Soft-404 handling, two layers ──────────────────────────────────────
    //
    // An SPA catch-all answers 200 for everything by default, so until
    // 2026-08-03 every invented URL looked like a real page to a crawler:
    // /totally-made-up-route and /learn/buy-cheap-things both returned 200,
    // each carrying whatever meta the nearest route prefix supplied and a
    // canonical naming itself. Google downranks for that and spends crawl
    // budget on pages that do not exist, on a site whose whole problem is
    // getting crawled properly. Anyone could have linked any path at us and
    // had it served as valid.
    //
    // Layer 1, shape: does the client router declare a route of this form?
    // shared/appRoutes.ts is generated from App.tsx and kept honest by
    // server/app-routes.test.ts, which fails if the two drift.
    //
    // Layer 2, identity: for a route space where we know the complete set of
    // valid values, is this particular one real? /learn is answered here, and
    // every other space by server/lib/recordExists.ts, asked below beside the
    // page's words: some by a list in the code, and the ones only the database
    // knows, such as /community/post/:id, by one question to it. The layers
    // are separate because layer 1 asks nothing of anybody.
    //
    // The reserved-slug redirect in index.ts runs before this and 301s
    // /learn/regenerative-economics, so anything still arriving with a /learn/
    // prefix is genuinely unknown.
    //
    // Humans always get the app in the body, so a mistyped URL still lands
    // somewhere useful. Only the status code and the canonical change.
    const learnSlugMatch = reqPath.match(/^\/learn\/(.+)$/);
    const unknownLearnSlug =
      learnSlugMatch !== null && !LEARN_SLUGS.includes(learnSlugMatch[1]);
    // A church route is a real route, on the church host.
    //
    // matchesAppRoute reads the HUB's route table, and /faith, /elders and the
    // rest are not in it, so six of the seven church pages answered 404 while
    // serving perfectly correct church content. A soft 404 is worse than a
    // wrong page: search engines drop 404s from the index outright, so the
    // whole point of server-rendering the church was defeated by the status
    // line. Measured on production after it shipped, and invisible in the diff
    // because this code was never touched by the change that caused it.
    //
    // And only the church's pages are real there. Until 2026-12-26 every hub
    // address answered 200 on this host with the hub's words, /fund with
    // twelve hundred about the cooperative, while the church's app drew "not
    // found". Such an address now leads to the page it names.
    if (onCoreHost && !isCorePage(reqPath) && reqPath !== "/404" && matchesAppRoute(reqPath)) {
      const query = _req.originalUrl.includes("?") ? _req.originalUrl.slice(_req.originalUrl.indexOf("?")) : "";
      // An hour, so the church can have a page of that name one day.
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.redirect(301, `${BASE_URL}${reqPath}${query}`);
      return;
    }
    // The United Planet app (ADR-81) answers on up.* hosts and under /up, from
    // its own route table, so its pages are real routes too. There, only those
    // are: until 2026-12-23 up.regencivics.earth/fund, or a Quest nobody has,
    // answered 200 and asked to be indexed as a page of United Planet's.
    const upPath = onCoreHost ? null : upAppPath(_req.headers.host, reqPath);
    const upUpgrade = upPath !== null ? await upUpgradeShare(upPath) : null;
    const unknownRoute = upPath !== null
      ? !isUpPage(upPath) || upUpgrade === "missing"
      : onCoreHost ? !isCorePage(reqPath) : !matchesAppRoute(reqPath);
    // The app draws its own "page not found" screen at /404, so the route is
    // in the app's table. As an address it is a page that does not exist, and
    // it says so in its status line like any other.
    const notFoundScreen = upPath === null && reqPath === "/404";
    const hasSession = hasSessionCookie(_req);
    // A record is judged for a visitor without a session: somebody signed in
    // may open what others cannot see. The question is asked below, where the
    // hub's words are, so it is never about a page of United Planet's or the
    // church's.
    // Nor is an article's hidden preview judged: its owner reads it by the
    // token in the address (blog.getPublished).
    const isPreview = reqPath.startsWith("/blog/")
      && new URLSearchParams(_req.originalUrl.split("?").slice(1).join("?")).has("preview");
    const judged = !hasSession && !unknownRoute && !unknownLearnSlug && !notFoundScreen && !isPreview;

    // Dynamic OG images for content pages
    let ogImage = meta.image ?? DEFAULT_META.image;
    // United Planet's pages share United Planet's card (ADR-81).
    if (upPath !== null) ogImage = UP_OG_IMAGE;
    const forumMatch = reqPath.match(/^\/community\/post\/(\d+)$/);
    if (forumMatch) {
      ogImage = `${BASE_URL}/api/og?type=forum&id=${forumMatch[1]}`;
    }
    // /project/:key is the campaign page. /campaign/:id answers a 301 there
    // when public (server/lib/campaign-redirect.ts), so it has no card here.
    const projectMatch = reqPath.match(/^\/project\/([a-z0-9-]+)$/);
    if (projectMatch) {
      ogImage = `${BASE_URL}/api/og?type=project&key=${encodeURIComponent(projectMatch[1])}`;
    }

    // Crawler-visible content: real HTML body + JSON-LD for key routes and
    // community posts. AI crawlers (GPTBot, ClaudeBot, PerplexityBot) fetch
    // HTML without executing JS, so without this they see an empty shell.
    // Never block page serving on it.
    let crawlerContent: CrawlerContent | null = null;
    let record: RecordAnswer = { standing: "unknown" };

    // HOST FIRST, then path. core.regencivics.earth is a different institution
    // from regencivics.earth, and until 2026-08-30 nothing on the server knew
    // that: `isCoreHost()` lives in App.tsx and reads window.location, so the
    // church branch was chosen in the BROWSER and a reader without JS got the
    // platform's title, the platform's description and Organization schema on
    // a church. Measured on production that day: zero occurrences of "Church
    // of the Regenerative Earth" in the served HTML.
    //
    // resolveCrawlerContent keys on path alone, so `core.…/` and `regencivics
    // .earth/` resolved to the same entry by construction. Host is part of the
    // key now, and it has to be checked first or `/` collides immediately.
    const corePage = onCoreHost ? getCorePageContent(reqPath) : null;
    // A church page with no words here, or an address the church doesn't have,
    // goes by the church's own name.
    const church = onCoreHost && !corePage ? getCorePageContent("/") : null;
    if (church) meta = { ...meta, title: church.title, description: church.description };
    // One read, so the prose, the first paint and the app all show the same words.
    const upWords = upPath !== null ? await upWordsForPage() : null;
    const upPage = upPath !== null ? getUpPageContent(upPath, upUpgrade === "missing" ? null : upUpgrade, upWords ?? undefined) : null;
    if (upPage) {
      crawlerContent = {
        title: upPage.title,
        description: upPage.description,
        bodyHtml: wrapForInjection(upPage.bodyHtml),
        jsonld: upPage.jsonld,
      };
    } else if (corePage) {
      crawlerContent = {
        title: corePage.title,
        description: corePage.description,
        bodyHtml: wrapForInjection(corePage.bodyHtml),
        jsonld: corePage.jsonld,
      };
    } else if (!onCoreHost) {
      // Two questions side by side, each within the same limit, so the page
      // waits no longer for two than for one. Words that fail leave the plain
      // shell, and a standing that fails is unknown.
      const limit = waitsForWords(_req);
      [crawlerContent, record] = await Promise.all([
        withLimit(limit, () => resolveCrawlerContent(reqPath)).catch(() => null),
        judged ? withLimit(limit, () => recordAnswer(reqPath)).catch(() => record) : record,
      ]);
    }
    const missingRecord = record.standing === "missing";
    // A missing record gets the answer an unknown route gets, with no words of
    // a record, and no card that carries its number or key.
    if (missingRecord) {
      crawlerContent = null;
      ogImage = meta.image ?? DEFAULT_META.image;
    }
    const isNotFound = unknownRoute || unknownLearnSlug || notFoundScreen || missingRecord;

    // A page with a head of its own (shared/pageHeads.ts) answers with that in
    // place of the one its address inherited above. An address with no page
    // behind it keeps the inherited one. The name of a public event, tool, play
    // or topic came with the answer above, and is escaped with the rest of the
    // head (injectMetaTags).
    const ownHead = upPath === null && !onCoreHost && !isNotFound ? pageHead(reqPath, record.name) : null;
    if (ownHead) {
      meta = { ...meta, title: ownHead.title, description: ownHead.description };
      if (ownHead.image) ogImage = `${BASE_URL}${ownHead.image}`;
    }

    // A page that does not exist must not nominate itself as canonical.
    // Unknown Learn slugs point at the hub, which is the real page for that
    // space; anything else points at the site root.
    // A UP page is the same page on both its addresses, and names the up. one.
    // A church page names the church's. Until 2026-12-26 each named an address
    // on the hub, where all but the home page are 404s.
    const siteOrigin = upPath !== null ? UP_ORIGIN : onCoreHost ? CORE_SITE_URL : BASE_URL;
    const sitePath = upPath ?? reqPath;
    const canonical = unknownLearnSlug
      ? `${BASE_URL}/learn`
      : unknownRoute || notFoundScreen || missingRecord || sitePath === "/"
        ? siteOrigin
        : `${siteOrigin}${sitePath}`;

    if (crawlerContent?.title) meta = { ...meta, title: crawlerContent.title };
    if (crawlerContent?.description) meta = { ...meta, description: crawlerContent.description };

    // A project page answers any slug for its id; the crawler content names
    // the real path, so an old slug never nominates itself as canonical.
    const pageCanonical = projectMatch && !isNotFound && crawlerContent?.canonicalPath
      ? `${BASE_URL}${crawlerContent.canonicalPath}`
      : canonical;

    // The church is described by its own entry alone, on every address of its host.
    const injected = injectMetaTags(onCoreHost ? withoutShellJsonLd(indexHtmlCache) : indexHtmlCache, {
      title: meta.title,
      description: meta.description,
      canonical: pageCanonical,
      ogImage,
      // Only a page the app itself keeps out of search sets this, and the
      // church's two pages that are nobody's to find.
      robots: onCoreHost && isCoreErrand(reqPath) ? "noindex, follow" : crawlerContent?.robots,
    });

    // Inject crawler content: JSON-LD into <head>, prose before <div id="root">
    // (same placement as the blog prerender output).
    // United Planet's home and Quest pages are drawn as HTML before the app
    // loads (server/_core/up-first-paint.tsx). A signed-in visitor's home
    // differs, and a swap would jump, so theirs is not drawn.
    const upFirstPaint = upPath !== null
      ? upFirstPaintHtml(isUpHostname(_req.headers.host) ? "" : UP_PATH_BASE, upPath, { signedIn: hasSession, words: upWords ?? undefined })
      : undefined;
    // The hub's home and cooperative pages get the same, for visitors without
    // a session (ADR-89, server/_core/hub-first-paint.tsx). Not on CORE's
    // host, whose "/" is the church, nor on a 404.
    const hubFirstPaint = upPath === null && !onCoreHost && !isNotFound
      ? hubFirstPaintHtml(reqPath, { signedIn: hasSession })
      : undefined;
    const shaped = upPath !== null
      ? applyUpShell(injected, path.resolve(distPath, "assets"), {
          firstPaint: upFirstPaint,
          words: upWords,
          listed: !isNotFound && !upPageIsPersonal(upPath),
        })
      : hubFirstPaint
        ? withHubFirstPaint(injected, hubFirstPaint)
        : injected;
    // The picture behind the page's first words, asked for along with the page.
    const hub = upPath === null && !onCoreHost;
    const first = hub && !isNotFound ? firstPictureTag(reqPath, { signedIn: hasSession }) : "";
    const withPicture = first ? shaped.replace("</title>", () => `</title>\n    ${first}`) : shaped;
    // Something to see within a second, where the page itself isn't drawn here.
    const withSign = hub && !hubFirstPaint ? withFirstSign(withPicture, _req, { bare: isBareRoute(reqPath) }) : withPicture;
    // Words that are the page's own go in the open, for a visitor without a
    // session (ADR-106, page-words.ts). A browser that runs scripts folds them
    // until the app takes them away. PAGE_WORDS=off brings the wrapping back.
    const inTheOpen = hub && !isNotFound && !hasSession && !isBareRoute(reqPath) && pageWordsOn();
    const open = crawlerContent?.words && inTheOpen
      ? { ...crawlerContent, bodyHtml: pageWords(crawlerContent.words) }
      // A thread's words that were not there in time, for a browser that runs no scripts.
      : !crawlerContent && forumMatch && inTheOpen && isBrowser(_req)
        ? { bodyHtml: wordsNotHere(reqPath, { waited: asksToWait(_req) }) }
        : crawlerContent;
    const withContent = open ? injectCrawlerContent(withSign, open) : withSign;

    // Per-request CSP nonce substitution. Same applyNonce helper used
    // by the dedicated /offline.html and / handlers above.
    const nonce = (res.locals.nonce as string) || "";
    const withNonce = applyNonce(withContent, nonce);

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    // See note above about no-store: prevents 304 revalidation from
    // serving cached HTML with stale nonces alongside fresh CSP headers.
    res.setHeader("Cache-Control", "no-store, must-revalidate");
    // Real status for a page that does not exist, with the app still in the
    // body so a human who mistyped a Learn URL lands somewhere useful.
    if (isNotFound) res.status(404);
    res.send(withNonce);
  });
}
