/** The card under a link in the forum: what it reads from a page, and which pages it reads at all. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const checked: string[] = [];
vi.mock("./_core/ssrf", () => ({
  assertSafeExternalUrl: async (url: string) => {
    checked.push(url);
    if (new URL(url).hostname.startsWith("inside.")) throw new Error("SSRF: private IPv4");
    return { resolvedAddresses: [] };
  },
}));
import { linkPreview, previewFrom, readLinkPreview } from "./lib/linkPreview";

const page = (head: string, more: ResponseInit = {}) =>
  new Response(`<!doctype html><html><head>${head}</head><body>text</body></html>`, { headers: { "content-type": "text/html; charset=utf-8" }, ...more });
const move = (to: string) => new Response(null, { status: 301, headers: { location: to } });
let pages: Record<string, () => Response>;
let asked: string[];

beforeEach(() => {
  checked.length = 0;
  asked = [];
  pages = {};
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    asked.push(url);
    expect(init.redirect).toBe("manual");
    const answer = pages[url];
    if (!answer) throw new TypeError("fetch failed");
    return answer();
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("what a page says about itself", () => {
  it("is its own card: title, words, picture and name", () => {
    expect(previewFrom(`<title>Page</title><meta property="og:title" content="Forty trees"><meta property='og:description' content='What we learned
      this spring'><meta content="/trees.jpg" property="og:image"><meta property="og:site_name" content="Quinta">`, "https://a.org/b/c")).toEqual({
      title: "Forty trees", description: "What we learned this spring", image: "https://a.org/trees.jpg", siteName: "Quinta", url: "https://a.org/b/c",
    });
  });

  it("falls back on the page's title and description", () => {
    expect(previewFrom(`<TITLE>\n Seeds &amp; soil </TITLE><META NAME="Description" CONTENT="A guide.">`, "https://a.org")).toMatchObject({ title: "Seeds & soil", description: "A guide.", image: null, siteName: null });
  });

  it("reads signs once, and quoted values that hold a bracket", () => {
    const { title, description } = previewFrom(`<meta property="og:title" content="It&#8217;s 5 > 4 &amp;amp; true"><meta property="og:description" content="Rain&#x2026; &rdquo;ok&rdquo; &madeup; &#0;">`, "https://a.org");
    expect(title).toBe("It’s 5 > 4 &amp; true");
    expect(description).toBe("Rain… ”ok” &madeup;");
  });

  it("shows no picture that isn't one, and opens the address somebody wrote", () => {
    const card = previewFrom(`<meta property="og:title" content="T"><meta property="og:image" content="javascript:alert(1)"><meta property="og:url" content="https://elsewhere.org">`, "https://a.org/x");
    expect(card.image).toBeNull();
    expect(card.url).toBe("https://a.org/x");
  });

  it("is quick about a head that never ends its tags", () => {
    const start = performance.now();
    previewFrom("<meta ".repeat(200_000), "https://a.org");
    previewFrom(`<meta property="og:title" content="`.repeat(40_000), "https://a.org");
    expect(performance.now() - start).toBeLessThan(1_500);
  });
});

describe("a film on YouTube", () => {
  const door = "https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Da8Fl41t8w1c";
  beforeEach(() => vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    const answer = pages[url];
    return answer ? answer() : new Response("Unauthorized", { status: 401 });
  }));

  it("comes from the door for cards, whichever address it has: its page is empty when a server asks", async () => {
    pages[door] = () => Response.json({ title: "NEW HERE? WATCH THIS", author_name: "SEEDS: ReGenerative Renaissance", thumbnail_url: "https://i.ytimg.com/vi/a8Fl41t8w1c/hqdefault.jpg" });
    for (const url of ["https://www.youtube.com/watch?v=a8Fl41t8w1c", "https://youtu.be/a8Fl41t8w1c?t=32"]) {
      expect(await readLinkPreview(url)).toEqual({ title: "NEW HERE? WATCH THIS", description: "SEEDS: ReGenerative Renaissance", image: "https://i.ytimg.com/vi/a8Fl41t8w1c/hqdefault.jpg", siteName: "YouTube", url });
    }
    expect(asked).toEqual([door, door]);
  });

  it("has no card when it is private or gone, and never the empty page's", async () => {
    expect((await readLinkPreview("https://youtu.be/a8Fl41t8w1c")).title).toBeNull();
    expect(asked).toEqual([door]);
  });
});

describe("which pages are read", () => {
  it("follows a link that moved, and checks each address", async () => {
    pages = { "http://a.org/": () => move("https://a.org/"), "https://a.org/": () => move("/en"), "https://a.org/en": () => page(`<title>Home</title>`) };
    expect((await readLinkPreview("http://a.org/")).title).toBe("Home");
    expect(checked).toEqual(["http://a.org/", "https://a.org/", "https://a.org/en"]);
  });

  it("asks nothing of an address that isn't public, at first or after a move", async () => {
    pages = { "https://a.org/": () => move("http://inside.a.org/"), "http://inside.a.org/": () => page(`<title>No</title>`) };
    expect((await readLinkPreview("https://a.org/")).title).toBeNull();
    expect((await readLinkPreview("http://inside.a.org/")).title).toBeNull();
    expect(asked).toEqual(["https://a.org/"]);
  });

  it("gives up on a link that moves on and on", async () => {
    let n = 0;
    vi.stubGlobal("fetch", async () => move(`https://a.org/${++n}`));
    expect(await readLinkPreview("https://a.org/")).toEqual({ title: null, description: null, image: null, siteName: null, url: "https://a.org/" });
    expect(n).toBe(4);
  });

  it("leaves files, errors and dead hosts without a card", async () => {
    pages = {
      "https://a.org/film.mp4": () => new Response("<title>x</title>", { headers: { "content-type": "video/mp4" } }),
      "https://a.org/gone": () => page(`<title>Not found</title>`, { status: 404 }),
    };
    for (const url of ["https://a.org/film.mp4", "https://a.org/gone", "https://dead.org/"]) expect((await readLinkPreview(url)).title).toBeNull();
  });

  it("stops where the head ends, and at a cap when it never does", async () => {
    let sent = 0;
    const endless = (opening: string, chunk: string) => () => new Response(new ReadableStream({
      start: (c) => c.enqueue(new TextEncoder().encode(opening)),
      pull: (c) => { sent += chunk.length; c.enqueue(new TextEncoder().encode(chunk)); },
    }), { headers: { "content-type": "text/html" } });
    pages = { "https://a.org/": endless("<head><title>Short</title></he", "ad><body>" + "x".repeat(50_000)) };
    expect((await readLinkPreview("https://a.org/")).title).toBe("Short");
    expect(sent).toBeLessThan(200_000);
    sent = 0;
    pages = { "https://b.org/": endless("<head><title>Long</title>", "x".repeat(100_000)) };
    expect((await readLinkPreview("https://b.org/")).title).toBe("Long");
    expect(sent).toBeLessThan(1_800_000);
  });

  it("keeps a card for a day, and an empty one for an hour", async () => {
    pages = { "https://a.org/kept": () => page(`<title>Kept</title>`) };
    const HOUR = 60 * 60 * 1000;
    await linkPreview("https://a.org/kept", 0);
    await linkPreview("https://a.org/kept", 23 * HOUR);
    expect(asked).toHaveLength(1);
    await linkPreview("https://a.org/kept", 25 * HOUR);
    expect(asked).toHaveLength(2);
    await linkPreview("https://dead.org/x", 0);
    await linkPreview("https://dead.org/x", 2 * HOUR);
    expect(asked.filter((u) => u.includes("dead"))).toHaveLength(2);
  });
});
