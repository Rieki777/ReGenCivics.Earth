/**
 * The head a page is served with, through the real catch-all.
 *
 * Four pages answered with the home page's title and description until
 * 2026-12-24, because the route table had no entry for them: /season2,
 * /season-schedule, /showcase and /plays. A shared link to any of them showed
 * the site's general card. Each now has its own entry, and this file holds
 * each one to the title and the description its own page sets once it has
 * loaded, read from the page's file. An entry is for its own page: a play, the
 * form to submit one and a week's live board keep the general head.
 *
 * It also reads the pages whose words follow the live sessions, as served
 * when the switches cannot be read (there is no database here): they keep
 * their title and their words, and say nothing about live sessions. And it
 * reads /campaigns with a real campaign whose name carries markup, to hold
 * that text a member wrote is escaped once in the head.
 *
 * The built index.html is stood in for by client/index.html, so this runs
 * without a build, the way server/bounties-meta.test.ts does.
 */
import fs from "node:fs";
import { resolve } from "node:path";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ACTIVE_SEASON, SEASON_SCHEDULES } from "../shared/seasonSchedule";

/** One real campaign, as the list read would return it: text stored with entities, and some of it raw. */
const rows = vi.hoisted(() => ({
  campaigns: [
    {
      id: 7,
      title: 'Oak &amp; Ash <b>barn</b> "raising"',
      projectName: "Hill Farm",
      location: "North Vale",
      description: "Posts &lt; 2 m </script><script>alert(1)</script>",
      financialTarget: 1000,
      currency: "USD",
      isDemo: 0,
    },
  ] as unknown[],
}));

vi.mock("./db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./db")>()),
  listCampaigns: async () => rows.campaigns,
}));

const root = resolve(__dirname, "..");
const builtIndex = resolve(root, "dist", "public", "index.html");
const shell = fs.readFileSync(resolve(root, "client", "index.html"), "utf-8");
/** A page's file as one line, so a sentence that wraps in the file is still found. */
const pageFile = (path: string) => fs.readFileSync(resolve(root, path), "utf-8").replace(/\s+/g, " ");

/** Three pages under two of the four: the form to submit a play, a play, and a week's live board. */
const UNDER = ["/plays/submit", "/plays/some-play", "/season2/week/4"];
const PATHS = ["/", "/season2", "/season-schedule", "/showcase", "/plays", ...UNDER, "/bounties", "/bounties/12", "/play", "/campaigns"];
const served: Record<string, { status: number; html: string }> = {};
let server: Server;

beforeAll(async () => {
  const readFileSync = fs.readFileSync;
  vi.spyOn(fs, "readFileSync").mockImplementation(((file: fs.PathOrFileDescriptor, ...rest: unknown[]) =>
    String(file) === builtIndex ? shell : (readFileSync as unknown as (...a: unknown[]) => unknown)(file, ...rest)) as unknown as typeof fs.readFileSync);
  vi.stubEnv("NODE_ENV", "development"); // serveStatic looks in dist/public only in development
  vi.stubEnv("DATABASE_URL", "");
  const { serveStatic } = await import("./_core/vite");
  const app = express();
  serveStatic(app);
  await new Promise<void>((done) => {
    server = app.listen(0, "127.0.0.1", () => done());
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  for (const path of PATHS) {
    const res = await fetch(`${base}${path}`);
    served[path] = { status: res.status, html: await res.text() };
  }
}, 240_000);

afterAll(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await new Promise<void>((done) => server.close(() => done()));
});

const count = (html: string, needle: string) => html.split(needle).length - 1;
const title = (html: string) => /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "";

/** The content of one named meta tag, or null. Still escaped, as it is served. */
function meta(html: string, attribute: "name" | "property", key: string): string | null {
  const m = new RegExp(`<meta ${attribute}="${key}" content="([^"]*)"`).exec(html);
  return m ? m[1] : null;
}

/** The words the server put in front of the app, as an HTML-fetching crawler reads them. */
function words(html: string): string {
  return html.match(/<div id="__crawler_content__"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "";
}

/** The page's own structured data: the last node in the head, which the server writes. */
const lastNode = (html: string) => html.slice(html.lastIndexOf('<script type="application/ld+json">'), html.indexOf("</head>"));

const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** What the app's SEO component makes of a page's title (client/src/components/SEO.tsx). */
const fullTitle = (pageTitle: string) => (pageTitle.includes("ReGen Civics") ? pageTitle : `${pageTitle} | ReGen Civics`);

/** What the home page is served with, which a page with no entry of its own answers with too. */
const homeTitle = () => title(served["/"].html);
const homeDescription = () => meta(served["/"].html, "name", "description");

/** Each page, the file that draws it, and the title and description that file sets. */
const PAGES: { path: string; file: string; pageTitle: string; description: string; inFile: string }[] = [
  {
    path: "/season2",
    file: "client/src/pages/Season2.tsx",
    pageTitle: "Season Two: Show Us Your Play in the Infinite Game",
    // The opening two sentences of the page's description. Its third speaks
    // of the cooperative in the page's own words, and stays on the page.
    description:
      "Season Two selects thirteen regenerative land projects across every stage, scale, and approach. We build your models together, then launch the whole cohort, with every community project that's ready, into one shared crowdpooling campaign.",
    inFile:
      'description="Season Two selects thirteen regenerative land projects across every stage, scale, and approach. We build your models together, then launch the whole cohort, with every community project that\'s ready, into one shared crowdpooling campaign. ',
  },
  {
    path: "/season-schedule",
    file: "client/src/pages/SeasonSchedule.tsx",
    pageTitle: "Season Schedule | ReGen Civics",
    // The description the page sets while no session is ahead, which is true in every state.
    description: `The weeks of ${SEASON_SCHEDULES[ACTIVE_SEASON].name} so far, with their recordings, and the projects taking part.`,
    inFile: "`The weeks of ${config.name} so far, with their recordings, and the projects taking part.`",
  },
  {
    path: "/showcase",
    file: "client/src/pages/Showcase.tsx",
    pageTitle: "Project Showcase | ReGen Civics",
    description: "Explore the growing network of regenerative land projects and alliance organizations co-creating a sustainable future.",
    inFile: 'description="Explore the growing network of regenerative land projects and alliance organizations co-creating a sustainable future."',
  },
  {
    path: "/plays",
    file: "client/src/pages/PlaysLibrary.tsx",
    pageTitle: "Plays | ReGen Civics",
    description: "A library of plays: whole visions for how a community meets its needs, and packaged cultures from communities already running their own game.",
    inFile: 'description="A library of plays: whole visions for how a community meets its needs, and packaged cultures from communities already running their own game."',
  },
];

describe("the home page, for comparison", () => {
  it("is served with the site's general title and description", () => {
    expect(served["/"].status).toBe(200);
    expect(homeTitle()).toContain("ReGen Civics");
    expect(homeDescription()).toBeTruthy();
  });
});

describe.each(PAGES)("$path as served", ({ path, file, pageTitle, description, inFile }) => {
  const page = () => served[path].html;

  it("answers as a real page, with one title and one description", () => {
    expect(served[path].status).toBe(200);
    expect(count(page(), "<title>")).toBe(1);
    expect(count(page(), '<meta name="description"')).toBe(1);
  });

  it("has the title its own page sets, and no longer the home page's", () => {
    expect(pageFile(file)).toContain(`title="${pageTitle}"`);
    expect(unescape(title(page()))).toBe(fullTitle(pageTitle));
    expect(title(page())).not.toBe(homeTitle());
    expect(unescape(meta(page(), "property", "og:title")!)).toBe(fullTitle(pageTitle));
    expect(unescape(meta(page(), "name", "twitter:title")!)).toBe(fullTitle(pageTitle));
  });

  it("has a description in its own page's words, and no longer the home page's", () => {
    expect(pageFile(file)).toContain(inFile);
    expect(unescape(meta(page(), "name", "description")!)).toBe(description);
    expect(meta(page(), "name", "description")).not.toBe(homeDescription());
    expect(unescape(meta(page(), "property", "og:description")!)).toBe(description);
    expect(unescape(meta(page(), "name", "twitter:description")!)).toBe(description);
  });

  it("names itself as its canonical address and stays in search", () => {
    expect(page()).toContain(`<link rel="canonical" href="https://regencivics.earth${path}"`);
    expect(count(page(), 'rel="canonical"')).toBe(1);
    expect(meta(page(), "name", "robots")).toMatch(/^index, follow/);
  });
});

describe("the four titles", () => {
  it("are four different titles", () => {
    expect(new Set(PAGES.map(({ path }) => title(served[path].html))).size).toBe(4);
  });

  it("/season2 carries its own card picture, which is a file the site serves", () => {
    expect(meta(served["/season2"].html, "property", "og:image")).toBe("https://regencivics.earth/og/season2.jpg");
    expect(pageFile("client/src/pages/Season2.tsx")).toContain('image="/og/season2.jpg"');
    expect(fs.existsSync(resolve(root, "client/public/og/season2.jpg"))).toBe(true);
  });

  it("says nothing of the cooperative, a token or a count in any of them", () => {
    for (const { path } of PAGES) {
      const head = `${title(served[path].html)} ${meta(served[path].html, "name", "description")}`;
      expect(head, path).not.toMatch(/cooperative|treasury|token|swap|\binvest|\d/i);
    }
  });

  it.each(UNDER)("%s, a page under one of them, keeps the general head and does not take its parent's", (path) => {
    // Each of these sets a title of its own once it has loaded. Until it has
    // one here too it answers as it did before the four entries were added.
    expect(served[path].status).toBe(200);
    expect(title(served[path].html)).toBe(homeTitle());
    expect(meta(served[path].html, "name", "description")).toBe(homeDescription());
    expect(meta(served[path].html, "property", "og:image")).toBe(meta(served["/"].html, "property", "og:image"));
    expect(served[path].html).toContain(`<link rel="canonical" href="https://regencivics.earth${path}"`);
  });

  it("each of the four titles is carried by one page", () => {
    for (const { path } of PAGES) {
      const carriers = PATHS.filter((other) => title(served[other].html) === title(served[path].html));
      expect(carriers, path).toEqual([path]);
    }
  });

  it("an older entry still reaches the pages under it, as /bounties does", () => {
    expect(title(served["/bounties/12"].html)).toBe(title(served["/bounties"].html));
    expect(title(served["/bounties"].html)).not.toBe(homeTitle());
  });
});

describe("pages that follow the live sessions, served with no answer from the switches", () => {
  /** Any word about a session, a call, a pause, a recording or a way to follow one. */
  const ABOUT_SESSIONS =
    /\bsessions?\b|\bcalls?\b|pause|recording|follow along|tune in|upcoming|weekly|calendar|streams? live|href="(?:https:\/\/regencivics\.earth)?\/schedule|href="\/season-schedule/i;

  it.each(["/season2", "/season-schedule", "/play", "/campaigns"])("%s keeps its words and says nothing about live sessions", (path) => {
    const text = words(served[path].html);
    expect(text.length).toBeGreaterThan(200);
    expect(text).not.toMatch(ABOUT_SESSIONS);
    // The same words are there for a reader that shows only noscript.
    expect(served[path].html).toContain("<noscript>");
  });

  it("/season2 serves the sentence the page opens on", () => {
    expect(words(served["/season2"].html)).toContain("Season Two selects thirteen regenerative land projects");
  });

  it("/play keeps its own title from the route table", () => {
    expect(title(served["/play"].html)).toBe("Play the Game: ReGen Civics");
    expect(words(served["/play"].html)).toContain("five minutes or five years");
  });

  it("/showcase and /plays have a title of their own and no words yet", () => {
    for (const path of ["/showcase", "/plays"]) expect(served[path].html, path).not.toContain('id="__crawler_content__"');
  });
});

describe("/campaigns as served, with a real campaign whose name carries markup", () => {
  const page = () => served["/campaigns"].html;

  it("has the title its page sets once it has loaded, from the route table", () => {
    const pageTitle = "Land Project Campaigns | ReGen Civics Crowd Pooling";
    expect(pageFile("client/src/components/SEO.tsx")).toContain(`crowdPoolingProjects: { title: '${pageTitle}'`);
    expect(pageFile("client/src/pages/CrowdPoolingProjects.tsx")).toContain("<SEO {...pageSEO.crowdPoolingProjects} />");
    expect(title(page())).toBe(fullTitle(pageTitle));
    expect(title(page())).toBe(pageTitle);
    expect(meta(page(), "property", "og:title")).toBe(pageTitle);
    expect(count(page(), "<title>")).toBe(1);
  });

  it("is described by its list, and escapes the campaign's name once in every place the head carries it", () => {
    const expected = "1 land project campaign is open for contributions right now: Oak &amp; Ash &lt;b&gt;barn&lt;/b&gt; &quot;raising&quot;.";
    expect(meta(page(), "name", "description")).toBe(expected);
    expect(meta(page(), "property", "og:description")).toBe(expected);
    expect(meta(page(), "name", "twitter:description")).toBe(expected);
    const head = page().slice(0, page().indexOf("</head>"));
    expect(head).not.toContain("<b>barn</b>");
    expect(head).not.toMatch(/&amp;(?:amp|lt|gt|quot);/);
  });

  it("carries none of the binding crowdpooling wording beside a real campaign", () => {
    expect(meta(page(), "name", "description")).not.toMatch(/campaigns shown today|outside partners/);
    expect(words(page())).not.toMatch(/campaigns shown today|outside partners|coordinates and accounts/);
  });

  it("serves the campaign's text as text, in the words and in the structured data", () => {
    const text = words(page());
    expect(text).toContain("Oak &amp; Ash &lt;b&gt;barn&lt;/b&gt; &quot;raising&quot;</a></h3>");
    expect(text).toContain("Posts &lt; 2 m &lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(text).not.toMatch(/<b>|<script/);
    const node = lastNode(page());
    expect(node).toContain('"@type":"ItemList"');
    expect(node).toContain('"numberOfItems":1');
    // "<" is written as its JSON escape, so the text cannot close the element.
    expect(count(node, "</script>")).toBe(1);
    expect(node).toContain("\\u003c/script>\\u003cscript>alert(1)");
  });
});
