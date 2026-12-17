import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { upFirstPaintHtml, upHeroHtml, upNavHtml } from "../../../../server/_core/up-first-paint";
import { UpHomeHero } from "./UpHomeHero";
import UpNav from "./UpNav";

// UpNav as a signed-out visitor sees it, which is what the server draws.
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ isAuthenticated: false, loading: false, user: null }) }));

/**
 * Elements, sorted attributes and text, in document order: the same page
 * whatever the attribute order or entity spelling.
 */
function canon(html: string): string[] {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const out: string[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === Node.ELEMENT_NODE) {
      const el = n as Element;
      // React 19's server renderer adds image preload hints that a browser render never has.
      if (el.tagName === "LINK") return;
      const attrs = [...el.attributes].map((a) => `${a.name}=${a.value}`).sort().join(" ");
      out.push(`<${el.tagName.toLowerCase()} ${attrs}>`);
      el.childNodes.forEach(walk);
      out.push(`</${el.tagName.toLowerCase()}>`);
    } else if (n.nodeType === Node.TEXT_NODE) {
      const t = (n.textContent ?? "").replace(/\s+/g, " ").trim();
      if (t) out.push(t);
    }
  };
  doc.body.childNodes.forEach(walk);
  return out;
}

describe("the server's first paint matches the app (ADR-81)", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
  });
  afterEach(() => vi.useRealTimers());

  it("draws the hero exactly as UpHomeHero renders it", () => {
    expect(canon(upHeroHtml(now))).toEqual(canon(renderToStaticMarkup(<UpHomeHero now={now} />)));
  });

  it("draws the nav exactly as UpNav renders it signed out, menu closed", () => {
    expect(canon(upNavHtml("", now))).toEqual(canon(renderToStaticMarkup(<UpNav />)));
  });

  it("carries the date-dependent words of the day it is served", () => {
    const html = upFirstPaintHtml("", now);
    expect(html).toContain("Davos in 31 days");
    expect(html).toContain("9 launch at Davos on 17 January.");
    const during = upFirstPaintHtml("", new Date("2027-01-19T12:00:00Z"));
    expect(during).toContain("Live in Davos");
    expect(during).toContain("9 are launching at Davos this week.");
  });

  it("prefixes its links under /up, and keeps one h1", () => {
    const html = upFirstPaintHtml("/up", now);
    expect(html).toContain('href="/up/quests"');
    expect(html).toContain('href="/up/games"');
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html.startsWith('<div id="up-first-paint" class="up-root">')).toBe(true);
  });
});
