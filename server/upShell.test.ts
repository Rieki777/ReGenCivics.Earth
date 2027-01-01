import { describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { escapeHtml } from "./_core/crawler-content";
import { upFirstPaintHtml } from "./_core/up-first-paint";
import { isUpPage, upPageIsPersonal } from "@shared/upMeta";
import { pageWord, UP_COUNCIL_WAYS } from "@shared/upPageWords";
import { UP_ORIGIN, UP_ROUTE_PATTERNS, upBrandImg } from "@shared/upRoutes";
import { applyUpShell, findUpAssets, getUpPageContent, UP_FONTS, UP_OG_IMAGE } from "./_core/up-crawler";
import { UP_FONT_FILES } from "./routes/upFonts";

const HUB_CSS = '<link rel="stylesheet" crossorigin href="/assets/index-BX27tYoJ.css">';
const SHELL = `<html><head>
    ${HUB_CSS}
    <link rel="preload" as="font" type="font/woff2" crossorigin href="/fonts/quicksand-latin.woff2" />
    <meta property="og:image:alt" content="ReGen Civics - A thriving regenerative village community" />
    <meta property="og:site_name" content="ReGen Civics Alliance" />
    <meta property="og:locale" content="en_US" />
    <meta name="twitter:image:alt" content="ReGen Civics - A thriving regenerative village community" />
    <meta name="theme-color" content="#1a472a" />
  </head><body>
    <div id="root">
      <!-- Loading placeholder for better perceived performance -->
      <div class="loading-placeholder" aria-label="Loading ReGen Civics..."></div>
    </div>
  </body></html>`;

function assetsDir(files: string[], contents: Record<string, string> = {}): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "up-assets-"));
  for (const f of files) fs.writeFileSync(path.join(dir, f), contents[f] ?? "");
  return dir;
}

describe("applyUpShell (ADR-81)", () => {
  it("preloads the UP chunk, its stylesheet and Averta, and drops the hub font", () => {
    const dir = assetsDir(["index-abc.js", "UpApp-X1y2.js", "UpApp-Z9.css", "UpCurate-old.js"]);
    const out = applyUpShell(SHELL, dir);
    expect(out).toContain('<link rel="modulepreload" crossorigin href="/assets/UpApp-X1y2.js" />');
    expect(out).toContain('<link rel="stylesheet" href="/assets/UpApp-Z9.css" />');
    // The hub's stylesheet downloads without holding the paint (ADR-84).
    expect(out).toContain('<link rel="stylesheet" crossorigin href="/assets/index-BX27tYoJ.css" media="print" data-up-hub-css>');
    expect(out).not.toContain("data-up-css");
    expect(out).toContain("<style>html,body{background-color:#0b0420}</style>");
    expect(out).toContain('<meta name="theme-color" content="#0b0420" />');
    // The hub's green placeholder gives way to United Planet's night.
    expect(out).not.toContain("loading-placeholder");
    expect(out).toContain('<div id="root"><div style="min-height:100vh;background:#0b0420" aria-hidden="true"></div></div>');
    for (const f of ["averta-light-latin", "averta-regular-latin", "averta-bold-latin"]) {
      expect(out).toContain(`href="/api/up/fonts/${f}.woff2"`);
    }
    expect(out).not.toContain("quicksand-latin.woff2");
    expect(out).toContain('<meta property="og:site_name" content="United Planet · UP.Game" />');
    expect(out).toContain('<meta property="og:locale" content="en_GB" />');
    expect(out).not.toContain("ReGen Civics - A thriving");
    expect(out.match(/<\/head>/g)).toHaveLength(1);
  });

  it("preloads only the fonts when there is no build", () => {
    const out = applyUpShell(SHELL, path.join(os.tmpdir(), "no-such-dir-up"));
    expect(out).not.toContain("modulepreload");
    expect(out).toContain("averta-bold-latin.woff2");
    // Without UP's stylesheet the hub's stays in charge of the page.
    expect(out).toContain(HUB_CSS);
  });

  it("inlines the UP stylesheet with the first paint, after the hub's, and keeps a print link", () => {
    const css = ".up-root{color:#fff}";
    const dir = assetsDir(["UpApp-A1.js", "UpApp-C3.css"], { "UpApp-C3.css": css });
    const out = applyUpShell(SHELL, dir, { firstPaint: '<div id="up-first-paint" class="up-root"></div>' });
    expect(out).toContain(`<style data-up-css>${css}</style>`);
    // Vite's chunk loader skips a stylesheet already linked, so the app mounts
    // without fetching it again; print keeps the link from holding the paint.
    expect(out).toContain('<link rel="stylesheet" href="/assets/UpApp-C3.css" media="print" />');
    expect(out).not.toContain('<link rel="stylesheet" href="/assets/UpApp-C3.css" />');
    // UP's rules come after the hub's in the cascade, as they did as links.
    expect(out.indexOf("data-up-hub-css")).toBeLessThan(out.indexOf("data-up-css"));
  });

  it("links the stylesheet instead when its text could end the style element", () => {
    const dir = assetsDir(["UpApp-D4.css"], { "UpApp-D4.css": ".a{content:'</style>'}" });
    const out = applyUpShell(SHELL, dir, { firstPaint: '<div id="up-first-paint" class="up-root"></div>' });
    expect(out).not.toContain("data-up-css");
    expect(out).toContain('<link rel="stylesheet" href="/assets/UpApp-D4.css" />');
  });

  it("preloads exactly the font files up.css asks for, and serves each", () => {
    // A preload the stylesheet never uses is a second download of a font.
    const css = fs.readFileSync(path.join(__dirname, "../client/src/pages/up/up.css"), "utf8");
    const asked = [...css.matchAll(/url\("\/api\/up\/fonts\/([^"]+)"\)/g)].map((m) => m[1]);
    expect([...asked].sort()).toEqual([...UP_FONTS].sort());
    for (const f of UP_FONTS) expect(UP_FONT_FILES.has(f)).toBe(true);
  });

  it("puts a Quest page in the response, with nothing a browser is needed for", () => {
    // This file runs in Node: importing the page fails here if it reaches for window.
    expect(typeof window).toBe("undefined");
    const fp = upFirstPaintHtml("", "/quests/nutritious-food");
    const out = applyUpShell(SHELL, assetsDir(["UpApp-E1.js", "UpApp-E2.css"], { "UpApp-E2.css": ".up-root{}" }), { firstPaint: fp });
    expect(out).toContain('<h1 class="up-h1">Nutritious Food</h1>');
    expect(out).toContain("Loading the missions.");
    expect(out).toContain("<style data-up-css>");
    expect(out.indexOf("Nutritious Food</h1>")).toBeLessThan(out.indexOf('<div id="root">'));
  });

  it("draws the first paint only from components that need no browser", () => {
    // The server bundle holds these files. One import of upUi, the tRPC client
    // or the auth hook would pull the browser app into it and could stop the
    // server from starting. Type imports are gone by then, so they are fine.
    const dir = path.join(__dirname, "../client/src/pages/up");
    const seen = new Set<string>();
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const src = fs.readFileSync(path.join(dir, file), "utf8");
      for (const [, clause, from] of src.matchAll(/^(?:import|export)\s+([^;]*?)\s*from\s+"([^"]+)";/gm)) {
        if (clause.startsWith("type ")) continue;
        if (from.startsWith("./")) visit(`${from.slice(2)}.tsx`);
        else expect([file, from]).toEqual([file, expect.stringMatching(/^(react|wouter|@shared\/up[A-Za-z]+)$/)]);
      }
      expect([file, /^import\s+"/m.test(src)]).toEqual([file, false]);
    };
    ["UpCouncilView.tsx", "UpHomeHero.tsx", "UpQuestsView.tsx", "UpQuestView.tsx"].forEach(visit);
    expect([...seen].sort()).toEqual(["UpCouncilArt.tsx", "UpCouncilView.tsx", "UpHomeHero.tsx", "UpJoinQuestView.tsx", "UpQuestView.tsx", "UpQuestsView.tsx", "UpWords.tsx", "upMarks.tsx", "upRing.tsx"]);
  });

  it("carries the edited words as data, and none when the server hasn't read them yet", () => {
    const dir = path.join(os.tmpdir(), "no-such-dir-up");
    const words = { "quest.nutritious-food.line": "Ends early? </script><script>alert(1)</script></head>" };
    const out = applyUpShell(SHELL, dir, { words });
    // After the drawing, which never waits for it, and before the app's root.
    const drawn = applyUpShell(SHELL, assetsDir(["UpApp-F1.js", "UpApp-F2.css"], { "UpApp-F2.css": ".up-root{}" }), { words, firstPaint: '<div id="up-first-paint"></div>' });
    expect(drawn).toMatch(/<div id="up-first-paint"><\/div><script type="application\/json" id="up-words">.*<\/script><div id="root">/);
    const tag = out.match(/<script type="application\/json" id="up-words">([\s\S]*?)<\/script>/);
    expect(JSON.parse(tag![1])).toEqual(words);
    expect(out).not.toContain("<script>alert(1)");
    expect(out.match(/<\/head>/g)).toHaveLength(SHELL.match(/<\/head>/g)!.length);
    // An empty set says nothing was edited. No tag says ask.
    expect(applyUpShell(SHELL, dir, { words: {} })).toContain('id="up-words">{}<');
    expect(applyUpShell(SHELL, dir, { words: null })).not.toContain("up-words");
  });

  it("describes a Quest and a League in an editor's words, for previews and readers without JavaScript", () => {
    const words = { "quest.nutritious-food.line": "Food & soil, <one> life.", "league.air.leads": "When Air leads, we breathe." };
    expect(getUpPageContent("/quests/nutritious-food", null, words).description).toContain("Food & soil, <one> life.");
    expect(getUpPageContent("/quests", null, words).bodyHtml).toContain("Food &amp; soil, &lt;one&gt; life.");
    expect(getUpPageContent("/leagues/air", null, words).description).toContain("When Air leads, we breathe.");
    expect(getUpPageContent("/leagues/fire", null, words).description).toContain("When Fire leads, transformation accelerates.");
  });

  it("tells a reader without JavaScript what a Council is and how someone joins, and names nobody", () => {
    const page = getUpPageContent("/quests/nutritious-food/council").bodyHtml;
    expect(page).toContain("<h1>The Nutritious Food Council</h1>");
    for (const words of [pageWord("page.council.lead"), ...UP_COUNCIL_WAYS.map((w) => `${pageWord(w.title)}: ${pageWord(w.words)}`)]) expect(page).toContain(escapeHtml(words));
    expect(getUpPageContent("/quests/no-such-quest/council").bodyHtml).not.toContain("How someone joins");
  });

  it("says whose Village OS it is the first time United Planet's words name it", () => {
    const page = getUpPageContent("/embassies").bodyHtml;
    expect(page.indexOf("Village OS")).toBe(page.indexOf("Village OS by ReGen Civics"));
  });

  it("takes every word about the hub out of the real page's head", () => {
    // The page the build starts from, so a tag added there later fails here.
    const hub = fs.readFileSync(path.join(__dirname, "../client/index.html"), "utf8");
    const head = (html: string) => html.slice(0, html.indexOf("</head>")).replace(/<!--[\s\S]*?-->/g, "").replace(/<script nonce[\s\S]*?<\/script>/g, "");
    expect(head(hub)).toMatch(/ld\+json/);
    expect(head(hub)).toMatch(/<link rel="manifest"/);
    const out = head(applyUpShell(hub, assetsDir([])));
    expect(out).not.toMatch(/ld\+json|rel="manifest"|favicon|feed\.xml|name="(author|keywords|title)"|twitter:(site|creator)/);
    expect(out.match(/<link rel="(?:icon|apple-touch-icon)"[^>]*>/g)).toEqual([
      `<link rel="icon" data-up-icon href="${upBrandImg("up-icon-color.png", 96)}" />`,
      '<link rel="apple-touch-icon" data-up-icon href="https://assets.regencivics.earth/up/brand/up-icon-color.png" />',
    ]);
    // The links to llms.txt and the sitemap name United Planet's own address: the same page also answers
    // under /up on the hub's host, where a path alone would lead to the hub's files.
    expect(out).toContain(`<link rel="describedby" type="text/plain" href="${UP_ORIGIN}/llms.txt"`);
    expect(out).toContain(`<link rel="sitemap" type="application/xml" href="${UP_ORIGIN}/sitemap.xml"`);
    expect(out).not.toMatch(/href="\/(?:llms\.txt|sitemap\.xml)"/);
    // injectMetaTags fills these in per page, and they still say the hub's here.
    const perPage = /<title>[^<]*<\/title>|<meta (?:name|property)="(?:description|(?:og|twitter):(?:title|description|url|image))"[^>]*>|<link rel="canonical"[^>]*>/g;
    // United Planet's own address is no word about the hub, so it is taken out before the tags are read.
    const left = out.replace(perPage, "").split(UP_ORIGIN).join("").match(/<[^>]*regen ?civics[^>]*>/gi) ?? [];
    expect(left.filter((t) => !/assets\.regencivics\.earth/.test(t))).toEqual([]);
  });

  it("asks search engines to leave out personal pages and pages that don't exist", () => {
    const shell = SHELL.replace("</head>", '<meta name="robots" content="index, follow" /></head>');
    expect(applyUpShell(shell, assetsDir([]))).toContain('<meta name="robots" content="index, follow" />');
    expect(applyUpShell(shell, assetsDir([]), { listed: true })).toContain('content="index, follow"');
    const hidden = applyUpShell(shell, assetsDir([]), { listed: false });
    expect(hidden).toContain('<meta name="robots" content="noindex, follow" />');
    expect(hidden.match(/name="robots"/g)).toHaveLength(1);
  });

  it("knows its real pages, and which belong to one person", () => {
    const filled = UP_ROUTE_PATTERNS.map((p) => p.replace("/quests/:slug", "/quests/nutritious-food").replace(":league", "air").replace(/:\w+/, "x1"));
    expect(filled.filter((p) => !isUpPage(p))).toEqual([]);
    expect(["/fund", "/quests/no-such-quest", "/quests/no-such-quest/council", "/leagues/wood", "/quests/a/b"].filter(isUpPage)).toEqual([]);
    expect(filled.filter(upPageIsPersonal)).toEqual(["/passport", "/invite/x1", "/join/x1", "/curate", "/contributions", "/council-invitation", "/partner"]);
  });

  it("gives a reader without JavaScript the games, the Embassies and a League's Quests", () => {
    const games = getUpPageContent("/games").bodyHtml;
    expect(games.match(/<li>/g)).toHaveLength(12);
    expect(games).toContain("<li>Future Quests: Davos, Switzerland, 17 to 23 January 2027. The 44th UP Game, played during the World Economic Forum week.</li>");
    expect(games).toContain("Immersive Futures: USA, 29 August to 4 September 2027.");
    expect(getUpPageContent("/embassies").bodyHtml).toContain("<li>Mosteiros, Azores, Portugal: ");
    expect(getUpPageContent("/leagues/air").bodyHtml.match(/<li>/g)).toHaveLength(4);
    expect(getUpPageContent("/leagues/wood").bodyHtml).not.toContain("<li>");
    // Only the home page says who the site is.
    expect(getUpPageContent("/").jsonld).toMatchObject({ "@type": "WebSite", url: "https://up.regencivics.earth/" });
    expect(getUpPageContent("/games").jsonld).toBeUndefined();
  });

  it("finds the chunk once per folder", () => {
    const dir = assetsDir(["UpApp-a.js"]);
    expect(findUpAssets(dir).js).toBe("UpApp-a.js");
    expect(findUpAssets(dir).css).toBeNull();
  });

  it("has its own share image and page titles", () => {
    expect(UP_OG_IMAGE).toMatch(/^https:\/\/assets\.regencivics\.earth\/up\//);
    expect(getUpPageContent("/quests/nutritious-food").title).toBe("Nutritious Food · United Planet · UP.Game");
    expect(getUpPageContent("/no-such").title).toBe("United Planet · UP.Game");
  });

  it("draws the first paint before #root only with a built stylesheet", () => {
    const fp = '<div id="up-first-paint" class="up-root"><h1>We remember it.</h1></div>';
    const built = applyUpShell(SHELL, assetsDir(["UpApp-A1.js", "UpApp-B2.css"]), { firstPaint: fp });
    expect(built).toContain(`${fp}<div id="root"></div>`);
    expect(built.indexOf(fp)).toBeLessThan(built.indexOf('<div id="root">'));
    expect(built).not.toContain("loading-placeholder");
    // Unstyled, the first paint would be worse than the placeholder.
    const unbuilt = applyUpShell(SHELL, assetsDir([]), { firstPaint: fp });
    expect(unbuilt).not.toContain("up-first-paint");
    expect(unbuilt).toContain('<div id="root"><div style="min-height:100vh;background:#0b0420" aria-hidden="true"></div></div>');
  });
});
