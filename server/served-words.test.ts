/**
 * The words served in place of a page say what the page says.
 *
 * The page is the source. server/_core/crawler-content.ts serves words to a
 * reader without JavaScript, and until 2026-12-31 twenty-two of its entries
 * had fallen behind their pages: a retired path on /connect, a status no
 * agreement has on /community/guidelines, tools the library does not hold.
 *
 * Three things keep them together now:
 *   - a sentence both sides can import is imported (the cases on shared words);
 *   - a sentence copied from a page stands in server/_core/page-quotes.ts with
 *     its file, and the cases here read that file;
 *   - the sentences that were taken out are named here, and stay out.
 *
 * The lists built from rows are in server/crawler-lists.test.ts. This file
 * asks with no database, which is how every fixed entry is served.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { blogPosts } from "../client/src/data/blogPosts";
import { pageCopy } from "../client/src/data/pageCopy";
import { APPLICATIONS_HEADLINE } from "../shared/applicationWindow";
import { QUESTS_MEANWHILE } from "../shared/bountyCopy";
import { CONNECT_CARDS } from "../shared/connectPaths";
import { CROWDPOOLING_WORDING } from "../shared/crowdpoolCopy";
import { TIER_MEANING } from "../shared/evolutionWords";
import { COOP } from "../shared/fund";
import { GLOSSARY_TERMS } from "../shared/glossaryTerms";
import { LEARN_ARTICLES } from "../shared/learnContent";
import { PAGE_DESCRIPTIONS } from "../shared/machinePages";
import { escapeHtml, resolveCrawlerContent, type CrawlerContent } from "./_core/crawler-content";
import { PAGE_WORDS, type PageQuote } from "./_core/page-quotes";

const read = (rel: string) => readFileSync(resolve(__dirname, "..", rel), "utf8");

const oneLine = (source: string) => source.replace(/\{"\s*"\}/g, " ").replace(/&apos;/g, "'").replace(/\s+/g, " ");
/**
 * A page's file with no line break in the middle of a sentence, read twice: as
 * it is, for a sentence handed to a component as text, and without its tags,
 * for a sentence with a link or a coloured word in it.
 */
const readings = (source: string) => [oneLine(source), oneLine(source.replace(/<\/?[A-Za-z][^<>]*>/g, ""))];
const page = (file: string) => readings(read(`client/src/${file}`)).join("\n");

/** The source without what no visitor sees on the page: comments, and the head its SEO tag sets. */
const shown = (source: string) =>
  source
    .replace(/<SEO\b[\s\S]*?\/>/g, "")
    .replace(/(^|[\s{(,;])\/\*[\s\S]*?\*\//g, "$1")
    .replace(/(^|\s)\/\/.*$/gm, "$1");
/** How often a page shows a sentence. Twice would let one of them move on while the other holds the test. */
const timesShown = (source: string, sentence: string) => Math.max(...readings(shown(source)).map((reading) => reading.split(sentence).length - 1));

/** The off-screen copy of the words: what an HTML-fetching crawler reads. */
const words = (c: CrawlerContent | null) => c?.bodyHtml.match(/<div id="__crawler_content__"[^>]*>([\s\S]*)<\/div>/)?.[1] ?? "";

/** Every address this file speaks of. */
const ADDRESSES = [
  "/", "/game", "/quest", "/governance", "/assembly", "/tokenomics", "/bionomics", "/glossary", "/land", "/apply", "/team", "/tools",
  "/heal-the-land", "/ally", "/marketplace", "/custom-games", "/calculator", "/community", "/connect", "/ship", "/ship/terms",
] as const;
type Address = (typeof ADDRESSES)[number];
const served = {} as Record<Address, CrawlerContent | null>;
const text = (at: Address) => words(served[at]);

beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", "");
  for (const at of ADDRESSES) served[at] = await resolveCrawlerContent(at);
}, 120_000);
afterAll(() => {
  vi.unstubAllEnvs();
});

const QUOTES = Object.entries(PAGE_WORDS).flatMap(([at, quotes]) =>
  Object.entries(quotes as Record<string, PageQuote>).map(([name, quote]) => [at as Address, name, quote] as const),
);

describe("sentences copied from a page", () => {
  it("finds them, so the cases below have something to read", () => {
    expect(QUOTES.length).toBeGreaterThanOrEqual(25);
    for (const at of Object.keys(PAGE_WORDS)) expect(ADDRESSES, at).toContain(at);
  });

  it.each(QUOTES)("%s %s: still stands on its page, and is served whole", (at, _name, quote) => {
    // Said in one line: the whole file in a failure message helps nobody.
    expect(timesShown(read(`client/src/${quote.file}`), quote.text), `times client/src/${quote.file} shows: ${quote.text}`).toBe(1);
    expect(text(at)).toContain(escapeHtml(quote.text));
  });

  it("the reading of a page's file would miss a sentence that is not there, or has one word changed", () => {
    for (const [, , quote] of QUOTES) expect(timesShown(read(`client/src/${quote.file}`), quote.text.replace(/\w+/, "Somebody")), quote.text).toBe(0);
  });

  it("the reading leaves out the page's head and its comments, and counts a sentence that stands twice", () => {
    const said = "A tool we use.";
    const head = `<SEO title="Tools" description="${said}" url="/tools" />`;
    expect(timesShown(`${head}<p>${said}</p>`, said)).toBe(1);
    expect(timesShown(`${head}<p>Every tool.</p>`, said)).toBe(0);
    for (const comment of [`{/* <p>${said}</p> */}`, `/** ${said} */`, `  // ${said}`]) expect(timesShown(`<p>Every tool.</p>\n${comment}\n`, said), comment).toBe(0);
    expect(timesShown(`<p>${said}</p><p>${said}</p>`, said)).toBe(2);
    // An address and a file pattern are not comments.
    expect(timesShown(`<a href="https://a.b/">x</a><input accept="image/*" /><p>${said}</p>{/* end */}`, said)).toBe(1);
  });
});

describe("sentences both sides import", () => {
  it("/glossary: the page and the served words read one list of terms", () => {
    const source = read("client/src/pages/Glossary.tsx");
    expect(source).toMatch(/import \{ GLOSSARY_TERMS, type GlossaryEntry \} from "@shared\/glossaryTerms";/);
    expect(source).toContain("[...GLOSSARY_TERMS]");
    expect(source).not.toMatch(/definition: "/);
    const node = served["/glossary"]!.jsonld as { hasDefinedTerm: { name: string; description: string }[] };
    const onThePage = node.hasDefinedTerm.filter((t) => GLOSSARY_TERMS.some((e) => e.term === t.name));
    expect(onThePage.map((t) => t.name)).toEqual([
      "ReGenerative Renaissance", "Infinite Game", "Ecovillage", "Bioregion", "HEIST Framework", "9 Forms of Capital", "Health Capital", "Crowd-Pooling", "Quest", "Hypha DAO", "Base Blockchain",
    ]);
    // Which blockchain the Game's governance runs on is said here.
    expect(text("/glossary")).toContain("Built on the Base blockchain (Coinbase L2).");
    for (const t of node.hasDefinedTerm) {
      const entry = GLOSSARY_TERMS.find((e) => e.term === t.name);
      if (entry) expect(t.description, t.name).toBe(entry.definition);
      // The words and the structured data define each term the same way.
      expect(text("/glossary"), t.name).toContain(`<p><strong>${escapeHtml(t.name)}:</strong> ${escapeHtml(t.description)}`);
    }
    // The three that are not on the page are not near-copies of one that is.
    expect(node.hasDefinedTerm.filter((t) => !onThePage.includes(t)).map((t) => t.name)).toEqual([
      "Intentional community", "Regenerative finance (ReFi)", "Regenerative ikigai",
    ]);
  });

  it("/glossary: crowdpooling is defined in the binding wording, whole", () => {
    expect(GLOSSARY_TERMS.find((e) => e.term === "Crowd-Pooling")!.definition).toBe(CROWDPOOLING_WORDING);
    expect(text("/glossary").split(escapeHtml(CROWDPOOLING_WORDING))).toHaveLength(2);
  });

  it("/connect: the seven cards, in the page's order", () => {
    const source = read("client/src/pages/Connect.tsx");
    const order = [...source.matchAll(/title: CONNECT_CARDS\.(\w+)\.title,/g)].map((m) => m[1]);
    expect(order).toEqual(Object.keys(CONNECT_CARDS));
    for (const key of order) expect(source).toContain(`description: CONNECT_CARDS.${key}.description,`);
    const items = [...text("/connect").match(/<h2>The seven paths<\/h2>\s*<ul>([\s\S]*?)<\/ul>/)![1].matchAll(/<li><strong>(.*?):?<\/strong> (.*?)<\/li>/g)];
    expect(items.map((m) => [m[1], m[2]])).toEqual(Object.values(CONNECT_CARDS).map((c) => [escapeHtml(c.title), ("subtitle" in c ? `${c.subtitle}. ` : "") + escapeHtml(c.description)]));
    // What the treasury card asks for is said with it, as on the page.
    expect(source).toContain("subtitle: CONNECT_CARDS.finance.subtitle,");
    expect(text("/connect")).toContain("<strong>The Cooperative Treasury:</strong> Sign a letter of intent. I, or an organization I represent,");
    expect(CONNECT_CARDS.finance.description).toContain(COOP.name);
  });

  it("/quest and /calculator: the page copy the two pages draw", () => {
    expect(read("client/src/pages/Quest.tsx")).toContain("{pageCopy.quest.announcement}");
    expect(text("/quest")).toContain(`<p>${escapeHtml(pageCopy.quest.announcement)}</p>`);
    expect(read("client/src/pages/Calculator.tsx")).toContain("{pageCopy.calculator.footer.body}");
    expect(text("/calculator")).toContain(`<p>${escapeHtml(pageCopy.calculator.footer.body)} `);
  });

  it("/game and /quest: how a quest is rewarded, whole, as the bounties page says it", () => {
    for (const at of ["/game", "/quest"] as const) expect(text(at), at).toContain(escapeHtml(QUESTS_MEANWHILE));
    expect(read("client/src/components/bounty/NoBounties.tsx").includes("{QUESTS_MEANWHILE}")).toBe(true);
  });

  it("/assembly: the page's panel and the served words write the settings from one file", () => {
    const panel = read("client/src/components/assembly/EvolutionEngine.tsx");
    for (const call of ["{tierLine(tier)}", "{tierMeaning(tier)}", "{waitingPeriodLine(", "{signOffLine(", "{automaticStopLine("]) expect(panel).toContain(call);
    for (const meaning of Object.values(TIER_MEANING)) expect(panel).not.toContain(meaning);
  });

  it("/land and /apply: where applications stand, as every page says it", () => {
    for (const at of ["/land", "/apply"] as const) expect(text(at), at).toContain(escapeHtml(APPLICATIONS_HEADLINE));
  });
});

describe("entries that lost a sentence and quote none", () => {
  it("/ship: the sentence on her anchorage ends at Ashland, where the page's own does", () => {
    expect(text("/ship")).toContain("She anchors at The Sanctuary in Ashland, Oregon.</p>");
    expect(page("pages/ship/Ship.tsx")).toContain("She is docked at The Sanctuary in Ashland, Oregon,");
  });

  it("/ship/terms: points to the list that is there", () => {
    expect(text("/ship/terms")).toContain("<p>The list above is the quick read. The full agreement on the page is what governs");
    expect(page("pages/ship/ShipTerms.tsx")).toContain("This box is the quick read. The full agreement below is what governs");
  });

  it("/apply: names the program one way", () => {
    expect(text("/apply")).toContain("The incubator is a 13-week program for regenerative land projects");
    expect(text("/apply")).toContain("Season 2 began in September 2026.");
  });

  it("/community: says which list needs a sign-in, as that page asks for one", () => {
    expect(text("/community")).toContain('Once you sign in, you can also find <a href="/community/seeking-team">people seeking teams</a>.');
    expect(read("client/src/pages/CommunitySeekingTeam.tsx")).toContain('if (!loading && !isAuthenticated) navigate("/community"');
  });

  it("/ally: the link to the land projects goes where the page's own card goes", () => {
    expect(text("/ally")).toContain('<a href="/land">the land projects your organization could support</a>');
    const related = read("client/src/components/RelatedContent.tsx");
    expect(related).toContain('{ href: "/land", title: "Land Projects", description: "See the regenerative land projects your organization can support." }');
  });

  it("/governance: one link for the proposals, to the page that holds them", () => {
    expect(text("/governance")).toContain('<a href="/assembly">the Assembly</a>');
    expect(text("/governance")).not.toContain('href="/proposals"');
  });
});

/** What each entry said before, which its page does not say. */
const GONE: [Address, RegExp[]][] = [
  ["/", [/Founded in/i, /We run a/, /back land projects through/i, /restoration projects/i, /for any amount/i, /earn \$ReGen/i]],
  ["/game", [/accept quests/i, /peer review/i, /social proof/i, /future earnings/i]],
  ["/quest", [/peers verify/i, /submit evidence/i, /proof required/i]],
  ["/governance", [/rooted in land/i, /machine governance pipeline/i, /recorded on chain/i, /Members raise proposals/]],
  ["/assembly", [/Anyone in the community can raise/i, /Real decisions live alongside/i, /back a level/i]],
  ["/tokenomics", [/verified regenerative work/i, /keeping fees minimal/i, /Coinbase/, /append-only/]],
  ["/bionomics", [/In practice this means/, /one form of wealth among nine/i, /our accounting reflects/i, /We measure success/]],
  ["/glossary", [/Toolkit/, /Gratitude economy/i, /future earnings/i, /verified by peers/i]],
  ["/land", [/apply for the next season/i, /back one through/i, /agroforestry|watershed restoration/i]],
  ["/apply", [/accelerator/i, /marketing support/i]],
  ["/team", [/led by/i, /Rieki/, /founder/i]],
  ["/tools", [/hardware/i, /food system designs/i, /process guides/i, /Each entry explains/, /anyone can/i]],
  ["/heal-the-land", [/elders/i, /wisdom keepers/i, /We offer free food/, /508/]],
  ["/connect", [/Finance the Renaissance/, /fund or institution/i]],
  ["/ally", [/searching for clients/i, /href="\/network"/]],
  ["/marketplace", [/People share what/]],
  ["/custom-games", [/the route in for projects/i, /games already in the network/i]],
  ["/calculator", [/a proposal is submitted/i]],
  ["/community", [/find <a href="\/community\/seeking-team">people seeking teams<\/a>, or/]],
  ["/ship", [/10%/, /community ownership/i, /buys her back/i]],
  ["/ship/terms", [/The box above/]],
];

describe("what the entries no longer say", () => {
  it("covers every address here", () => {
    expect(GONE.map(([at]) => at).sort()).toEqual([...ADDRESSES].sort());
  });

  it.each(GONE)("%s", (at, patterns) => {
    const all = `${text(at)}\n${JSON.stringify(served[at]!.jsonld ?? {})}`;
    expect(all.length, at).toBeGreaterThan(250);
    for (const pattern of patterns) expect(all, String(pattern)).not.toMatch(pattern);
  });

  it("no entry uses a dash the writing rules leave out", () => {
    for (const at of ADDRESSES) expect(text(at), at).not.toMatch(/[\u2013\u2014]/);
  });
});

describe("the heads that go with them", () => {
  const TOOLS = PAGE_WORDS["/tools"].intro.text;
  const HEAL = "By bringing life back to the ecosystems around us, we bring life back into ourselves. Food outreach, gardening days, and land residency through the Church of the Regenerative Earth.";
  const CONNECT = "This short form helps us know what types of opportunities to connect with you about, so all our communications are relevant to you.";
  const row = (at: string) => read("server/_core/vite.ts").split("\n").find((line) => line.trimStart().startsWith(`"${at}":`)) ?? "";
  const inApp = (key: string) => read("client/src/components/SEO.tsx").match(new RegExp(`\\n  ${key}: \\{[\\s\\S]*?description: '([^']+)'`))?.[1];

  it.each([
    ["/tools", "tools", TOOLS, "pages/ToolsLibrary.tsx"],
    ["/heal-the-land", "healTheLand", HEAL, "pages/HealTheLand.tsx"],
    ["/connect", "connect", CONNECT, "pages/Connect.tsx"],
  ])("%s: the server's head, the app's table and the page say one sentence", (at, key, sentence, file) => {
    expect(row(at)).toContain(`description: ${JSON.stringify(sentence)}`);
    expect(inApp(key)).toBe(sentence);
    // The head the page itself sets: its own, or the app's table.
    expect(read(`client/src/${file}`).match(/<SEO\b[^>]*?\bdescription="([^"]*)"/)?.[1] ?? inApp(key)).toBe(sentence);
    expect(page(file)).toContain(sentence);
  });

  it("/tools: the file for AI assistants prints the same sentence", () => {
    expect(PAGE_DESCRIPTIONS["/tools"]).toBe(TOOLS);
  });
});

describe("nothing fixed promises a live session", () => {
  // A text that is fixed at build cannot know whether a series is on pause
  // (shared/livePause.ts). A page that can know asks, and says it there.
  const PROMISE = /follow(?:ing)?\s+(?:it|along|us|the season|this season)?\s*live|watch\s+(?:it\s+|us\s+)?live\b|anyone can (?:follow|watch|join)[^.]{0,30}\blive\b/i;

  it("the pattern catches the two sentences that did", () => {
    expect("Season 2 began in September 2026, and anyone can follow it live.").toMatch(PROMISE);
    expect("co-creating their Games, and anyone can follow along live.").toMatch(PROMISE);
  });

  it.each(LEARN_ARTICLES.map((a) => [a.slug, a] as const))("the Learn article %s", (_slug, article) => {
    expect(JSON.stringify(article)).not.toMatch(PROMISE);
  });

  it("the ecovillage article still says when Season 2 began", () => {
    const article = LEARN_ARTICLES.find((a) => a.slug === "how-to-start-an-ecovillage")!;
    expect(JSON.stringify(article.sections)).toContain("Projects keep ownership throughout. Season 2 began in September 2026.\"");
  });

  it("the blog, the page copy, the shell, the structured data and the Bionomics timeline", () => {
    for (const post of blogPosts) expect(JSON.stringify(post), post.slug).not.toMatch(PROMISE);
    for (const file of ["client/src/data/pageCopy.ts", "client/index.html", "client/src/components/StructuredData.tsx", "client/src/components/SEO.tsx", "client/src/pages/Bionomics.tsx"]) {
      expect(read(file), file).not.toMatch(PROMISE);
    }
  });
});
