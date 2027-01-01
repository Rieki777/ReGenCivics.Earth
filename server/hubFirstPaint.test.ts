/**
 * The hub's first paint (ADR-89, server/_core/hub-first-paint.tsx).
 *
 * Runs in Node with no browser: if a component the server draws, or anything
 * it imports, reaches for window, document or storage outside an effect, the
 * render throws here instead of in production (where the page would quietly
 * lose its first paint, or the server would fail to start).
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { hubFirstPaintHeadScript, hubFirstPaintHtml, startAppAfterFirstPaint } from "./_core/hub-first-paint";
import { COOP } from "@shared/fund";
import { cdnImg } from "../client/src/lib/utils";
import { SITE_TAGLINE } from "@shared/siteCopy";

// The real one, counted.
vi.mock("react-dom/server", async (original) => {
  const real = await original<typeof import("react-dom/server")>();
  return { ...real, renderToStaticMarkup: vi.fn(real.renderToStaticMarkup) };
});

/** Visible text, roughly: tags and the inline script and style dropped. */
function text(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

describe("the hub's first paint (ADR-89)", () => {
  it("draws the home page's path cards, nav and welcome dialog without a browser", () => {
    const errors = vi.spyOn(console, "error");
    const html = hubFirstPaintHtml("/");
    expect(errors).not.toHaveBeenCalledWith(expect.stringContaining("first paint failed"), expect.anything());
    expect(html).toBeDefined();
    const t = text(html!);
    // Both greetings, for the inline script to pick one.
    expect(t).toContain("Welcome to ReGen Civics");
    expect(t).toContain("Welcome Back to ReGen Civics");
    expect(t).toContain(`${SITE_TAGLINE} Pick a path to start.`);
    for (const card of ["The Cooperative", "Land Projects", "Alliance Partners", "ReGen Players"]) expect(t).toContain(card);
    expect(t).toContain("View Full Landing Page");
    // The nav, as the app's first frame has it.
    expect(t).toContain("Participate");
    // The welcome dialog, drawn and marked for the inline script.
    expect(html).toContain("data-fp-intro-dialog");
    expect(t).toContain("Skip, I'm ready");
    errors.mockRestore();
  });

  it("draws no structured data: the page code around it carries the site's, once", () => {
    for (const path of ["/", "/fund"]) expect(hubFirstPaintHtml(path), path).not.toMatch(/ld\+json|schema\.org/);
  });

  it("draws the cooperative page whole", () => {
    const html = hubFirstPaintHtml("/fund");
    expect(html).toBeDefined();
    const t = text(html!);
    expect(t).toContain(COOP.tagline);
    expect(t).toContain("Sign a letter of intent");
    // The heading starts inked in, or it would be invisible until the app's reveal hook ran.
    expect(html).toMatch(/class="ink-reveal ink-reveal-on /);
  });

  it("asks for the same pictures as the app, at addresses Cloudflare keeps (ADR-95)", () => {
    const home = hubFirstPaintHtml("/")!;
    expect(home).toContain(`src="${cdnImg("https://assets.regencivics.earth/lbnKFdCSSCxSsgLa.png", 480)}"`);
    const fund = hubFirstPaintHtml("/fund")!;
    expect(fund).toContain('.pb-fp-bg{background-image:url("/img/1920/OfqiIKxSsWfMhFwN.webp")}');
    expect(fund).toContain('.pb-fp-bg{background-image:url("/img/640/AxJkbpktjcGvTnJs.webp")}');
    for (const html of [home, fund]) expect(html).not.toContain("/api/img");
  });

  it("draws nothing hidden for a fade-in and no quote screen", () => {
    for (const path of ["/", "/fund"]) {
      const html = hubFirstPaintHtml(path)!;
      // AnimatedSection and PageWrapper start finished; the picture shows at
      // once. The painting's shooting stars twinkle from opacity 0, and the
      // sticky call to action waits for a scroll (aria-hidden), both by design.
      const hidden = (html.match(/<[a-z]+[^>]*(?:opacity:\s*0[;"]|opacity-0)[^>]*>/g) ?? []).filter(
        (tag) => !/class="[^"]*\banimate-/.test(tag) && !tag.includes('aria-hidden="true"'),
      );
      expect(hidden).toEqual([]);
      // HeroPageLoader's quote screen would cover the page.
      expect(html).not.toContain("z-[9999]");
      // The painting is picked by a media query, never the desktop file inline.
      expect(html).toContain("pb-fp-bg");
      expect(html).toContain("@media (max-width:767px){.pb-fp-bg");
      // The top of the painting paints first, under the whole one.
      expect(html).toContain('class="absolute z-[2] pointer-events-none pb-fp-top"');
    }
    // /fund's painting is sized by cover, so its cuts sit in a layer holding
    // the cut's share of the box: 1,000 of 4,939 rows, and 960 of 6,425.
    const fund = hubFirstPaintHtml("/fund")!;
    expect(fund).toContain('.pb-fp-top{background-image:url("/images/backgrounds/fund-desktop-top.webp");height:20.247%}');
    expect(fund).toContain(
      '@media (max-width:767px){.pb-fp-top{background-image:url("/images/backgrounds/fund-mobile-top.webp");height:14.9416%}}',
    );
  });

  it("carries its script with the request's nonce placeholder, and keeps taps", () => {
    const html = hubFirstPaintHtml("/")!;
    expect(html).toContain('<script nonce="{{NONCE}}">');
    const header = ["menu", "search", "nav:paths", "nav:play", "nav:seasons", "nav:explore", "language"];
    for (const tap of [...header, "intro-close", "intro-video", "full-page", "more:fund"]) {
      expect(html).toContain(`data-fp-tap="${tap}"`);
    }
    // Every button on the drawn pages: without a name of its own a tap that
    // comes before the app does nothing, and nothing says so.
    for (const path of ["/", "/fund"]) {
      const buttons = hubFirstPaintHtml(path)!.match(/<button\b[^>]*>/g) ?? [];
      expect(buttons.length).toBeGreaterThan(5);
      expect(buttons.filter((b) => !b.includes("data-fp-tap="))).toEqual([]);
    }
  });

  it("starts the app only after the drawn page is up, and still fetches it early", () => {
    const page = `<head><script type="module" fetchpriority="low" crossorigin src="/assets/index-abc.js"></script></head><body><div id="root"></div></body>`;
    const { html, entry } = startAppAfterFirstPaint(page);
    expect(entry).toBe("/assets/index-abc.js");
    expect(html).not.toMatch(/<script[^>]*type="module"/);
    expect(html).toContain('<link rel="modulepreload" fetchpriority="low" crossorigin href="/assets/index-abc.js">');
    const head = hubFirstPaintHeadScript(entry);
    expect(head).toContain('window.__hubFpEntry="/assets/index-abc.js"');
    // Fallbacks so the app always starts: the load event and a timer.
    expect(head).toContain('addEventListener("load"');
    expect(head).toContain("setTimeout(window.__hubFpApp,4000)");
    // A page without an entry tag is left alone.
    expect(startAppAfterFirstPaint("<body></body>")).toEqual({ html: "<body></body>", entry: null });
  });

  it("serves the plain page when the drawing throws", async () => {
    vi.resetModules();
    vi.doMock("../client/src/pages/Fund", () => ({
      default: () => {
        throw new Error("boom");
      },
    }));
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { hubFirstPaintHtml: fresh } = await import("./_core/hub-first-paint");
    expect(fresh("/fund")).toBeUndefined();
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("first paint failed for /fund"), expect.anything());
    // The next visitor doesn't pay for the same failure again.
    errors.mockClear();
    expect(fresh("/fund")).toBeUndefined();
    expect(errors).not.toHaveBeenCalled();
    // The home page, which doesn't use Fund, still draws.
    expect(fresh("/")).toContain('id="hub-first-paint"');
    errors.mockRestore();
    vi.doUnmock("../client/src/pages/Fund");
    vi.resetModules();
  });

  it("draws a page once a minute, however many people arrive at once", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const drawings = vi.mocked(renderToStaticMarkup).mock.calls;
    try {
      vi.advanceTimersByTime(60_001); // past what the tests above drew
      drawings.length = 0;
      const first = hubFirstPaintHtml("/");
      for (let i = 0; i < 50; i++) expect(hubFirstPaintHtml("/")).toBe(first);
      expect(drawings).toHaveLength(1);
      expect(hubFirstPaintHtml("/fund")).not.toBe(first);
      expect(drawings).toHaveLength(2);
      vi.advanceTimersByTime(60_001);
      // The same page again, star for star: the app draws over it, and nothing may jump.
      expect(hubFirstPaintHtml("/")).toBe(first);
      expect(drawings).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("puts the veil over the painting as the app does: by section on a computer, none on a phone", () => {
    for (const path of ["/", "/fund"]) {
      const html = hubFirstPaintHtml(path)!;
      expect(html).toContain('class="absolute inset-0 z-[3] pb-fp-veil"');
      expect(html).toMatch(/@media \(min-width:768px\)\{\.pb-fp-veil\{background:linear-gradient\(to bottom, rgba\([\d, .]+\) 0%, [^}]+ 100%\)\}\}/);
    }
    // /fund's first screen, a little lighter at the very top: 0.35 over the hero.
    expect(hubFirstPaintHtml("/fund")).toMatch(/\.pb-fp-veil\{background:linear-gradient\(to bottom, rgba\([^)]+, 0\.2975\) 0%/);
  });

  it("draws nothing for signed-in visitors, other pages or in maintenance mode", () => {
    expect(hubFirstPaintHtml("/", { signedIn: true })).toBeUndefined();
    expect(hubFirstPaintHtml("/fund", { signedIn: true })).toBeUndefined();
    expect(hubFirstPaintHtml("/tools")).toBeUndefined();
    vi.stubEnv("VITE_MAINTENANCE_MODE", "true");
    expect(hubFirstPaintHtml("/")).toBeUndefined();
    vi.unstubAllEnvs();
  });
});
