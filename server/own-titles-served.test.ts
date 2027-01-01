/**
 * Every page answers with a title and a description of its own, over real HTTP
 * through the real page handler (serveStatic in server/_core/vite.ts).
 *
 * Three questions. Does each address in the list answer with the words its own
 * page sets, read here from the page's file? Is each title carried by one page?
 * And does every route in shared/appRoutes.ts have a head, so that a route
 * added tomorrow without one fails here or takes a place on the short list
 * below with a reason?
 *
 * The built index.html is stood in for by client/index.html, and there is no
 * database: the forum's posts are given below. So it runs without a build, as
 * server/page-heads-served.test.ts does.
 */
import fs from "node:fs";
import { resolve } from "node:path";
import { get as httpGet, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { APP_ROUTE_PATTERNS, matchesAppRoute } from "../shared/appRoutes";
import { WHAT_A_BOUNTY_IS } from "../shared/bountyCopy";
import { COOKIE_NAME } from "../shared/const";
import { SEASON_DESCRIPTIONS } from "../shared/eventSeries";
import { PLAYLIST } from "../shared/hymns";
import { liveMultiplayerQuests } from "../shared/multiplayerQuests";
import { fullPageTitle, PAGE_HEADS, RECORD_HEADS, type PageHead } from "../shared/pageHeads";
import { ROUTE_REDIRECTS } from "../shared/redirects";
import { boardWeekLabel, FIRST_BOARD_WEEK, LAST_BOARD_WEEK } from "../shared/sessionBoard";
import { EPIC_QUESTS } from "../client/src/data/epicQuestsData";
import { questData } from "../client/src/data/questData";
import { seasonalQuestsData } from "../client/src/data/seasonalQuestsData";
import { pageHead } from "./lib/pageHead";
import { recordStanding } from "./lib/recordExists";

/** The forum as it is read for a post's words: two posts of one name, one of another. Any other number has none, hidden or never made. */
const POST_TITLES = vi.hoisted(() => ({ 641: "One name for two posts", 642: "One name for two posts", 700: "A post of its own name" }) as Record<number, string>);
vi.mock("./db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./db")>()),
  getForumPostSnapshot: async (id: number) =>
    POST_TITLES[id] ? { id, title: POST_TITLES[id], content: `Words of post ${id}.`, authorId: 1, categoryId: 1, createdAt: new Date(0) } : undefined,
  listForumReplies: async () => [],
  getUsersByIds: async () => ({}),
  listForumCategories: async () => [],
}));

const root = resolve(__dirname, "..");
const builtIndex = resolve(root, "dist", "public", "index.html");
const shell = fs.readFileSync(resolve(root, "client", "index.html"), "utf-8");
/** A file as one line, so a sentence that wraps in it is still found. */
const source = (file: string) => fs.readFileSync(resolve(root, file), "utf-8").replace(/\s+/g, " ");

/** The addresses the reading of 1 January 2027 found under another page's title, the forum's posts aside. */
const FOUND = [
  "/board", "/offer", "/checkin", "/sign-in", "/events/3", "/gov/create", "/recordings", "/multiplayer", "/regen-games",
  "/series/Open", "/unsubscribe", "/plays/submit", "/accessibility", "/builders-pool", "/season2/week/4", "/compare-projects",
  "/interop-sessions", "/email-preferences", "/watch/IiGZBOB8QlM", "/shape-next-session", "/plays/the-kibbutz-play",
  "/regen-community-onboarding", "/campaign-updates/unsubscribe", "/tools/submit", "/tools/gitcoin",
  "/ship/log", "/ship/map", "/ship/book", "/ship/crew", "/ship/fleet", "/ship/guide", "/ship/quest", "/ship/terms", "/ship/theme",
  "/ship/galley", "/ship/keeper", "/ship/voyage", "/ship/winter", "/ship/concierge", "/ship/inventory", "/ship/shipwright",
  "/ship/crew-list/confirm", "/ship/crew-list/unsubscribe", "/quest/saving-seeds", "/apply/status", "/apply/success", "/apply/village",
  "/community/new", "/community/chains", "/community/quests", "/community/members", "/community/c/general", "/community/seeking-team",
  "/community/decisions/stories", "/apply/alliance/status", "/bionomics/edit", "/hymn-book/we-are-the-land", "/newsletter/confirm",
];

/** One address for each route with a parameter. */
const SAMPLES: Record<string, string> = {
  "/bounties/:id": "/bounties/12",
  "/bridge/hypha/:bridgeKey": "/bridge/hypha/some-key",
  "/campaign/:id/analytics": "/campaign/12/analytics",
  "/campaign/:id/manage": "/campaign/12/manage",
  "/checkin/:token": "/checkin/some-token",
  "/community/c/:slug": "/community/c/general",
  "/community/post/:id": "/community/post/700",
  "/community/tag/:tag": "/community/tag/lesson",
  "/community/user/:id": "/community/user/12",
  "/events/:id": "/events/3",
  "/gov/:slug": "/gov/some-place",
  "/gov/:slug/backfield": "/gov/some-place/backfield",
  "/hymn-book/:slug": "/hymn-book/we-are-the-land",
  "/learn/:slug": "/learn/crowd-pooling",
  "/messages/:conversationId?": "/messages/12",
  "/plays/:slug": "/plays/the-kibbutz-play",
  "/profile/:handle": "/profile/somebody",
  "/quest/:slug": "/quest/saving-seeds",
  "/season2/week/:week": "/season2/week/4",
  "/series/:season": "/series/Open",
  "/ship/inventory/:slug": "/ship/inventory/some-kit",
  "/ship/log/:slug": "/ship/log/some-voyage",
  "/tools/:slug": "/tools/gitcoin",
  "/watch/:videoId": "/watch/IiGZBOB8QlM",
};

/** Routes with no head here, each with its reason. The redirects (shared/redirects.ts) are the only others. */
const WITHOUT_A_HEAD: Record<string, string> = {
  "/404": "The app's \"page not found\" screen, which answers 404 as an address.",
  "/up": "United Planet's home, whose head is its own (server/_core/up-crawler.ts).",
  "/blog/:slug": "The build writes each post's page with its own head (scripts/prerender-blog.mjs).",
  "/campaign/:id": "A public campaign answers a 301 to its project's page (server/lib/campaign-redirect.ts).",
  "/project/:key": "The project's words carry its own title and description (server/_core/crawler-content.ts).",
};
const isAdmin = (route: string) => route === "/admin-create" || /^\/admin(\/|$)/.test(route);

/** One screen at two addresses, or one person's own screens: the same words are the true ones. */
const SAME_SCREEN = [
  ["/checkin", "/checkin/some-token"],
  ["/email-preferences", "/preferences"],
  ["/messages", "/messages/12"],
];

/** What the title and the description of each family of records both say, and no other family's do. */
const OF_A_FAMILY: Record<string, RegExp> = {
  "/bounties/:id": /\bbounty\b/i,
  "/bridge/hypha/:bridgeKey": /\bHypha\b/,
  "/campaign/:id/analytics": /\banalytics\b|^Visits and conversions\b/,
  "/campaign/:id/manage": /^Manage a campaign$|\brun one campaign\b/,
  "/checkin/:token": /^Check in\b/i,
  "/community/c/:slug": /\btopic\b/,
  "/community/post/:id": /\bforum post\b/,
  "/community/tag/:tag": /\bDialogues by tag\b|\bcarry one tag\b/,
  "/community/user/:id": /\bmember's\b/,
  "/events/:id": /^An event:|^One event\b/,
  "/gov/:slug": /\bgovernance space\b/,
  "/gov/:slug/backfield": /^Back Field\b|^Ideas resting\b/,
  "/messages/:conversationId?": /\bmessages\b/i,
  "/plays/:slug": /\bplay\b/,
  "/profile/:handle": /\bplayer's\b/,
  "/series/:season": /\bseries\b/,
  "/ship/inventory/:slug": /^Ship's Inventory$|^A kit aboard\b/,
  "/ship/log/:slug": /\bvoyage\b/,
  "/tools/:slug": /\btool\b/,
  "/watch/:videoId": /\bvideo\b/,
};

/** Every quest with a page. */
const QUESTS: { id?: number | string; questId?: string; slug?: string; title: string }[] = [
  ...Object.values(questData).flat(), ...seasonalQuestsData, ...EPIC_QUESTS, ...liveMultiplayerQuests(),
];

const redirected = new Set(ROUTE_REDIRECTS.map((r) => r.from));
const routes = APP_ROUTE_PATTERNS.filter((route) => !redirected.has(route) && !isAdmin(route) && !(route in WITHOUT_A_HEAD));
const addressOf = (route: string) => (route.includes(":") ? SAMPLES[route] : route);

const served: Record<string, { status: number; html: string }> = {};
let server: Server;
let base = "";
/** One GET. Not fetch, which sends a Host header of its own. */
const get = (path: string, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; html: string }>((done, fail) => {
    httpGet(`${base}${path}`, { agent: false, headers }, (res) => {
      let html = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => { html += chunk; });
      res.on("end", () => done({ status: res.statusCode ?? 0, html }));
    }).on("error", fail);
  });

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
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  for (const path of new Set([...FOUND, ...routes.map(addressOf).filter(Boolean)])) served[path] = await get(path);
}, 240_000);

afterAll(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await new Promise<void>((done) => server.close(() => done()));
});

const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const title = (html: string) => unescape(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "");
const meta = (html: string, key: string) =>
  unescape(new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`).exec(html)?.[1] ?? "");

/** The file that draws a route, by client/src/App.tsx. */
const app = source("client/src/App.tsx");
function fileOf(route: string): string {
  const name = app.split(`<Route path={"${route}"}>`)[1]?.match(/^<EB>\s*<(\w+)/)?.[1];
  const file = name && new RegExp(`const ${name} = lazy\\(\\(\\) => import\\("\\./([^"]+)"\\)`).exec(app)?.[1];
  return file ? `client/src/${file}.tsx` : "client/src/App.tsx";
}

/**
 * The head of the screen a page is for: the last one its file writes out in
 * full. The ones above it belong to an early return, as a sign-in door, a
 * thank-you screen or another mode of the page does.
 */
const headIn = (file: string) =>
  source(file).split("<SEO ").slice(1).map((rest) => {
    const tag = rest.slice(0, rest.indexOf("/>"));
    return { title: /\btitle="([^"]*)"/.exec(tag)?.[1], description: /\bdescription="([^"]*)"/.exec(tag)?.[1] };
  }).filter((head) => head.title && head.description).at(-1);

/**
 * Pages whose file holds the words in another form: what the file must say.
 * For a page that sets no title, its heading and its first sentence, or for a
 * screen that only follows a link, the words it shows.
 */
const IN_OTHER_WORDS: Record<string, { file?: string; holds: string[]; setsNoTitle?: true }> = {
  "/recordings": {
    file: "client/src/components/SEO.tsx",
    holds: ["recordings: { title: 'Session recordings', description: 'Watch ReGen Civics sessions: Season 2, open sessions, and earlier SEEDS calls, with chapters you can jump to.'", "image: '/og/schedule.jpg', url: '/recordings'"],
  },
  "/messages": {
    file: "client/src/components/SEO.tsx",
    holds: ["messages: { title: 'Messages | ReGen Civics', description: 'Your messages and conversations within the ReGen Civics community.'"],
  },
  "/ship/crew-list/confirm": { holds: ['mode === "confirm" ? "Confirm your crew list spot" :', 'mode === "confirm" ? "Where the link that confirms a place on the ReGen Ship crew list leads." :'] },
  "/ship/crew-list/unsubscribe": { holds: [': "Leave the ReGen Ship crew list"}', ': "Where the link that ends ReGen Ship crew list emails leads."}'] },
  "/community/new": { holds: ["> Start a Dialogue </h1>", "> Share your ideas, questions, or experiences with the community </p>"], setsNoTitle: true },
  "/community/chains": { holds: ["> Thread Chains </h1>", "> Follow ideas from concept to experiment to result. Each chain tells a story of learning in action. </p>"], setsNoTitle: true },
  "/community/seeking-team": { holds: ["> Seeking Team </h1>", "> Projects looking for collaborators, contributors, and builders. </p>"], setsNoTitle: true },
  "/my-applications": { holds: ["> My Applications </h1>", "> Track your project applications and their status </p>"], setsNoTitle: true },
  "/notifications": { holds: ["> Notifications </h1>"], setsNoTitle: true },
  "/settings/notifications": { holds: ["> Notification settings </h1>", "> Choose how each kind of notification reaches your inbox. Everything still shows in the bell. </p>"], setsNoTitle: true },
  "/newsletter/confirm": { holds: ["Confirming your subscription..."] },
};

describe("each page's own words", () => {
  it.each(Object.entries(PAGE_HEADS))("%s: the head here is the one its page sets", (route, head) => {
    const other = IN_OTHER_WORDS[route];
    if (!other) {
      expect(headIn(fileOf(route))).toEqual({ title: head.title, description: head.description });
    } else {
      const words = source(other.file ?? fileOf(route));
      for (const held of other.holds) expect(words).toContain(held);
      if (other.setsNoTitle) expect(words).not.toMatch(/<SEO |document\.title/);
    }
    if (head.image) expect(fs.existsSync(resolve(root, "client/public", head.image.slice(1))), head.image).toBe(true);
    if (head.image && !other) expect(source(fileOf(route))).toContain(`image="${head.image}"`);
  });

  it("the site's name is added to a title by the rule the page goes by", () => {
    expect(source("client/src/components/SEO.tsx")).toContain("title.includes('ReGen Civics') ? title : `${title} | ReGen Civics`");
    expect(fullPageTitle("Sign in")).toBe("Sign in | ReGen Civics");
    expect(fullPageTitle("The ReGen Games: ReGen Civics")).toBe("The ReGen Games: ReGen Civics");
  });

  it("records the code knows: a song, a quest, a week's board and a series have the head their page sets", () => {
    expect(source(fileOf("/hymn-book/:slug"))).toContain(
      'title={`${song.title}: Hymns of the ReGeneration`} description={`Listen to ${song.title} by ${song.artist ?? "Hymns of the ReGeneration"} on ReGen Civics.`}',
    );
    for (const song of PLAYLIST) {
      expect(pageHead(`/hymn-book/${song.slug}`)).toEqual({
        title: `${song.title}: Hymns of the ReGeneration | ReGen Civics`.replace(/(ReGen Civics.*) \| ReGen Civics$/, "$1"),
        description: `Listen to ${song.title} by ${song.artist} on ReGen Civics.`,
      });
    }

    const board = source(fileOf("/season2/week/:week"));
    expect(board).toContain("const title = ep ? `Week ${week}: ${ep.title}` : `Week ${week}`;");
    expect(board).toContain("<SEO title={title} description={`The board for Season 2, ${title}. Type in your project, your pain points and the growth opportunities you see.`} />");
    for (let week = FIRST_BOARD_WEEK; week <= LAST_BOARD_WEEK; week++) {
      expect(pageHead(`/season2/week/${week}`)).toEqual({
        title: fullPageTitle(boardWeekLabel(week)),
        description: `The board for Season 2, ${boardWeekLabel(week)}. Type in your project, your pain points and the growth opportunities you see.`,
      });
    }

    const series = source(fileOf("/series/:season"));
    expect(series).toContain("title={`${season} Events | ReGen Civics`} description={description}");
    expect(series).toContain("const description = SEASON_DESCRIPTIONS[season]");
    for (const [season, description] of Object.entries(SEASON_DESCRIPTIONS)) {
      expect(pageHead(`/series/${encodeURIComponent(season)}`)).toEqual({ title: `${season} Events | ReGen Civics`, description });
    }

    // The page asks the same function the same question (client/src/data/questHead.ts).
    expect(source(fileOf("/quest/:slug"))).toContain("<SEO {...pageSEO.quest} {...ownHead} ");
    // It takes the title and the description alone: every name of a quest draws the one board, whose address is /quest.
    expect(source(fileOf("/quest/:slug"))).toContain("const { slug } = useParams<{ slug?: string }>(); const ownHead = slug ? questHead(slug, NAMED_QUESTS) : null;");
    expect(source("client/src/components/SEO.tsx")).toContain("image: '/og/quest.jpg', url: '/quest' }");
    expect(pageHead("/quest/saving-seeds")).toEqual({
      title: "Saving Seeds | ReGen Civics",
      description: "Growing plants that know us, and consciously evolving alongside the plants that nourish us.",
    });
  });

  it("every name a quest goes by has the quest's head, and a name that is no quest's has none", async () => {
    expect(QUESTS.length).toBeGreaterThan(40);
    for (const quest of QUESTS) {
      for (const name of [quest.slug, quest.questId, quest.id].filter((n) => n !== undefined)) {
        expect(await recordStanding(`/quest/${name}`)).toBe("exists");
        expect(pageHead(`/quest/${name}`)?.title, String(name)).toBe(fullPageTitle(quest.title));
      }
    }
    for (const name of ["zz-not-here", "999", "constructor"]) expect(pageHead(`/quest/${name}`), name).toBeNull();
  });
});

describe("as served", () => {
  it.each(FOUND)("%s answers 200 with its own title and description, in the tab and on a shared link's card", (path) => {
    const { status, html } = served[path];
    const head = pageHead(path) as PageHead;
    expect(status).toBe(200);
    expect(head).not.toBeNull();
    for (const key of ["og:title", "twitter:title"]) expect(meta(html, key), key).toBe(head.title);
    for (const key of ["description", "og:description", "twitter:description"]) expect(meta(html, key), key).toBe(head.description);
    expect(title(html)).toBe(head.title);
    expect(html.split("<title>")).toHaveLength(2);
    expect(title(html)).not.toBe(title(served["/"].html));
    expect(meta(html, "description")).not.toBe(meta(served["/"].html, "description"));
    expect(html).toContain(`<link rel="canonical" href="https://regencivics.earth${path}"`);
    if (head.image) expect(meta(html, "og:image")).toBe(`https://regencivics.earth${head.image}`);
  });

  it("fifty-eight addresses answer with fifty-eight titles and as many descriptions", () => {
    expect(new Set(FOUND.map((path) => title(served[path].html))).size).toBe(58);
    expect(new Set(FOUND.map((path) => meta(served[path].html, "description"))).size).toBe(58);
  });

  it("a page under the ship keeps the ship's picture, unless it names its own", () => {
    expect(meta(served["/ship/book"].html, "og:image")).toBe(meta(served["/ship"].html, "og:image"));
    expect(meta(served["/ship/galley"].html, "og:image")).toBe("https://regencivics.earth/images/ship/ship-galley-table.webp");
  });

  it("a forum post answers with its own title, so two posts of one name share it and a third does not", async () => {
    for (const id of [641, 642, 700]) {
      const { html } = await get(`/community/post/${id}`);
      expect(title(html)).toBe(`${POST_TITLES[id]} | ReGen Civics Community`);
      expect(meta(html, "description")).toBe(`Words of post ${id}.`);
    }
  });

  // Here with no database, so the head cannot come from a row. Real rows, hidden ones among them,
  // are held to an unknown route's whole answer in server/database-records-served.test.ts.
  it("with no database, two numbers of one family differ in nothing but the number", async () => {
    for (const family of ["/community/post/", "/events/", "/tools/", "/plays/", "/community/c/", "/bounties/", "/ship/log/", "/profile/"]) {
      const one = await get(`${family}8801`);
      const another = await get(`${family}8802`);
      expect(one.html.replaceAll("8801", "8802"), family).toBe(another.html);
    }
  });

  it("a name the code does not know gets no head of a record", async () => {
    for (const path of ["/quest/zz-not-here", "/hymn-book/zz-not-here", "/season2/week/99", "/watch/zz"]) {
      const made = await get(path);
      expect(made.status, path).toBe(404);
      expect(title(made.html), path).toBe(title((await get(`${path}/made-up`)).html));
    }
    // A series only an event can name: the family's title, and nothing typed into the address comes back.
    expect(title((await get("/series/zz-not-here")).html)).toBe(RECORD_HEADS["/series/:season"].title);
  });

  it("somebody signed in gets the same title and description", async () => {
    for (const path of ["/board", "/ship/galley", "/events/3", "/quest/saving-seeds"]) {
      const { html } = await get(path, { cookie: `theme=dark; ${COOKIE_NAME}=made-up` });
      expect(title(html), path).toBe(pageHead(path)?.title);
      expect(meta(html, "description"), path).toBe(pageHead(path)?.description);
    }
  });

  it("the church's host and United Planet's keep their own", async () => {
    const church = await get("/", { host: "core.regencivics.earth" });
    expect(title(church.html)).toContain("Church of the Regenerative Earth");
    // The hub's sign-in is no page of United Planet's, and the church sends it back to the hub.
    expect((await get("/sign-in", { host: "core.regencivics.earth" })).status).toBe(301);
    for (const upAddress of ["/games", "/sign-in"]) {
      const up = await get(upAddress, { host: "up.regencivics.earth" });
      expect(title(up.html), upAddress).toContain("United Planet");
      expect(title(up.html), upAddress).not.toContain("Sign in | ReGen Civics");
    }
  });
});

describe("every route has a head", () => {
  it("or a place on the short list, and the list names no route the app lacks", () => {
    for (const [route, reason] of Object.entries(WITHOUT_A_HEAD)) {
      expect(APP_ROUTE_PATTERNS, route).toContain(route);
      expect(reason.length).toBeGreaterThan(40);
    }
    expect(routes.filter((route) => route.includes(":")).sort()).toEqual(Object.keys(SAMPLES).sort());
    for (const route of [...Object.keys(PAGE_HEADS), ...Object.keys(RECORD_HEADS)]) expect(routes, route).toContain(route);
    expect(fs.readFileSync(resolve(root, "client/public/robots.txt"), "utf-8")).toContain("Disallow: /admin");
  });

  it("no two pages answer with one title, and none with the home page's", () => {
    const carriers = new Map<string, string[]>();
    for (const route of routes) {
      const path = addressOf(route);
      expect(served[path]?.status, path).toBe(200);
      const own = title(served[path].html);
      carriers.set(own, [...(carriers.get(own) ?? []), path]);
    }
    expect([...carriers.values()].filter((paths) => paths.length > 1).map((paths) => paths.sort()).sort()).toEqual(SAME_SCREEN);
  });
});

describe("what a title says", () => {
  const heads: [string, PageHead][] = [
    ...Object.entries(PAGE_HEADS),
    ...Object.entries(RECORD_HEADS),
    ...FOUND.map((path): [string, PageHead] => [path, pageHead(path)!]),
  ];

  it("is under 65 characters, three songs aside whose names are long", () => {
    const titles = [
      ...heads.map(([, head]) => head.title),
      ...PLAYLIST.map((song) => pageHead(`/hymn-book/${song.slug}`)!.title),
      ...QUESTS.map((quest) => quest.title),
      ...Array.from({ length: LAST_BOARD_WEEK - FIRST_BOARD_WEEK + 1 }, (_, i) => boardWeekLabel(FIRST_BOARD_WEEK + i)),
    ];
    const long = titles.map(fullPageTitle).filter((words) => words.length >= 65);
    expect(long.sort()).toEqual([
      "Better & Better & Better: Hymns of the ReGeneration | ReGen Civics",
      "Children of the Earth Tribe: Hymns of the ReGeneration | ReGen Civics",
      "Wasteland into Wonderland: Hymns of the ReGeneration | ReGen Civics",
    ]);
  });

  it("names its own family, and so does its description", () => {
    expect(Object.keys(OF_A_FAMILY).sort()).toEqual(Object.keys(RECORD_HEADS).sort());
    for (const [route, head] of Object.entries(RECORD_HEADS)) {
      for (const words of [head.title, head.description]) {
        expect(Object.keys(OF_A_FAMILY).filter((family) => OF_A_FAMILY[family].test(words)), `${route}: ${words}`).toEqual([route]);
      }
    }
  });

  it("has a description that holds with no session dated, no cycle settled and only example campaigns on the site", () => {
    for (const [route, { description }] of heads) {
      expect(description, route).not.toMatch(/\bthis cycle\b|\bweekly\b|whether you'll be there|\byour contribution\b/i);
    }
  });

  it("promises no live session, no open campaign and no money, and carries no number but a name's", () => {
    for (const [route, { title: words }] of heads) {
      expect(words, route).not.toMatch(/\blive\b|\bnow\b|\bupcoming\b|\bopen (?:campaign|session|now|for)|campaigns? (?:is|are) open|[€£]|\$\d|\bUSD\b|\bdollars?\b|\bfree\b/i);
      expect(words.replace("Village OS 1.0", "").replace(/^Week \d+:/, "").replace(/Part \d/, ""), route).not.toMatch(/\d/);
    }
  });

  it("says nothing of the cooperative, whose sentences are shared/fund.ts's", () => {
    for (const [route, head] of heads) expect(`${head.title} ${head.description}`, route).not.toMatch(/cooperative|treasury|letter of intent|\binvest/i);
  });

  it("carries no em dash, and neither does its description", () => {
    for (const [route, head] of heads) expect(`${head.title} ${head.description}`, route).not.toContain("\u2014");
  });

  it("a bounty's page says what a bounty is", () => {
    expect(RECORD_HEADS["/bounties/:id"].description).toBe(WHAT_A_BOUNTY_IS);
    expect(matchesAppRoute("/bounties/12")).toBe(true);
  });
});
