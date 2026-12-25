/**
 * /network for a reader without JavaScript: what it says about project feeds.
 *
 * ReGen Civics publishes its project feed at /api/federation/projects.json. A
 * game can publish one at the same path on its own domain, and a game that has
 * none still shows in full from the registry (server/lib/network-feed.ts). So
 * the page says what ReGen Civics does and what a game can do, and states a
 * feed for a game only when that game's own feed was read.
 *
 * The feed read is stubbed: nothing here fetches another site.
 *
 * It also holds the two places that say how to join, on /network and on
 * /ally, to their pages: each is in the page's own words, and the lines the
 * pages stopped saying are gone.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("./lib/network-feed", () => ({
  getNetworkFeed: async () => ({
    network: "ReGen Civics network of regenerative games",
    description: "Land projects running their own coordination game, built with ReGen Civics.",
    generatedAt: "2026-12-23T00:00:00.000Z",
    games: [
      {
        id: "hill-farm",
        name: "Hill Farm Game",
        url: "https://hillfarm.example.org",
        blurb: "A village on a hill.",
        location: "Somewhere, Oregon",
        since: "2026-03-16",
        status: "live",
        feedPath: "/api/federation/projects.json",
        listed: true,
        feed: { projectCount: 3, description: null, generatedAt: null },
      },
      {
        id: "oak-hollow",
        name: "Oak Hollow Game",
        url: "https://oakhollow.example.org",
        blurb: "A valley of oaks.",
        location: "Elsewhere, Portugal",
        since: "2026-06-01",
        status: "live",
        feedPath: "/api/federation/projects.json",
        listed: true,
        // This game serves no feed.
        feed: null,
      },
    ],
  }),
}));
// No database is read for this page.
vi.mock("./db", () => ({}));

const { ALLY_PAGE_WORDS, NETWORK_PAGE_WORDS, getStaticPageContent, resolveCrawlerContent } = await import("./_core/crawler-content");

/** A page's file as one line, so a sentence that wraps in the file is still found. */
const pageFile = (name: string) => readFileSync(resolve(__dirname, "../client/src/pages", name), "utf8").replace(/\s+/g, " ");

/** The off-screen copy of the words: what an HTML-fetching crawler reads. */
function words(bodyHtml: string): string {
  const m = bodyHtml.match(/<div id="__crawler_content__"[^>]*>([\s\S]*)<\/div>/);
  return m ? m[1] : "";
}

/** The paragraph that says where project feeds are published. */
function feedSentence(text: string): string {
  const paragraphs = text.match(/<p>[\s\S]*?<\/p>/g) ?? [];
  return paragraphs.find((p) => p.includes('href="/api/federation/projects.json"')) ?? "";
}

describe("/network and the project feeds", () => {
  it("says what ReGen Civics publishes and what a game can publish", async () => {
    const c = await resolveCrawlerContent("/network");
    expect(c).not.toBeNull();
    const sentence = feedSentence(words(c!.bodyHtml));
    expect(sentence).toContain("ReGen Civics publishes");
    expect(sentence).toContain('<a href="/api/federation/projects.json">/api/federation/projects.json</a>');
    expect(sentence).toContain("a game can publish its own at the same path on its own domain");
  });

  it("no longer says every game publishes one", async () => {
    const c = await resolveCrawlerContent("/network");
    const text = words(c!.bodyHtml);
    const sentence = feedSentence(text);
    expect(sentence).not.toBe("");
    expect(sentence).not.toMatch(/\b(every|each|all)\b/i);
    expect(sentence).not.toMatch(/whole network/i);
    // Nowhere do the words claim a feed for games as a group.
    expect(text).not.toMatch(/(every|each|all)( of the)? games? (publish|serve|carr)/i);
  });

  it("names no game in that sentence", async () => {
    const c = await resolveCrawlerContent("/network");
    const sentence = feedSentence(words(c!.bodyHtml));
    expect(sentence).not.toMatch(/Hill Farm|Oak Hollow/);
  });

  it("states a feed for a game only when that game's feed was read", async () => {
    const c = await resolveCrawlerContent("/network");
    const text = words(c!.bodyHtml);
    const section = (name: string) => (text.match(/<section>[\s\S]*?<\/section>/g) ?? []).find((s) => s.includes(name)) ?? "";
    expect(section("Hill Farm Game")).toContain("Publishes 3 projects to the federation feed.");
    expect(section("Oak Hollow Game")).not.toBe("");
    expect(section("Oak Hollow Game")).not.toMatch(/federation feed|Publishes/);
  });
});

describe("/network and how a game joins", () => {
  const page = pageFile("Network.tsx");

  it("says it in the page's own words", async () => {
    for (const sentence of Object.values(NETWORK_PAGE_WORDS)) expect(page, sentence).toContain(sentence);
    const text = words((await resolveCrawlerContent("/network"))!.bodyHtml);
    expect(text).toContain(`<h2>${NETWORK_PAGE_WORDS.joinHeading}</h2>`);
    expect(text).toContain(`<p>${NETWORK_PAGE_WORDS.join} <a href="/custom-games">${NETWORK_PAGE_WORDS.howLink}</a>. <a href="/custom-games/apply">${NETWORK_PAGE_WORDS.intakeLink}</a>.</p>`);
  });

  it("no longer says a session produces the first draft, which the page stopped saying", async () => {
    const text = words((await resolveCrawlerContent("/network"))!.bodyHtml);
    expect(text).not.toMatch(/generation session|produces a working first draft|intake conversation|co-creation with their team/);
    expect(page).not.toMatch(/generation session/);
    // The page still says a first draft comes back, and so do the words.
    expect(page).toContain("watch a first draft come back");
    expect(text).toContain("watch a first draft come back");
  });
});

describe("/ally and how an organization joins", () => {
  const page = pageFile("Ally.tsx");
  const text = () => words(getStaticPageContent("/ally")!.bodyHtml);

  it("gives the page's first step, in the page's own words, with the page's own link", () => {
    for (const sentence of Object.values(ALLY_PAGE_WORDS)) expect(page, sentence).toContain(sentence);
    expect(page).toContain('<Link href="/apply/alliance">');
    expect(text()).toContain(`<a href="/apply/alliance">${ALLY_PAGE_WORDS.applyLink}</a>. ${ALLY_PAGE_WORDS.applyStep}`);
  });

  it("says an alliance raises funds together, as the page's own card does", () => {
    // The page's card, by its title and the three things it names.
    expect(page).toContain(`<CollapsibleSection title="${ALLY_PAGE_WORDS.fundraiseTitle}"`);
    for (const named of ["joint grant applications", "shared infrastructure", "impact reports that larger funders can read"]) {
      expect(page.replace(/\s+/g, " "), named).toContain(named);
    }
    expect(text()).toContain(
      `<li>${ALLY_PAGE_WORDS.fundraiseTitle}: joint grant applications, pooled resources for shared infrastructure, and collective impact reports that larger funders can read.</li>`,
    );
    // One of four things joining gives an organization.
    expect(text().match(/<h2>What joining gives an organization<\/h2>\s*<ul>([\s\S]*?)<\/ul>/)![1].split("<li>")).toHaveLength(5);
  });

  it("no longer carries the two lines the page stopped saying", () => {
    for (const gone of ["equity", "token swap", "Five steps", "rather than alone", "Fundraising alongside"]) {
      expect(text(), gone).not.toContain(gone);
      expect(page, gone).not.toContain(gone);
    }
  });

  it("says nothing about a swap or a token: the page's step on one is not served", () => {
    expect(text()).not.toMatch(/swap|token|equity|\binvest/i);
    // The page has that step, in its own words.
    expect(page).toContain('title: "Service and/or Token Swap"');
  });

  it("still says who the alliance is for and what joining gives", () => {
    expect(text()).toContain("weaving a support network for regenerative land projects worldwide");
    expect(text()).toContain("<li>Shared infrastructure.</li>");
    expect(text()).toContain("The alliance is looking for organizations across every domain needed to support regenerative land projects.");
  });
});
