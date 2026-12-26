/**
 * What client/public/robots.txt lets each crawler read, by the rules crawlers
 * follow (RFC 9309).
 *
 * robots.txt holds sentences for people and rules for crawlers, and a crawler
 * reads the rules alone. So these cases ask the rules one question at a time:
 * may this agent fetch this path? The reader is in
 * server/test-fixtures/robotsTxt.ts.
 *
 * What the cases hold the file to:
 *   - Search engines, AI search and AI training crawlers read the whole site.
 *   - One group, "*", carries the rules for every crawler, and the file holds
 *     no other group. A crawler with a group of its own stops reading "*", so
 *     no crawler has one. docs/planning/LLM_DISCOVERABILITY_PLAN.md, row 2.3,
 *     and ADR-96, decision (5), set this. A second group changes that
 *     decision, so the plan row changes ahead of the file.
 *   - /api/ stays open. Pages load their data from /api/trpc and their share
 *     images from /api/og, and llms.txt sends agents to feeds under /api/. An
 *     engine that runs JavaScript needs those to see a page's words.
 *   - Pictures stay open. Pages ask for them under /img/, at the address
 *     shared/pictureAddress.ts builds, and an older address under /api/img
 *     still answers.
 *   - The closed places are the admin area, eight screens that only work
 *     signed in, and the hand-off to Google or Apple at sign-in.
 *   - No page a crawler may read goes to that hand-off by itself. A link or a
 *     button may, because a crawler presses nothing.
 *   - A screen that sends its own noindex tag stays open. An engine that may
 *     not fetch a page cannot read the tag on it.
 *   - AI training is welcome on regencivics.earth, and the file says so in its
 *     opening comment. No group carries the shared training token. The plan
 *     row says when that group is added.
 *
 * The same file answers on core.regencivics.earth, and United Planet's pages
 * answer under regencivics.earth/up as well as on their own host, so the
 * cases look at those pages too, and the welcome names regencivics.earth
 * alone. up.regencivics.earth answers a robots.txt of its own
 * (server/lib/upMachineFiles.ts), and server/upMachineFiles.test.ts holds it.
 */
import { beforeAll, describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { APP_ROUTE_PATTERNS } from "@shared/appRoutes";
import { isAdminRoute } from "@shared/bareRoutes";
import { pictureAddress, readPictureAddress } from "@shared/pictureAddress";
import { SITE_ORIGIN } from "@shared/siteContext";
import { UP_PATH_BASE, UP_ROUTE_PATTERNS } from "@shared/upRoutes";
import { CORE_PAGES } from "./_core/core-crawler";
import { unknownFacts } from "./lib/liveFacts";
import { renderHubLlms } from "./lib/llmsHub";
import {
  groupsWithGaps,
  isAllowed,
  parseRobotsTxt,
  patternMatches,
  rulesFor,
  usagePreference,
  type RobotsFile,
  type RobotsRule,
} from "./test-fixtures/robotsTxt";
import { mayHoldSignInJump, signInJumps } from "./test-fixtures/signInJumps";

const ROOT = path.resolve(__dirname, "..");
const read = (file: string): string => fs.readFileSync(path.join(ROOT, file), "utf8");

const SOURCE = read("client/public/robots.txt");
const robots = parseRobotsTxt(SOURCE);

/** The token crawlers look up for AI training (IETF draft-kelley-aipref-training-preference-signal). */
const TRAINING_TOKEN = "__usage_ai-training";

/** What the file closes, in its own order. */
const CLOSED = [
  "/admin",
  "/api/oauth/",
  "/apply/alliance/status",
  "/apply/status",
  "/apply/village",
  "/community/new",
  "/messages",
  "/my-applications",
  "/notifications",
  "/settings/notifications",
];

/**
 * A stored picture at one width, at the address pages ask for it (ADR-95). It
 * comes from the module the pages and the server both use, so the cases follow
 * if pictures ever move again.
 */
const PICTURE = pictureAddress("https://assets.regencivics.earth/uploads/7/me.jpg", 320) ?? "";

/**
 * Search engines, AI search, AI training, the name Google reads for AI
 * training, and a made-up crawler. No group names any of them, so each takes
 * the rules for every crawler.
 */
const CRAWLERS = [
  "Googlebot",
  "bingbot",
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-User",
  "PerplexityBot",
  "Google-Extended",
  "CCBot",
  "A-Crawler-Nobody-Named",
];

/** A rule as the file writes it. */
const asText = (rules: readonly RobotsRule[]): string[] =>
  rules.map((rule) => `${rule.allow ? "Allow" : "Disallow"}: ${rule.pattern}`);

/** The names each group of a file is for, group by group. */
const groupNames = (file: RobotsFile): string[][] => file.groups.map((group) => group.agents);

/** Source files under a folder, by ending, without tests. */
function sourceFiles(dir: string, endings: readonly string[]): string[] {
  const found: string[] = [];
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== "dist") found.push(...sourceFiles(file, endings));
    } else if (endings.some((ending) => entry.name.endsWith(ending)) && !/\.(test|spec)\.[a-z]+$/.test(entry.name)) {
      found.push(file);
    }
  }
  return found;
}

/** Every address an Express handler is registered for, read from the server's source. */
const serverPaths = sourceFiles("server", [".ts"]).flatMap((file) =>
  [...read(file).matchAll(/\bapp\.(?:get|post|put|patch|delete|all|use)\(\s*["'`](\/[^"'`]*)["'`]/g)].map(
    (match) => match[1],
  ),
);

/** The client's source, and every address under /api/ that it names. */
const clientSources = sourceFiles("client/src", [".ts", ".tsx", ".css"]).map((file) => ({ file, text: read(file) }));
const clientApiPaths = [
  ...new Set(
    clientSources.flatMap(({ text }) =>
      [...text.matchAll(/["'`(](\/api\/[A-Za-z0-9_./-]*)/g)].map((match) => match[1]),
    ),
  ),
].sort();

/** A real address for a route pattern: each :name becomes one path segment. */
const sample = (pattern: string): string => pattern.replace(/:[A-Za-z]+\??/g, "sample");

describe("the robots.txt reader follows RFC 9309", () => {
  it("gives a block of rules that follows another group to that group alone", () => {
    // The layout these tests keep out of the real file. The last block is
    // headed as being for every crawler. It has no User-agent line of its own,
    // so it belongs to the group above it and reaches SomeBot alone.
    const file = parseRobotsTxt(
      [
        "User-agent: *",
        "Allow: /",
        "",
        "User-agent: SomeBot",
        "Allow: /",
        "Disallow: /api/",
        "",
        "# Rules for all crawlers",
        "Disallow: /admin",
      ].join("\n"),
    );
    expect(file.groups.map((group) => group.agents)).toEqual([["*"], ["somebot"]]);
    expect(isAllowed(file, "AnotherBot", "/admin")).toBe(true);
    expect(isAllowed(file, "AnotherBot", "/api/feed.json")).toBe(true);
    expect(isAllowed(file, "SomeBot", "/admin")).toBe(false);
    expect(isAllowed(file, "SomeBot", "/api/feed.json")).toBe(false);
    expect(groupsWithGaps(file).map((group) => group.agents)).toEqual([["somebot"]]);
  });

  it("lets the longest matching pattern win, and Allow on a tie", () => {
    const file = parseRobotsTxt(
      ["User-agent: *", "Disallow: /api/", "Allow: /api/og", "Disallow: /same", "Allow: /same"].join("\n"),
    );
    expect(isAllowed(file, "AnyBot", "/api/trpc/campaigns.list")).toBe(false);
    expect(isAllowed(file, "AnyBot", "/api/og?type=forum&id=1")).toBe(true);
    expect(isAllowed(file, "AnyBot", "/same")).toBe(true);
    expect(isAllowed(file, "AnyBot", "/no-rule-names-this")).toBe(true);
  });

  it("gives a named crawler its own group and nothing from the group for every crawler", () => {
    const file = parseRobotsTxt(["User-agent: *", "Disallow: /admin", "", "User-agent: NamedBot", "Allow: /"].join("\n"));
    expect(isAllowed(file, "OtherBot", "/admin")).toBe(false);
    expect(isAllowed(file, "NamedBot", "/admin")).toBe(true);
    // Names are compared without regard to case. Paths keep theirs.
    expect(isAllowed(file, "namedbot", "/admin")).toBe(true);
    expect(isAllowed(file, "OtherBot", "/Admin")).toBe(true);
  });

  it("lets User-agent lines in a row share a group, and joins groups that name the same crawler", () => {
    const file = parseRobotsTxt(
      ["User-agent: BotA", "User-agent: BotB", "Disallow: /one", "", "User-agent: BotB", "Disallow: /two"].join("\n"),
    );
    expect(file.groups.map((group) => group.agents)).toEqual([["bota", "botb"], ["botb"]]);
    expect(isAllowed(file, "BotA", "/one")).toBe(false);
    expect(isAllowed(file, "BotA", "/two")).toBe(true);
    expect(isAllowed(file, "BotB", "/one")).toBe(false);
    expect(isAllowed(file, "BotB", "/two")).toBe(false);
  });

  it("matches a pattern from the start of the path, with * for any run of characters and $ for the end", () => {
    expect(patternMatches("/admin", "/admin")).toBe(true);
    expect(patternMatches("/admin", "/admin/users")).toBe(true);
    expect(patternMatches("/admin", "/admin-create")).toBe(true);
    expect(patternMatches("/admin", "/community/admin")).toBe(false);
    expect(patternMatches("/profile$", "/profile")).toBe(true);
    expect(patternMatches("/profile$", "/profile/someone")).toBe(false);
    expect(patternMatches("/campaign/*/manage", "/campaign/12/manage")).toBe(true);
    expect(patternMatches("/campaign/*/manage", "/campaign/12")).toBe(false);
    expect(patternMatches("/*.json$", "/api/network/games.json")).toBe(true);
    // A dot is a dot, and an empty pattern matches nothing.
    expect(patternMatches("/a.c", "/abc")).toBe(false);
    expect(patternMatches("", "/anything")).toBe(false);
  });

  it("keeps a rule ahead of any group away from every crawler, and always allows /robots.txt", () => {
    const file = parseRobotsTxt(
      [
        "Disallow: /",
        "",
        "User-agent: *   # every crawler",
        "Disallow: /   # the whole site",
        "Crawl-delay: 5",
        "Sitemap: https://example.org/sitemap.xml",
      ].join("\n"),
    );
    expect(file.strayRules).toHaveLength(1);
    expect(file.otherRecords.map((record) => record.key)).toEqual(["crawl-delay"]);
    expect(file.sitemaps).toEqual(["https://example.org/sitemap.xml"]);
    expect(isAllowed(file, "AnyBot", "/page")).toBe(false);
    expect(isAllowed(file, "AnyBot", "/robots.txt")).toBe(true);
    // A file with no group at all closes nothing.
    expect(isAllowed(parseRobotsTxt("Disallow: /"), "AnyBot", "/page")).toBe(true);
  });

  it("never lets the group for every crawler answer for a policy token", () => {
    const silent = parseRobotsTxt(["User-agent: *", "Disallow: /"].join("\n"));
    expect(usagePreference(silent, TRAINING_TOKEN, "/page")).toBe("none");
    // The example in the draft: no training, but for the press kit.
    const optedOut = parseRobotsTxt([`User-Agent: ${TRAINING_TOKEN}`, "Disallow: /", "Allow: /press-kit/"].join("\n"));
    expect(usagePreference(optedOut, TRAINING_TOKEN, "/page")).toBe("disallowed");
    expect(usagePreference(optedOut, TRAINING_TOKEN, "/press-kit/logo.png")).toBe("allowed");
    // The token's group is about use. It closes no page to a crawler.
    expect(isAllowed(optedOut, "AnyBot", "/page")).toBe(true);
  });
});

describe("the sign-in jump reader tells a click from a page acting by itself", () => {
  // server/test-fixtures/signInJumps.ts. The cases further down turn it on the
  // client's real source. These show it one small file at a time, so each of
  // its rules is seen to say no at least once.

  /** A component with these lines as its body. */
  const page = (...body: string[]): string => ["export function Page() {", ...body, "  return null;", "}"].join("\n");
  /** For each jump in the source, in file order: was it asked for? */
  const asked = (source: string): boolean[] => signInJumps("Page.tsx", source).map((jump) => jump.asked);

  it("reads a jump inside a click handler as asked for", () => {
    expect(
      asked(page("  return <button onClick={() => { window.location.href = getLoginUrl(); }}>Sign in</button>;")),
    ).toEqual([true]);
    // A handler with a name, handed to the button.
    expect(
      asked(
        page(
          "  const signIn = () => { window.location.href = getLoginUrl(); };",
          "  return <button onClick={signIn}>Sign in</button>;",
        ),
      ),
    ).toEqual([true]);
    // A handler kept through useCallback, and one that another handler calls.
    expect(
      asked(
        page(
          "  const ask = useCallback(() => { window.location.href = getLoginUrl(); }, []);",
          "  function send() { if (!user) ask(); }",
          "  return <form onSubmit={send} />;",
        ),
      ),
    ).toEqual([true]);
    // A helper written outside the component, handed to the button.
    expect(
      asked(
        [
          "function goToSignIn() {",
          "  window.location.href = getLoginUrl();",
          "}",
          "export function Page() {",
          "  return <button onClick={goToSignIn}>Sign in</button>;",
          "}",
        ].join("\n"),
      ),
    ).toEqual([true]);
    // A callback with no name inside a handler: the handler's button decides.
    expect(
      asked(
        page(
          "  const vote = () => { confirm(() => { window.location.href = getLoginUrl(); }); };",
          "  return <button onClick={vote}>Vote</button>;",
        ),
      ),
    ).toEqual([true]);
  });

  it("reads a jump inside an effect as unasked", () => {
    expect(
      asked(page("  useEffect(() => {", "    if (!user) window.location.href = getLoginUrl();", "  }, [user]);")),
    ).toEqual([false]);
    // Deeper inside the effect is still the effect.
    expect(
      asked(
        page(
          "  useLayoutEffect(() => {",
          "    const timer = setTimeout(() => { window.location.href = getLoginUrl(); }, 100);",
          "    return () => clearTimeout(timer);",
          "  }, []);",
        ),
      ),
    ).toEqual([false]);
  });

  it("reads a jump in the body of a component or a hook as unasked", () => {
    expect(
      asked(page("  if (!user) {", "    window.location.href = getLoginUrl();", "    return null;", "  }")),
    ).toEqual([false]);
    // A component kept under a name, through memo.
    expect(
      asked(
        ["export const Page = memo(() => {", "  if (!user) window.location.href = getLoginUrl();", "  return null;", "});"].join(
          "\n",
        ),
      ),
    ).toEqual([false]);
    expect(
      asked(["export function useGate() {", "  if (!user) window.location.href = getLoginUrl();", "}"].join("\n")),
    ).toEqual([false]);
  });

  it("reads a jump outside any component as unasked", () => {
    // The shape of the app's own error handling: a helper with a name, called
    // from a callback that has none. And a jump made as the file loads.
    const source = [
      "const toSignIn = () => {",
      "  window.location.href = getLoginUrl();",
      "};",
      "cache.subscribe(() => toSignIn());",
      "window.location.replace(getLoginUrl());",
      "cache.subscribe(() => { window.location.href = getLoginUrl(); });",
    ].join("\n");
    expect(signInJumps("main.ts", source)).toEqual([
      { line: 2, asked: false },
      { line: 5, asked: false },
      { line: 6, asked: false },
    ]);
  });

  it("reads a handler that an effect calls by name as unasked", () => {
    const handler = "  const signIn = () => { window.location.href = getLoginUrl(); };";
    const button = "  return <button onClick={signIn}>Sign in</button>;";
    expect(asked(page(handler, "  useEffect(() => { if (!user) signIn(); }, [user]);", button))).toEqual([false]);
    // The same when the component calls it as it draws.
    expect(asked(page(handler, "  if (!user) signIn();", button))).toEqual([false]);
    // Without that call the handler waits for its button.
    expect(asked(page(handler, button))).toEqual([true]);
  });

  it("follows a name through another name, and stops at one that calls itself", () => {
    const handler = "  const signIn = () => { window.location.href = getLoginUrl(); };";
    const check = "  const check = () => { if (!user) signIn(); };";
    expect(asked(page(handler, check, "  useEffect(() => { check(); }, []);"))).toEqual([false]);
    expect(asked(page(handler, check, "  return <button onClick={check}>Vote</button>;"))).toEqual([true]);
    expect(
      asked(
        page(
          "  const retry = () => { if (busy) retry(); else window.location.href = getLoginUrl(); };",
          "  return <button onClick={retry}>Sign in</button>;",
        ),
      ),
    ).toEqual([true]);
    // A callback with no name inside a handler goes the way the handler goes.
    expect(
      asked(
        page(
          "  const vote = () => { confirm(() => { window.location.href = getLoginUrl(); }); };",
          "  useEffect(() => { vote(); }, []);",
        ),
      ),
    ).toEqual([false]);
  });

  it("follows a name that holds a sign-in start", () => {
    // The shape of the sign-in hook: the address comes in under another name.
    const hook = [
      "export function useGate({ redirectPath = getLoginUrl() } = {}) {",
      "  useEffect(() => {",
      "    window.location.href = redirectPath;",
      "  }, [redirectPath]);",
      "}",
    ].join("\n");
    expect(signInJumps("useGate.ts", hook)).toEqual([{ line: 3, asked: false }]);
    expect(
      asked(
        page(
          "  const start = getGoogleLoginUrl();",
          "  return <button onClick={() => { window.location.href = start; }}>Sign in</button>;",
        ),
      ),
    ).toEqual([true]);
  });

  it("sees the other ways code changes the address, and the address written out", () => {
    expect(
      asked(
        page(
          "  useEffect(() => {",
          "    window.location.assign(getAppleLoginUrl());",
          '    location.replace("/api/oauth/google");',
          "    window.open(getLoginUrl(returnTo));",
          "    document.location = getGoogleLoginUrl(returnTo);",
          "  }, []);",
        ),
      ),
    ).toEqual([false, false, false, false]);
  });

  it("leaves alone a link to sign-in and a jump to anywhere else", () => {
    expect(
      asked(
        page(
          "  useEffect(() => {",
          '    window.location.href = "/community";',
          '    navigate("/sign-in");',
          "    if (window.location.href === getLoginUrl()) return;",
          "  }, []);",
          "  return <a href={getLoginUrl()}>Sign in</a>;",
        ),
      ),
    ).toEqual([]);
  });

  it("skips a file that names neither a builder nor the address", () => {
    expect(mayHoldSignInJump('window.location.href = "/community";')).toBe(false);
    expect(mayHoldSignInJump("window.location.href = getLoginUrl();")).toBe(true);
    expect(mayHoldSignInJump('<a href="/api/oauth/github/link">Link GitHub</a>')).toBe(true);
  });
});

describe("client/public/robots.txt: its one group", () => {
  it("is plain text a crawler of any age can read", () => {
    // Letters, digits, punctuation, spaces and line ends. No byte order mark,
    // no tabs, no curly quotes and no long dashes.
    const odd = [...SOURCE].filter((character) => {
      const code = character.charCodeAt(0);
      return !(code === 10 || code === 13 || (code >= 32 && code <= 126));
    });
    expect(odd).toEqual([]);
  });

  it("has one group, for every crawler, and no second one", () => {
    // docs/planning/LLM_DISCOVERABILITY_PLAN.md, row 2.3, and ADR-96, decision
    // (5), set one group for every agent. A second group is a change to that
    // decision, whether it names a crawler or the shared training token. So
    // the plan row changes first, and this case follows it.
    expect(groupNames(robots)).toEqual([["*"]]);
    // Each form a second group could take, added to the real file. The reader
    // reports every one, so the comparison above fails on it.
    const withMore = (...lines: string[]): string[][] => groupNames(parseRobotsTxt([SOURCE, ...lines].join("\n")));
    expect(withMore("User-agent: GPTBot", "Allow: /")).toEqual([["*"], ["gptbot"]]);
    expect(withMore(`User-agent: ${TRAINING_TOKEN}`, "Allow: /")).toEqual([["*"], [TRAINING_TOKEN]]);
    expect(withMore("User-agent: *", "Disallow: /fund")).toEqual([["*"], ["*"]]);
    // A crawler's name added to the one group shows up as well.
    const shared = SOURCE.replace("User-agent: *", "User-agent: *\nUser-agent: GPTBot");
    expect(groupNames(parseRobotsTxt(shared))).toEqual([["*", "gptbot"]]);
  });

  it("keeps every rule inside its group, with no block set apart from its User-agent line", () => {
    expect(robots.strayRules).toEqual([]);
    expect(groupsWithGaps(robots)).toEqual([]);
  });

  it("closes ten places to every crawler and opens the rest of the site", () => {
    // The closed places come first and "Allow: /" last. A crawler that follows
    // RFC 9309 takes the longest match wherever it stands. An older one takes
    // the first rule that matches, and with "Allow: /" on top it would never
    // reach a Disallow line.
    const rules = rulesFor(robots, "*") ?? [];
    expect(asText(rules)).toEqual([...CLOSED.map((pattern) => `Disallow: ${pattern}`), "Allow: /"]);
  });

  it("writes each closed place on one Disallow line, and no other Disallow line", () => {
    const written = SOURCE.split("\n").filter((line) => /^\s*disallow\s*:/i.test(line));
    expect(written).toHaveLength(CLOSED.length);
  });

  it("asks for nothing but Allow, Disallow and the sitemap", () => {
    // No Crawl-delay: it slows the crawlers that honour it, and the site wants
    // to be read.
    expect(robots.otherRecords).toEqual([]);
  });

  it("writes every pattern in plain characters, with no wildcard", () => {
    // The reader compares paths as written. That is exact for patterns like
    // these, and a pattern with * or $ would need its own cases here.
    for (const group of robots.groups) {
      for (const rule of group.rules) expect(rule.pattern, `line ${rule.line}`).toMatch(/^\/[A-Za-z0-9/_.-]*$/);
    }
  });
});

describe("client/public/robots.txt: what each crawler may read", () => {
  const OPEN = [
    "/",
    "/fund",
    "/learn",
    "/learn/crowd-pooling",
    "/blog/the-regen-ship",
    "/community",
    "/community/members",
    "/community/post/1",
    // A forum category or a tag may have a name that starts with "new". Both
    // live one level further down, where the rule for the new-post form does
    // not reach.
    "/community/c/new-growers",
    "/community/tag/new-moon",
    "/project/example-project",
    "/profile",
    "/profile/someone",
    "/campaigns",
    // The two forms to apply, and the page a sent application lands on. The
    // closed status screens and the Village profile sit beside them, and no
    // rule for those reaches these.
    "/apply",
    "/apply/alliance",
    "/apply/success",
    // Data, images and share images that pages load, with and without a query.
    "/api/trpc/campaigns.list",
    "/api/trpc/auth.me,forum.listCategories?batch=1",
    "/api/og",
    "/api/og?type=forum&id=1",
    "/api/og?type=project&key=example-project",
    PICTURE,
    "/api/img/x",
    "/api/img?url=https%3A%2F%2Fassets.regencivics.earth%2Fx.webp&w=640",
    "/api/up/fonts/averta-regular-latin.woff2",
    "/api/ship/basemap.pmtiles",
    // The public feeds, the data contract's version, and the files written for
    // machines. /llms-full.txt answers with a redirect to /llms.txt.
    "/api/federation/projects.json",
    "/api/network/games.json",
    "/api/trpc/meta.contract",
    "/llms.txt",
    "/llms-full.txt",
    "/sitemap.xml",
    "/feed.xml",
    "/robots.txt",
  ];
  const SHUT = [
    "/admin",
    "/admin/users",
    "/admin/applications",
    "/admin-create",
    "/apply/alliance/status",
    "/apply/status",
    "/apply/status?utm_source=email&utm_medium=transactional&utm_campaign=vote-invite",
    "/apply/village",
    "/apply/village?a=7",
    "/community/new",
    "/community/new?category=3",
    "/messages",
    "/messages/12",
    "/messages?userId=5",
    "/my-applications",
    "/notifications",
    "/settings/notifications",
    "/api/oauth/google",
    "/api/oauth/google?returnTo=%2Fglossary",
    "/api/oauth/google/callback",
    "/api/oauth/apple",
  ];

  it.each(CRAWLERS)("%s may read the pages, their data, their images and the feeds", (agent) => {
    for (const address of OPEN) expect(isAllowed(robots, agent, address), `${agent} ${address}`).toBe(true);
  });

  it.each(CRAWLERS)("%s is asked to stay out of the closed places", (agent) => {
    for (const address of SHUT) expect(isAllowed(robots, agent, address), `${agent} ${address}`).toBe(false);
  });

  it("counts a real picture address among the open ones", () => {
    // Pages ask for a picture at the address shared/pictureAddress.ts builds,
    // and the server reads that address back with the same module. The older
    // address, /api/img?url=..., still answers and stays in the list too.
    expect(readPictureAddress(PICTURE)).toEqual({ key: "uploads/7/me.jpg", width: 320 });
    expect(OPEN).toContain(PICTURE);
    expect(serverPaths).toContain("/api/img");
  });

  it("gives a crawler that takes the first matching rule the same answers", () => {
    // RFC 9309 says the longest match wins. A reader older than it goes down
    // the group and stops at the first rule that matches. The file is written
    // so both kinds arrive at one answer.
    const firstMatch = (rules: readonly RobotsRule[], address: string): boolean => {
      const rule = rules.find((candidate) => patternMatches(candidate.pattern, address));
      return rule === undefined ? true : rule.allow;
    };
    for (const agent of ["*", ...CRAWLERS]) {
      const rules = rulesFor(robots, agent) ?? [];
      expect(rules.length, agent).toBeGreaterThan(1);
      for (const address of [...OPEN, ...SHUT]) {
        expect(firstMatch(rules, address), `${agent} ${address}`).toBe(isAllowed(robots, agent, address));
      }
    }
    // And the order is what does it: with "Allow: /" on top, such a reader
    // would be let into the admin area.
    const allowFirst: RobotsRule[] = [
      { allow: true, pattern: "/", line: 1 },
      { allow: false, pattern: "/admin", line: 2 },
    ];
    expect(firstMatch(allowFirst, "/admin")).toBe(true);
  });

  it("leaves open every address under /api/ that llms.txt sends agents to, and the server answers each", () => {
    // The server writes llms.txt when it is asked (server/lib/llmsHub.ts), and
    // the addresses it lists under /api/ are the same in every state of the
    // file, so the file with nothing read stands for all of them.
    const text = renderHubLlms(unknownFacts(), new Date("2026-12-23T12:00:00Z"));
    const feeds = [...text.matchAll(/https:\/\/regencivics\.earth(\/api\/[^\s)]+)/g)].map((match) => match[1]);
    expect(feeds).toEqual(expect.arrayContaining(["/api/network/games.json", "/api/trpc/meta.contract"]));
    for (const feed of feeds) {
      // A tRPC query is answered by the router mounted at /api/trpc, and
      // shared/machinePages.test.ts holds the procedure to that router.
      expect(serverPaths, feed).toContain(feed.startsWith("/api/trpc/") ? "/api/trpc" : feed);
      for (const agent of CRAWLERS) expect(isAllowed(robots, agent, feed), `${agent} ${feed}`).toBe(true);
    }
  });

  it("closes no page the sitemap lists", () => {
    // The sitemap's fixed pages, read from the handler that writes it.
    const listed = [...read("server/_core/index.ts").matchAll(/\{ loc: '([^']+)'/g)].map((match) => match[1]);
    expect(listed.length).toBeGreaterThanOrEqual(30);
    expect(listed).toContain("/community/members");
    for (const address of listed) expect(isAllowed(robots, "Googlebot", address), address).toBe(true);
  });
});

describe("client/public/robots.txt: nothing a page loads is closed", () => {
  it("finds the addresses the client names under /api/", () => {
    // Guard the guard: a pattern that stopped matching would leave the next
    // case with nothing to look at. These are what a page asks for as it
    // draws: its data, its share image, the network page's feed, and the
    // page-view note.
    for (const address of [
      "/api/trpc",
      "/api/og",
      "/api/network/games.json",
      "/api/analytics/collect",
    ]) {
      expect(clientApiPaths).toContain(address);
    }
  });

  it("closes none of them but the hand-off to Google, Apple and GitHub at sign-in", () => {
    const closed = clientApiPaths.filter((address) => !isAllowed(robots, "Googlebot", address));
    expect(closed).toEqual(["/api/oauth/apple", "/api/oauth/github/link", "/api/oauth/google"]);
  });

  it("is a hand-off the client only links to or goes to, and never loads into a page", () => {
    // A sign-in start answers with a redirect to another company's sign-in
    // page. The client reaches it by a link or by changing the address. A
    // fetch, an image, a frame or a stylesheet that asked for one would be a
    // page needing it to draw, and the Disallow line would then be wrong.
    //
    // Changing the address is a question of its own: which code does it
    // without a click. The next block of cases answers it file by file.
    const loads =
      /(?:\bfetch\(|\bEventSource\(|\bsendBeacon\(|\bsrc=\{?|\burl\()\s*(?:["'`]\/api\/oauth|get(?:Google|Apple)?LoginUrl\()/;
    expect(clientSources.filter(({ text }) => loads.test(text)).map(({ file }) => file)).toEqual([]);
    // And the pattern can see one: this is the line it would catch.
    expect(loads.test('const res = await fetch("/api/oauth/google");')).toBe(true);
    expect(loads.test("<img src={getLoginUrl()} />")).toBe(true);
  });
});

describe("client/public/robots.txt: no page a crawler may read goes to the sign-in hand-off by itself", () => {
  // Most of the client's ways to sign in wait for a click, and a crawler
  // presses nothing. Three files go there unasked. Each has a case below that
  // says why a crawler reading the pages it is allowed never meets it.
  const HOOK = "client/src/_core/hooks/useAuth.ts";
  const ENTRY = "client/src/main.tsx";
  const NEW_POST_FORM = "client/src/pages/CommunityNewPost.tsx";

  type Found = { file: string; line: number; asked: boolean };
  let found: Found[] | null = null;
  /** Every jump to a sign-in start in the client's source, read once. */
  const jumps = (): Found[] => {
    if (found !== null) return found;
    const all: Found[] = clientSources
      .filter(({ file, text }) => /\.tsx?$/.test(file) && mayHoldSignInJump(text))
      .flatMap(({ file, text }) => signInJumps(file, text).map((jump) => ({ file, ...jump })));
    found = all;
    return all;
  };
  const filesThatJump = (asked: boolean): string[] =>
    [...new Set(jumps().filter((jump) => jump.asked === asked).map((jump) => jump.file))].sort();

  // Parsing takes a few seconds on a busy machine, so it happens once, ahead
  // of the cases, with room to spare.
  beforeAll(() => {
    jumps();
  }, 60_000);

  it("finds the client's jumps, most of them behind a click", () => {
    // Guard the guard: a reader that stopped seeing jumps would leave the next
    // case comparing a list with nothing.
    expect(jumps().length).toBeGreaterThanOrEqual(10);
    expect(filesThatJump(true).length).toBeGreaterThanOrEqual(5);
  });

  it("goes there without a click from three files and no others", () => {
    // A page that gains a jump of its own shows up here. Make the jump wait
    // for a click. Or, for a screen with nothing to show a signed-out reader,
    // close its address in robots.txt and give it a case like the ones below.
    expect(filesThatJump(false)).toEqual([HOOK, ENTRY, NEW_POST_FORM]);
  });

  it("main.tsx goes only after the server has refused a sign-in-only read", () => {
    // server/private-queries.test.ts keeps those reads off the pages a
    // signed-out visitor opens, so no crawler sets this off.
    expect(read(ENTRY)).toMatch(/if \(!isUnauthorized\) return;[\s\S]*?window\.location\.href = getLoginUrl\(/);
    expect(fs.existsSync(path.join(ROOT, "server/private-queries.test.ts"))).toBe(true);
  });

  it("the new-post form goes as soon as a signed-out visitor opens it, and its address is closed", () => {
    // The form shows a signed-out reader nothing, so robots.txt closes the one
    // address that draws it.
    const app = read("client/src/App.tsx");
    const routes = [...app.matchAll(/<Route path=\{"([^"]+)"\}>[^\n]*<CommunityNewPost\b/g)].map((match) => match[1]);
    expect(routes).toEqual(["/community/new"]);
    const drawnBy = clientSources.filter(({ text }) => /<CommunityNewPost\b/.test(text)).map(({ file }) => file);
    expect(drawnBy).toEqual(["client/src/App.tsx"]);
    for (const agent of CRAWLERS) expect(isAllowed(robots, agent, "/community/new"), agent).toBe(false);
  });

  it("the sign-in hook goes only for a page that asks it to, and no page asks", () => {
    const hook = read(HOOK);
    expect(hook).toContain("redirectOnUnauthenticated = false");
    expect(hook).toContain("if (!redirectOnUnauthenticated) return;");
    const askers = clientSources
      .filter(({ file, text }) => file !== HOOK && text.includes("redirectOnUnauthenticated"))
      .map(({ file }) => file);
    expect(askers).toEqual([]);
  });

  it("calls the sign-in builders by their own names, where the reader can see them", () => {
    // The reader knows a sign-in start by the builder's name. A builder
    // imported under another name, or handed on without being called, would
    // pass it unseen.
    const withoutImports = (text: string): string => text.replace(/import\s[^;]*?from\s*["'][^"']+["'];?/g, "");
    const unseen = clientSources
      .filter(({ file }) => file !== "client/src/const.ts")
      .filter(
        ({ text }) =>
          /LoginUrl\s+as\s/.test(text) || /\bget(?:Google|Apple)?LoginUrl\b(?!\s*\()/.test(withoutImports(text)),
      )
      .map(({ file }) => file);
    expect(unseen).toEqual([]);
  });
});

describe("client/public/robots.txt: every closed path is a real place", () => {
  it("reads the server's handlers from its source", () => {
    expect(serverPaths.length).toBeGreaterThan(50);
    expect(serverPaths).toContain("/api/oauth/google");
  });

  it.each(CLOSED)("%s is a page of the app or an address the server answers", (pattern) => {
    const inside = pattern.endsWith("/") ? pattern : `${pattern}/`;
    const known = [...APP_ROUTE_PATTERNS, ...serverPaths];
    expect(known.some((address) => address === pattern || address.startsWith(inside))).toBe(true);
  });
});

describe("client/public/robots.txt: it closes the admin area and eight member screens, and no other page", () => {
  // The admin area, by the app's own rule.
  const isAdminPage = isAdminRoute;
  // Screens for a person's own messages, applications, notifications and
  // settings, a land project's Village profile, and the form for a new forum
  // post. None holds words for anyone else. A signed-out visitor gets a line
  // asking them to sign in (messages, the list of applications, the status of
  // a land project application and of an Alliance Partner application, and
  // the Village profile, under its heading and two lines on what the page is
  // for), or is sent to the home page (notifications and their settings), or
  // is sent straight to sign-in (the new-post form).
  //
  // Nine patterns for eight screens: the messages screen has two.
  const MEMBER_SCREENS = [
    "/apply/alliance/status",
    "/apply/status",
    "/apply/village",
    "/community/new",
    "/messages",
    "/messages/:conversationId?",
    "/my-applications",
    "/notifications",
    "/settings/notifications",
  ];

  it("draws the admin area where the app draws it", () => {
    // One rule for the app and for this test. If the app stops using it, look at the Disallow lines again.
    expect(read("client/src/App.tsx")).toMatch(/import \{[^}]*\bisAdminRoute\b[^}]*\} from "@shared\/bareRoutes";/);
    expect(read("client/src/App.tsx")).toMatch(/= isAdminRoute\(location\)/);
    expect(["/admin", "/admin/funding", "/admin-create", "/administration", "/"].map(isAdminPage)).toEqual([true, true, true, false, false]);
  });

  it("closes every admin page and the member screens, and nothing else the app routes", () => {
    const closed = APP_ROUTE_PATTERNS.filter((pattern) => !isAllowed(robots, "Googlebot", sample(pattern)));
    const meant = APP_ROUTE_PATTERNS.filter((pattern) => isAdminPage(pattern) || MEMBER_SCREENS.includes(pattern));
    expect(meant.filter(isAdminPage).length).toBeGreaterThanOrEqual(10);
    expect(meant.filter((pattern) => !isAdminPage(pattern))).toHaveLength(MEMBER_SCREENS.length);
    expect(closed).toEqual(meant);
  });

  it("closes no United Planet page, under /up or at its own path", () => {
    // Under regencivics.earth/up these pages answer beside the hub's, where
    // this file is the one a crawler reads. Each path is asked without the
    // prefix too, so no rule written for a hub page catches one by its name.
    for (const pattern of UP_ROUTE_PATTERNS) {
      const address = sample(pattern);
      expect(isAllowed(robots, "Googlebot", address), address).toBe(true);
      const underUp = UP_PATH_BASE + (address === "/" ? "" : address);
      expect(isAllowed(robots, "Googlebot", underUp), underUp).toBe(true);
    }
  });

  it("closes no page of the church's site", () => {
    const pages = Object.keys(CORE_PAGES);
    expect(pages.length).toBeGreaterThanOrEqual(5);
    for (const address of pages) expect(isAllowed(robots, "Googlebot", address), address).toBe(true);
  });
});

describe("client/public/robots.txt: a screen that sends its own noindex tag stays open", () => {
  // Each of these pages sets <meta name="robots" content="noindex, nofollow">
  // through the SEO component once the app runs. An engine has to fetch the
  // page to read that, so none of them is closed.
  const NOINDEX_SCREENS: Array<[string, string]> = [
    ["client/src/pages/SignIn.tsx", "/sign-in"],
    ["client/src/pages/EmailPreferences.tsx", "/preferences"],
    ["client/src/pages/EmailPreferences.tsx", "/email-preferences"],
    ["client/src/pages/OfferStatus.tsx", "/offer"],
    ["client/src/pages/ApplySuccess.tsx", "/apply/success"],
    ["client/src/pages/CampaignUpdatesUnsubscribe.tsx", "/campaign-updates/unsubscribe"],
    ["client/src/pages/VillageOsHost.tsx", "/village-os/host"],
  ];

  it("sets the tag from the SEO component's noIndex", () => {
    expect(read("client/src/components/SEO.tsx")).toContain("noIndex ? 'noindex, nofollow'");
  });

  it.each(NOINDEX_SCREENS)("%s sends noindex, so %s can be fetched", (file, address) => {
    expect(read(file)).toMatch(/<SEO\b[^>]*\bnoIndex\b/);
    expect(APP_ROUTE_PATTERNS).toContain(address);
    for (const agent of CRAWLERS) expect(isAllowed(robots, agent, address), `${agent} ${address}`).toBe(true);
  });

  it("keeps /admin closed, because its tag is only sent to an admin who has signed in", () => {
    // The dashboard sets noindex too, but it mounts behind the admin gate, so
    // no crawler ever receives the tag and the Disallow line is what holds.
    expect(read("client/src/App.tsx")).toMatch(/path=\{"\/admin"\}>[^\n]*<AdminLocked><Admin \/><\/AdminLocked>/);
    for (const agent of CRAWLERS) expect(isAllowed(robots, agent, "/admin"), agent).toBe(false);
  });
});

describe("client/public/robots.txt: AI training", () => {
  /** The file's comment lines, joined into one run of words. */
  const comments = SOURCE.split("\n")
    .filter((line) => line.startsWith("#"))
    .map((line) => line.slice(1).trim())
    .join(" ");
  /** regencivics.earth, from the address the whole site shares. */
  const SITE_HOST = new URL(SITE_ORIGIN).host;

  it("says in its own words that AI training crawlers are welcome", () => {
    expect(comments).toMatch(/search engines[^.]*welcome/i);
    expect(comments).toMatch(/AI training[^.]*welcome/i);
  });

  it("says the welcome for regencivics.earth by name, and names no other host", () => {
    // core.regencivics.earth serves this same file, and United Planet's pages
    // answer under regencivics.earth/up beside the hub's. The welcome is
    // regencivics.earth's own, so the sentence names that host, and no line
    // of the file names either of the other two.
    expect(SITE_HOST).toBe("regencivics.earth");
    expect(comments).toContain(`AI training crawlers are all welcome on ${SITE_HOST}.`);
    const hosts = [...SOURCE.matchAll(/[A-Za-z0-9.-]*regencivics\.earth/g)].map((match) => match[0]);
    expect(hosts.length).toBeGreaterThanOrEqual(3);
    expect([...new Set(hosts)]).toEqual([SITE_HOST]);
  });

  it("carries no group for the shared training token, so the comment is where the welcome is said", () => {
    // No group names the token, and the reader in
    // server/test-fixtures/robotsTxt.ts finds the file silent on training:
    // "Allow: /" under "*" speaks of fetching a page. Plan row 2.3 says when
    // the token's own group is added.
    expect(robots.groups.filter((group) => group.agents.includes(TRAINING_TOKEN))).toEqual([]);
    for (const address of ["/", "/fund", "/learn/crowd-pooling", "/community/post/1", "/admin"]) {
      expect(usagePreference(robots, TRAINING_TOKEN, address), address).toBe("none");
    }
  });

  it("gives Google-Extended, the name Google reads for AI training, the rules for every crawler", () => {
    expect(robots.groups.filter((group) => group.agents.includes("google-extended"))).toEqual([]);
    expect(rulesFor(robots, "Google-Extended")).toEqual(rulesFor(robots, "*"));
    expect(isAllowed(robots, "Google-Extended", "/")).toBe(true);
    expect(isAllowed(robots, "Google-Extended", "/learn/crowd-pooling")).toBe(true);
    expect(isAllowed(robots, "Google-Extended", "/admin")).toBe(false);
  });

  it("names no crawler in a group of its own", () => {
    // Every crawler takes the "*" group. A group for one of them would cut it
    // off from the rules everyone else follows.
    const named = robots.groups.flatMap((group) => group.agents);
    for (const crawler of CRAWLERS) expect(named, crawler).not.toContain(crawler.toLowerCase());
  });
});

describe("client/public/robots.txt: the sitemap line", () => {
  it("names one sitemap, on the site's own address", () => {
    expect(robots.sitemaps).toEqual([`${SITE_ORIGIN}/sitemap.xml`]);
    expect(new URL(robots.sitemaps[0]).origin).toBe(SITE_ORIGIN);
  });

  it("names an address the server answers and no crawler is kept from", () => {
    expect(serverPaths).toContain("/sitemap.xml");
    for (const agent of CRAWLERS) expect(isAllowed(robots, agent, "/sitemap.xml"), agent).toBe(true);
  });
});
