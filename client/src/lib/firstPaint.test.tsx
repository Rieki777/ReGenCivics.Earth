/**
 * The moment the app takes over from the page the server drew (ADR-89).
 * Each of these reached a reviewer, not a visitor: someone reading was thrown
 * to the top, early taps were lost or opened a menu on the next page, keyboard
 * focus fell back to the start, and a stalled page threw its caches away.
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import { useState } from "react";
import { Router, useLocation } from "wouter";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hubFirstPaintHeadScript } from "../../../server/_core/hub-first-paint";

/** A page the server drew at `path`, with the app's module read fresh on it. */
async function drawnPage(path: string, html = "") {
  vi.resetModules();
  window.history.replaceState({}, "", path);
  document.body.innerHTML = `<div id="hub-first-paint" data-path="${path.replace(/\/+$/, "") || "/"}">${html}</div><div id="root"></div>`;
  return import("@/lib/firstPaint");
}

const root = () => ({ container: document.getElementById("root")! });

beforeEach(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  delete window.__hubFpTaps;
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

describe("taps made before the app loaded", () => {
  it("get the same answer however often React draws the page before showing it", async () => {
    const fp = await drawnPage("/");
    window.__hubFpTaps = ["menu", "more:land", "more:fund"];
    expect(fp.tappedEarly("menu")).toBe(true);
    expect(fp.tappedEarly("menu")).toBe(true);
    expect(fp.earlyTaps("more:")).toEqual(["land", "fund"]);
    expect(fp.tappedEarly("search")).toBe(false);
  });

  it("end at the first move to another page", async () => {
    const fp = await drawnPage("/");
    window.__hubFpTaps = ["menu"];
    fp.endFirstPaintMode();
    expect(fp.tappedEarly("menu")).toBe(false);
  });

  it("count on /fund/ as on /fund, which the server draws alike", async () => {
    const fp = await drawnPage("/fund/");
    window.__hubFpTaps = ["sections"];
    expect(fp.tappedEarly("sections")).toBe(true);
  });

  it("open the section menu", async () => {
    await drawnPage("/fund");
    window.__hubFpTaps = ["sections"];
    window.matchMedia ??= vi.fn().mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} });
    const { MobileTableOfContents } = await import("@/components/MobileTableOfContents");
    render(<MobileTableOfContents sections={[{ id: "a", title: "Where it stands" }]} />, root());
    expect(screen.getByRole("dialog", { name: "Jump to section" })).toBeTruthy();
  });
});

describe("the app taking over", () => {
  it("leaves someone who has scrolled where they are, and still starts the next page at the top", async () => {
    await drawnPage("/fund");
    const { ScrollToTop } = await import("@/components/ScrollToTop");
    let go: (to: string) => void = () => {};
    const Go = () => {
      const [, set] = useLocation();
      go = set;
      return null;
    };
    render(<Router><ScrollToTop /><Go /></Router>, root());
    expect(window.scrollTo).not.toHaveBeenCalled();
    act(() => go("/team"));
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "instant" });
  });

  it("keeps keyboard focus on the same link, and the same one of several", async () => {
    const links = `<a href="/loi">Sign a letter of intent</a><a href="/team">Team</a><a href="/loi">Sign a letter of intent</a>`;
    const fp = await drawnPage("/fund", links);
    document.getElementById("root")!.innerHTML = links;
    document.querySelectorAll<HTMLElement>("#hub-first-paint a")[2].focus();
    fp.removeHubFirstPaint();
    expect(document.getElementById("hub-first-paint")).toBeNull();
    expect(document.activeElement).toBe(document.querySelectorAll("#root a")[2]);
  });

  it("leaves the first page's focus at its top, and then focuses the app's own page, not the copy", async () => {
    await drawnPage("/fund", "<main>The drawn copy</main>");
    const { useFocusOnNavigation } = await import("@/hooks/useFocusOnNavigation");
    const { navigate } = await import("wouter/use-browser-location");
    const Page = () => {
      useFocusOnNavigation();
      return <main>The app</main>;
    };
    render(<Page />, root());
    // The first Tab of a visit offers "Skip to main content", then the menu.
    expect(document.activeElement).toBe(document.body);
    (await import("@/lib/firstPage")).leaveFirstPage(); // as App does when the address changes
    act(() => navigate("/team"));
    expect(document.activeElement?.textContent).toBe("The app");
  });
});

describe("a search tapped early", () => {
  it("opens the search, although what keeps it mounts after the header", async () => {
    await drawnPage("/");
    window.__hubFpTaps = ["search"];
    vi.doMock("@/lib/pageIdle", () => ({ usePageIdle: () => false, afterPageIdle: () => new Promise(() => {}) }));
    const { useEarlySearch } = await import("@/hooks/useEarlySearch");
    const { AfterPageIdle } = await import("@/components/AfterPageIdle");
    const Header = () => (useEarlySearch(), null);
    const Palette = () => {
      const [open] = useState(true);
      return open ? <p>Search the site</p> : null;
    };
    const EVENTS = ["open-command-palette"] as const;
    render(<><Header /><AfterPageIdle replay={EVENTS}><Palette /></AfterPageIdle></>, root());
    expect(await screen.findByText("Search the site")).toBeTruthy();
    vi.doUnmock("@/lib/pageIdle");
  });
});

describe("the script at the head of a drawn page", () => {
  const run = () => {
    const code = hubFirstPaintHeadScript("/assets/index-abc.js").replace(/^<script[^>]*>|<\/script>$/g, "");
    new Function(code)();
  };
  const appScripts = () => document.head.querySelectorAll('script[src="/assets/index-abc.js"]').length;

  it("starts the app only once there is somewhere to draw it, and once", () => {
    document.body.innerHTML = "";
    const w = window as unknown as Record<string, unknown>;
    delete w.__hubFpStarted;
    run();
    (w.__hubFpApp as () => void)();
    expect(appScripts()).toBe(0); // the rest of the page hasn't arrived
    document.body.innerHTML = `<div id="root"></div>`;
    document.dispatchEvent(new Event("DOMContentLoaded"));
    (w.__hubFpApp as () => void)();
    expect(appScripts()).toBe(1);
  });

  it("lets an invited person follow a link early without losing who invited them", () => {
    window.history.replaceState({}, "", "/?ref=ana&src=profile&x=1");
    document.body.innerHTML = `<div id="hub-first-paint"><a href="/connect">Participate</a><a href="/play?src=nav#top">Play</a><a href="https://example.org/">Out</a></div>`;
    run();
    const links = [...document.querySelectorAll("a")];
    for (const a of links) {
      a.addEventListener("click", (e) => e.preventDefault());
      a.click();
    }
    expect(links.map((a) => a.href.replace(window.location.origin, ""))).toEqual([
      "/connect?ref=ana&src=profile",
      "/play?src=nav&ref=ana#top",
      "https://example.org/",
    ]);
  });

  it("keeps each tapped button once, the last one last, and dims it", () => {
    document.body.innerHTML = `<div id="hub-first-paint"><button data-fp-tap="more:land">More</button><button data-fp-tap="more:fund">More</button></div>`;
    run();
    const [land, fund] = document.querySelectorAll("button");
    land.click();
    fund.click();
    land.click();
    expect(window.__hubFpTaps).toEqual(["more:fund", "more:land"]);
    expect(land.getAttribute("aria-busy")).toBe("true");
  });
});
