/**
 * /campaigns and /bounties for a non-executing agent.
 *
 * Both were empty shells until 2026-09-28. Both are built from rows rather
 * than written as prose, because a hand-written sentence about "active
 * campaigns" is wrong the week a campaign closes, and a stale listing sends
 * someone at something that is already over.
 *
 * The db module is mocked so the empty case and the populated case are both
 * deterministic, rather than depending on what happens to be open today.
 *
 * Example campaigns (isDemo on the row) are listed as examples: labelled, with
 * no amounts and no Project node, and never counted as open.
 *
 * The binding crowdpooling wording is printed whole or not at all: whole while
 * every campaign listed is an example, and not at all once a real one is
 * listed or when nothing is. The two lines that speak of the calls follow the
 * Open Access switch.
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { HOW_A_BOUNTY_STARTS, WHAT_A_BOUNTY_IS } from "../shared/bountyCopy";
import { CROWDPOOLING_WORDING, GALLERY, MONEY_ROUTE_LINE, NEEDS_TAB } from "../shared/crowdpoolCopy";
import { LIVE_PAUSE_NOTICE } from "../shared/livePause";

const rows = vi.hoisted(() => ({ campaigns: [] as any[], bounties: [] as any[], agreements: [] as any[], listed: 0, hold: null as Promise<void> | null }));
/** The pause switches and the database, as the shared reader asks for them. */
const live = vi.hoisted(() => ({
  database: true,
  pause: async (): Promise<unknown> => ({ season2: false, open_access: false }),
  asked: 0,
}));

vi.mock("./db", () => ({
  getDb: async () => (live.database ? {} : null),
  listCampaigns: async () => {
    rows.listed++;
    // A case may hold the list read open, to see what else is asked meanwhile.
    if (rows.hold) await rows.hold;
    if (rows.campaigns === null) throw new Error("database unavailable");
    return rows.campaigns;
  },
  getOpenBountiesSnapshot: async () => rows.bounties,
  listCommunityAgreements: async () => rows.agreements,
}));
vi.mock("./lib/livePause", () => ({
  livePauseStatus: () => {
    live.asked++;
    return live.pause();
  },
}));
vi.mock("./lib/seasonSchedule", () => ({
  seasonStanding: async () => ({ phase: "paused", ran: [], week: null, next: null, setByHand: false }),
}));

/** The off-screen copy of the words: what an HTML-fetching crawler reads. */
function words(c: { bodyHtml: string }): string {
  return c.bodyHtml.match(/<div id="__crawler_content__"[^>]*>([\s\S]*)<\/div>/)?.[1] ?? "";
}

/** Everything a crawler is served for the page: head, words and structured data. */
function everything(c: { title?: string; description?: string; bodyHtml: string; jsonld?: object }): string {
  return [c.title ?? "", c.description ?? "", c.bodyHtml, JSON.stringify(c.jsonld ?? {})].join("\n");
}

/** The binding wording, sentence by sentence, to check that none of it is printed in part. */
const WORDING_SENTENCES = CROWDPOOLING_WORDING.match(/[^.]+\.(?:\s|$)/g)!.map((sentence) => sentence.trim());

function items(jsonld: unknown) {
  const list = (jsonld as { itemListElement?: { item: Record<string, unknown> }[] })
    .itemListElement;
  return (list ?? []).map((l) => l.item);
}

// The first load of the builders compiles everything they import. It happens
// here once, with its own time limit, so no single case has to carry it.
beforeAll(async () => {
  await import("./_core/crawler-content");
}, 120_000);

beforeEach(() => {
  rows.campaigns = [];
  rows.bounties = [];
  rows.agreements = [];
  rows.listed = 0;
  rows.hold = null;
  live.database = true;
  live.asked = 0;
  live.pause = async () => ({ season2: false, open_access: false });
  // Both builders cache for ten minutes, so each case needs fresh module state.
  vi.resetModules();
});

const campaigns = () =>
  import("./_core/crawler-content").then((m) => m.getCampaignsListContent());
const bounties = () =>
  import("./_core/crawler-content").then((m) => m.getBountiesListContent());
const guidelines = () =>
  import("./_core/crawler-content").then((m) => m.getGuidelinesContent());

describe("/campaigns", () => {
  it("lists what is open, with a link to each campaign", async () => {
    rows.campaigns = [
      {
        id: 7,
        title: "Cedar Ridge water systems",
        projectName: "Cedar Ridge",
        location: "Josephine County, Oregon",
        description: "Spring capture and storage for the market garden.",
        financialTarget: 40000,
        pledgedTotal: 12500,
        currency: "USD",
      },
    ];
    const c = await campaigns();
    expect(c!.bodyHtml).toContain("Cedar Ridge water systems");
    expect(c!.bodyHtml).toContain("/campaign/7");
    expect(c!.bodyHtml).toContain("1 land project campaign is open");
    expect(items(c!.jsonld)[0]["@type"]).toBe("Project");
  });

  it("states the money a real campaign asks for, and never a total of offers", async () => {
    // The stored offer total counts every kind of offer, so it is never set
    // beside the money ask. The campaign's own page carries the one reading
    // of how far it has come.
    rows.campaigns = [
      { id: 1, title: "A", projectName: "A", financialTarget: 40000, pledgedTotal: 12500, currency: "USD" },
      { id: 2, title: "B", projectName: "B", financialTarget: 0, pledgedTotal: 9000, currency: "USD" },
    ];
    const c = await campaigns();
    expect(c!.bodyHtml).toContain("Target: USD 40,000.");
    expect(c!.bodyHtml).not.toContain("12,500");
    expect(c!.bodyHtml).not.toContain("9,000");
    expect(c!.bodyHtml).not.toMatch(/pledg/i);
  });

  it("says so plainly when nothing is listed, in the words, the description and an empty list", async () => {
    const c = await campaigns();
    expect(c!.bodyHtml).toContain("No campaigns are open for contributions");
    // Nothing is listed, so the list is empty: the one state where a list of zero is true.
    expect((c!.jsonld as { "@type": string })["@type"]).toBe("ItemList");
    expect((c!.jsonld as { numberOfItems: number }).numberOfItems).toBe(0);
    expect(items(c!.jsonld)).toHaveLength(0);
    // No campaign is shown, so nothing says the campaigns shown are examples.
    expect(c!.description).toBe("No campaigns are open for contributions right now. New ones are announced in the newsletter.");
    expect(everything(c!)).not.toMatch(/example/i);
    expect(everything(c!)).not.toContain(CROWDPOOLING_WORDING);
  });

  it("escapes a campaign title", async () => {
    rows.campaigns = [{ id: 1, title: '</h3><script>x</script>', projectName: "p" }];
    const c = await campaigns();
    expect(c!.bodyHtml).not.toContain("<script>x</script>");
  });

  it("escapes stored text once", async () => {
    // Campaign text is stored with &, < and > as entities already.
    rows.campaigns = [{ id: 1, title: "Oak &amp; Ash", projectName: "Oak &amp; Ash", description: "Posts &lt; 2 m" }];
    const c = await campaigns();
    expect(c!.bodyHtml).toContain("Oak &amp; Ash");
    expect(c!.bodyHtml).toContain("Posts &lt; 2 m");
    expect(c!.bodyHtml).not.toContain("&amp;amp;");
    expect(c!.bodyHtml).not.toContain("&amp;lt;");
    expect(items(c!.jsonld)[0].name).toBe("Oak & Ash");
    // The description carries the text itself, and is escaped where the head is written.
    expect(c!.description).toBe("1 land project campaign is open for contributions right now: Oak & Ash.");
  });

  it("leaves the title to the route's own, which is the title the page sets once it has loaded", async () => {
    for (const list of [[], [{ id: 1, title: "A", projectName: "A" }], [{ id: 2, title: "B", projectName: "B", isDemo: 1 }]]) {
      vi.resetModules();
      rows.campaigns = list;
      expect((await campaigns())!.title).toBeUndefined();
    }
    const table = readFileSync(resolve(__dirname, "_core/vite.ts"), "utf8");
    const served = table.match(/"\/campaigns":\s*\{ title: "([^"]+)"/)?.[1] ?? "";
    expect(served).toBe("Land Project Campaigns | ReGen Civics Crowd Pooling");
    // The page's own title, in the app's table of heads. It names the site, so the app adds nothing to it.
    const inApp = readFileSync(resolve(__dirname, "../client/src/components/SEO.tsx"), "utf8").match(/\n  crowdPoolingProjects: \{\s*title: '([^']+)'/)?.[1];
    expect(inApp).toBe(served);
    expect(served).toContain("ReGen Civics");
    // One place on the server holds it, and the title this route answered with until now is gone.
    expect(table.split(`"${served}"`)).toHaveLength(2);
    expect(table).not.toContain("Crowd Pool Campaigns: ReGen Civics");
    const source = readFileSync(resolve(__dirname, "_core/crawler-content.ts"), "utf8");
    expect(source).not.toContain(served);
    expect(source).not.toContain("Crowd Pool Campaigns");
  });

  it("is no page at all when the list cannot be read", async () => {
    rows.campaigns = null as never;
    expect(await campaigns()).toBeNull();
  });
});

describe("/campaigns and example campaigns", () => {
  const harmony = {
    id: 79,
    title: "Harmony Valley Ecovillage",
    projectName: "Harmony Valley",
    location: "Costa Rica, Guanacaste Province",
    description: "A made-up village that shows how a campaign works.",
    financialTarget: 21000,
    pledgedTotal: 8500,
    currency: "USD",
    isDemo: 1,
  };
  const rewild = {
    id: 82,
    title: "Rewild Britain Sanctuary",
    projectName: "Rewild Britain",
    location: "Scotland, Highlands",
    description: "A made-up sanctuary.",
    financialTarget: 33000,
    pledgedTotal: 13500,
    currency: "GBP",
    isDemo: true,
  };
  const cedar = {
    id: 7,
    title: "Cedar Ridge water systems",
    projectName: "Cedar Ridge",
    location: "Josephine County, Oregon",
    description: "Spring capture and storage for the market garden.",
    financialTarget: 40000,
    pledgedTotal: 12500,
    currency: "USD",
    isDemo: 0,
  };

  it("prints the binding wording whole when every campaign listed is an example", async () => {
    rows.campaigns = [harmony, rewild];
    const c = await campaigns();
    const body = c!.bodyHtml;
    // Whole, once in the words, opening the page, and whole as the description.
    expect(body).toMatch(new RegExp(`</h1>\\s*<p>${CROWDPOOLING_WORDING.replace(/[.;:]/g, "\\$&")} Each campaign below`));
    expect(words(c!).split(CROWDPOOLING_WORDING)).toHaveLength(2);
    expect(c!.description).toBe(CROWDPOOLING_WORDING);
    expect(CROWDPOOLING_WORDING).toMatch(/The campaigns shown today are examples; real campaigns open when Season 2 starts crowdpooling\.$/);
    expect(body).toContain(`<h2>${GALLERY.examplesHeading}</h2>`);
    expect(body).toContain(GALLERY.examplesCaption);
    for (const example of [harmony, rewild]) {
      expect(body).toContain(`/campaign/${example.id}">${example.title}</a> (${NEEDS_TAB.exampleTag})</h3>`);
    }
    // Nothing reads as open, and no figure is stated for an example.
    expect(body).not.toMatch(/open for contributions/i);
    expect(body).not.toMatch(/21,000|8,500|33,000|13,500|USD|GBP|Target/);
  });

  it("declares no list, and no Project, when every campaign listed is an example", async () => {
    rows.campaigns = [harmony, rewild];
    const c = await campaigns();
    // A list of zero would contradict a page that shows two campaigns.
    expect(c!.jsonld).toEqual({
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: "Land project campaigns",
      description: CROWDPOOLING_WORDING,
      url: "https://regencivics.earth/campaigns",
      isPartOf: { "@type": "WebSite", name: "ReGen Civics", url: "https://regencivics.earth" },
    });
    const ld = JSON.stringify(c!.jsonld);
    expect(ld).not.toMatch(/ItemList|numberOfItems|itemListElement|"Project"/);
    expect(ld).not.toContain("Harmony Valley");
    expect(ld).not.toMatch(/open for contributions/i);
  });

  it("counts and lists a real campaign first, and labels the example beside it", async () => {
    // The example comes first in the rows, as the newest campaign would.
    rows.campaigns = [harmony, cedar];
    const c = await campaigns();
    const body = c!.bodyHtml;
    expect(body).toContain("1 land project campaign is open for contributions right now.");
    expect(body.indexOf(cedar.title)).toBeGreaterThan(-1);
    expect(body.indexOf(cedar.title)).toBeLessThan(body.indexOf(GALLERY.examplesHeading));
    expect(body.indexOf(GALLERY.examplesHeading)).toBeLessThan(body.indexOf(harmony.title));
    expect(body).toContain(`${harmony.title}</a> (${NEEDS_TAB.exampleTag})</h3>`);
    expect(body).not.toContain(`${cedar.title}</a> (${NEEDS_TAB.exampleTag})`);
    // The real campaign keeps its money ask; the example states none.
    expect(body).toContain("Target: USD 40,000.");
    expect(body).not.toMatch(/21,000|8,500/);

    const listed = items(c!.jsonld);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ "@type": "Project", name: cedar.title, url: "https://regencivics.earth/campaign/7" });
    expect(JSON.stringify(c!.jsonld)).not.toContain("Harmony Valley");
  });

  it.each([
    ["alone", [cedar]],
    ["beside an example", [harmony, cedar]],
  ])("says where money goes above a real campaign %s, in the page's own line, and prints no binding wording", async (_state, list) => {
    rows.campaigns = list;
    const c = await campaigns();
    const all = everything(c!);
    const body = words(c!);
    // The line the page shows above its list, whole and once, between the count and the first campaign.
    expect(body.split(`<p>${GALLERY.howLine}</p>`)).toHaveLength(2);
    expect(GALLERY.howLine.endsWith(MONEY_ROUTE_LINE)).toBe(true);
    expect(body.indexOf("1 land project campaign is open")).toBeLessThan(body.indexOf(GALLERY.howLine));
    expect(body.indexOf(GALLERY.howLine)).toBeLessThan(body.indexOf(`${cedar.title}</a>`));
    // The binding wording is printed whole or not at all, and here it is not printed.
    expect(all).not.toContain(CROWDPOOLING_WORDING);
    // Of its three sentences only the one on where money goes is served, and only inside that line.
    for (const sentence of WORDING_SENTENCES.filter((s) => s !== MONEY_ROUTE_LINE)) expect(all, sentence).not.toContain(sentence);
    expect(body.split(MONEY_ROUTE_LINE)).toHaveLength(2);
    expect(all).not.toMatch(/campaigns shown today|coordinates and accounts/);
    // The head describes the list and carries none of it.
    expect(c!.description).toBe("1 land project campaign is open for contributions right now: Cedar Ridge water systems.");
    expect(c!.description).not.toMatch(/outside partners/);
    expect(JSON.stringify(c!.jsonld)).not.toMatch(/outside partners/);
  });

  it.each([
    ["examples only", [harmony]],
    ["nothing listed", []],
  ])("carries no line on where money goes with %s", async (_state, list) => {
    rows.campaigns = list;
    const c = await campaigns();
    expect(everything(c!)).not.toContain(GALLERY.howLine);
  });

  it("the wording is three sentences, and the check above looks for each of them", () => {
    expect(WORDING_SENTENCES).toHaveLength(3);
    expect(WORDING_SENTENCES.join(" ")).toBe(CROWDPOOLING_WORDING);
    expect(WORDING_SENTENCES[1]).toBe(MONEY_ROUTE_LINE);
  });

  it("names the real campaigns in the description when every name fits, and only counts them when they do not", async () => {
    const named = (n: number) => ({ id: n, title: `Campaign number ${n} with a long name of its own`, projectName: `P${n}` });
    rows.campaigns = [1, 2].map(named);
    const two = (await campaigns())!.description!;
    expect(two).toBe("2 land project campaigns are open for contributions right now: Campaign number 1 with a long name of its own, Campaign number 2 with a long name of its own.");
    expect(two.length).toBeLessThanOrEqual(160);
    // Five do not fit. Part of the list would read as all of it, so none is named.
    vi.resetModules();
    rows.campaigns = [1, 2, 3, 4, 5].map(named);
    expect((await campaigns())!.description).toBe("5 land project campaigns are open for contributions right now.");
    vi.resetModules();
    rows.campaigns = [{ id: 9, title: "A".repeat(200), projectName: "P" }];
    expect((await campaigns())!.description).toBe("1 land project campaign is open for contributions right now.");
  });

  it("escapes once what a member wrote in a real row and in an example row: title, project, place and text", async () => {
    // Some of this text is stored with &, < and > as entities already and some
    // of it raw. Either way a tag in it is served as text.
    rows.campaigns = [
      {
        id: 1,
        title: "Oak &amp; Ash <b>barn</b>",
        projectName: "Hill <i>Farm</i> &amp; Co",
        location: 'Glen "Roy" </p><script>x</script>',
        description: "Posts &lt; 2 m <img src=x onerror=alert(1)>",
        financialTarget: 1000,
        currency: "USD",
        isDemo: 0,
      },
      {
        id: 2,
        title: "Demo </h3><script>y</script> &amp; more",
        projectName: "Vale <u>Example</u>",
        location: "Coast &lt;north&gt;",
        description: "Made up <em>text</em>",
        isDemo: 1,
      },
    ];
    const c = await campaigns();
    const body = c!.bodyHtml;
    expect(body).toContain('/campaign/1">Oak &amp; Ash &lt;b&gt;barn&lt;/b&gt;</a></h3>');
    expect(body).toContain("<p>Hill &lt;i&gt;Farm&lt;/i&gt; &amp; Co in Glen &quot;Roy&quot; &lt;/p&gt;&lt;script&gt;x&lt;/script&gt;.</p>");
    expect(body).toContain("<p>Posts &lt; 2 m &lt;img src=x onerror=alert(1)&gt;</p>");
    expect(body).toContain(`/campaign/2">Demo &lt;/h3&gt;&lt;script&gt;y&lt;/script&gt; &amp; more</a> (${NEEDS_TAB.exampleTag})</h3>`);
    expect(body).toContain("<p>Vale &lt;u&gt;Example&lt;/u&gt; in Coast &lt;north&gt;.</p>");
    expect(body).toContain("<p>Made up &lt;em&gt;text&lt;/em&gt;</p>");
    for (const tag of ["<b>", "<i>", "<u>", "<em>", "<img", "<script", "</script"]) expect(body, tag).not.toContain(tag);
    expect(body).not.toMatch(/&amp;(?:amp|lt|gt|quot);/);

    // The node carries the text itself. It is escaped where the node is
    // written into the page (injectCrawlerContent in server/_core/vite.ts).
    const listed = items(c!.jsonld);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      "@type": "Project",
      name: "Oak & Ash <b>barn</b>",
      description: "Posts < 2 m <img src=x onerror=alert(1)>",
      location: { "@type": "Place", name: 'Glen "Roy" </p><script>x</script>' },
    });

    // The description carries the real campaign's name as plain text, decoded
    // once. The head escapes it once where it is written (injectMetaTags in
    // server/_core/vite.ts; server/page-heads-served.test.ts reads the served head).
    expect(c!.description).toBe("1 land project campaign is open for contributions right now: Oak & Ash <b>barn</b>.");
    expect(c!.description).not.toMatch(/&(?:amp|lt|gt|quot);/);
  });
});

describe("/campaigns and the Open Access calls", () => {
  /** The catalog's Open Access dates run to April 2027 (shared/sessionClock.ts). */
  const WHILE_DATED = new Date("2026-12-24T12:00:00Z");
  const AFTER_THE_LAST = new Date("2027-06-01T12:00:00Z");
  const RUNNING = { pause: { season2: false, open_access: false }, season: null };
  const PAUSED = { pause: { season2: false, open_access: true }, season: null };
  const ALL_PAUSED = { pause: { season2: true, open_access: true }, season: null };
  const NO_ANSWER = { pause: null, season: null };
  /** Any word about a session, a call, a pause or a recording. */
  const ABOUT_SESSIONS = /session|\bcalls?\b|pause|recording|\blive\b|schedule|upcoming|weekly|monthly/i;
  const example = { id: 2, title: "Example village", projectName: "Example village", isDemo: 1 };
  const real = { id: 1, title: "Orchard", projectName: "Orchard", isDemo: 0 };
  const lists: [string, unknown[]][] = [
    ["nothing listed", []],
    ["examples only", [example]],
    ["a real campaign", [real, example]],
  ];
  const build = async (list: unknown[], live: unknown, now: Date) =>
    (await import("./_core/crawler-content")).campaignsListContent(list as never, live as never, now);

  it("with nothing listed and a call ahead, says new campaigns are announced at the open sessions", async () => {
    const text = words(await build([], RUNNING, WHILE_DATED));
    expect(text).toContain("<p>No campaigns are open for contributions right now. New ones are announced in the newsletter and at the open sessions.</p>");
  });

  it.each([
    ["paused", PAUSED, WHILE_DATED],
    ["every series paused", ALL_PAUSED, WHILE_DATED],
    ["running with no date ahead", RUNNING, AFTER_THE_LAST],
    ["unreadable", NO_ANSWER, WHILE_DATED],
  ])("with nothing listed and the calls %s, promises no open session", async (_state, live, now) => {
    const text = words(await build([], live, now));
    expect(text).toContain("<p>No campaigns are open for contributions right now. New ones are announced in the newsletter.</p>");
    expect(text).not.toMatch(/at the open sessions|open session/);
  });

  it.each(lists)("%s: names the next dated call only while a call is ahead", async (_list, list) => {
    expect(words(await build(list, RUNNING, WHILE_DATED))).toContain('Next dated call: <a href="https://regencivics.earth/schedule">the schedule</a>.');
    for (const [live, now] of [[PAUSED, WHILE_DATED], [ALL_PAUSED, WHILE_DATED], [RUNNING, AFTER_THE_LAST], [NO_ANSWER, WHILE_DATED]] as const) {
      expect(words(await build(list, live, now))).not.toMatch(/Next dated call|\/schedule/);
    }
  });

  it.each(lists)("%s: through a pause, says so in the site's words", async (_list, list) => {
    expect(words(await build(list, PAUSED, WHILE_DATED))).toContain("<p>The Open Access Sessions are on pause. ");
    const all = words(await build(list, ALL_PAUSED, WHILE_DATED));
    expect(all).toContain(`<p>${LIVE_PAUSE_NOTICE.heading}. ${LIVE_PAUSE_NOTICE.body} `);
    expect(all).toContain(`>${LIVE_PAUSE_NOTICE.recordingsLabel}</a>.</p>`);
  });

  it.each(lists)("%s: between dates, points to the recordings", async (_list, list) => {
    const text = words(await build(list, RUNNING, AFTER_THE_LAST));
    expect(text).toContain(`<p><a href="https://regencivics.earth${LIVE_PAUSE_NOTICE.recordingsHref}">Recordings of past sessions</a> are free to watch.</p>`);
    expect(text).not.toMatch(/pause/i);
  });

  it.each(lists)("%s: with no answer from the switch, says nothing about sessions at all", async (_list, list) => {
    const c = await build(list, NO_ANSWER, WHILE_DATED);
    expect(words(c)).not.toMatch(ABOUT_SESSIONS);
    expect(c.description ?? "").not.toMatch(ABOUT_SESSIONS);
    expect(words(c)).not.toMatch(/<p>\s*<\/p>/);
  });

  it.each(lists)("%s: the description never depends on the calls", async (_list, list) => {
    const descriptions = new Set<string | undefined>();
    for (const [live, now] of [[RUNNING, WHILE_DATED], [PAUSED, WHILE_DATED], [RUNNING, AFTER_THE_LAST], [NO_ANSWER, WHILE_DATED]] as const) {
      descriptions.add((await build(list, live, now)).description);
    }
    expect(descriptions.size).toBe(1);
    expect([...descriptions][0] ?? "").not.toMatch(/session|\bcalls?\b/i);
  });

  it("reads the switch through the shared reader when the page is asked for: running, paused, read failed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(WHILE_DATED);
      live.pause = async () => ({ season2: false, open_access: false });
      expect(words((await campaigns())!)).toContain("and at the open sessions.");

      vi.resetModules();
      live.pause = async () => ({ season2: true, open_access: true });
      const paused = words((await campaigns())!);
      expect(paused).not.toMatch(/open session/);
      expect(paused).toContain(LIVE_PAUSE_NOTICE.heading);

      vi.resetModules();
      live.pause = async () => { throw new Error("database unavailable"); };
      const failed = (await campaigns())!;
      expect(words(failed)).toContain("No campaigns are open for contributions right now. New ones are announced in the newsletter.");
      expect(words(failed)).not.toMatch(ABOUT_SESSIONS);

      vi.resetModules();
      live.database = false;
      expect(words((await campaigns())!)).not.toMatch(ABOUT_SESSIONS);
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks for the list and the switches side by side, and each only once while they are kept", async () => {
    const mod = await import("./_core/crawler-content");
    await mod.getCampaignsListContent();
    await mod.getCampaignsListContent();
    expect(live.asked).toBe(1);
    expect(rows.listed).toBe(1);
  });

  it("has asked for both while neither has answered, so the page waits once and no longer", async () => {
    // Both reads are held open. Asked one after the other, in either order, only the first would be out.
    let letGo: () => void = () => {};
    const held = new Promise<void>((done) => {
      letGo = done;
    });
    rows.hold = held;
    live.pause = () => held.then(() => ({ season2: false, open_access: false }));
    rows.campaigns = [{ id: 7, title: "Cedar Ridge water systems", projectName: "Cedar Ridge", location: "Josephine County, Oregon", description: "Spring capture and storage.", financialTarget: 40000, currency: "USD" }];
    const mod = await import("./_core/crawler-content");
    const content = mod.getCampaignsListContent();
    try {
      await vi.waitFor(() => {
        expect(rows.listed).toBe(1);
        expect(live.asked).toBe(1);
      });
    } finally {
      letGo();
    }
    const c = await content;
    expect(words(c!)).toContain("Cedar Ridge water systems");
    expect(rows.listed).toBe(1);
    expect(live.asked).toBe(1);
  });
});

describe("/bounties", () => {
  it("lists open bounties and says they need no relocation", async () => {
    rows.bounties = [
      { id: "b1", title: "Write the water-rights explainer", body: "Two pages, sourced.", tier: "steward" },
    ];
    const b = await bounties();
    expect(b!.bodyHtml).toContain("Write the water-rights explainer");
    expect(b!.bodyHtml).toContain("1 bounty is open");
    // The D funnel's whole point: the control's weakest incumbent answer was
    // "I can't move right now", and remote-doable work is the answer to it.
    expect(b!.bodyHtml).toContain("without relocating");
  });

  it("with nothing open: says so, says how one starts, and offers no pay for open work", async () => {
    // Until 2026-12-23 this page was headed "Open bounties: paid work" and
    // listed five invented ones. With none open it has to stand on its own.
    const b = await bounties();
    expect(b!.bodyHtml).toContain("No bounties are open right now");
    expect(b!.bodyHtml).toContain(WHAT_A_BOUNTY_IS);
    for (const step of HOW_A_BOUNTY_STARTS) expect(b!.bodyHtml).toContain(step.title);
    expect(b!.bodyHtml).toContain('href="https://regencivics.earth/quest"');
    expect(b!.bodyHtml).not.toMatch(/Open bounties|paid work|most can be done remotely/);
    expect(items(b!.jsonld)).toHaveLength(0);
  });

  it("leaves the page title to the route's own, so the tab reads the same open or empty", async () => {
    expect((await bounties())!.title).toBeUndefined();
  });

  it("never leaks an internal id into the payload", async () => {
    // Directory reviews check for internal identifiers, and a bounty id is of
    // no use to a reader.
    rows.bounties = [{ id: "internal-uuid-9f3", title: "T", body: "B" }];
    const b = await bounties();
    expect(b!.bodyHtml).not.toContain("internal-uuid-9f3");
    expect(JSON.stringify(b!.jsonld)).not.toContain("internal-uuid-9f3");
  });
});

describe("/community/guidelines", () => {
  it("groups active agreements by category", async () => {
    rows.agreements = [
      { id: 1, title: "Honesty", description: "Share what you actually experienced.", category: "Forum Conduct" },
      { id: 2, title: "No spam", description: "No repeated low-effort posts.", category: "Moderation" },
    ];
    const g = await guidelines();
    expect(g!.bodyHtml).toContain("Forum Conduct");
    expect(g!.bodyHtml).toContain("Moderation");
    expect(g!.bodyHtml).toContain("Honesty");
    expect(g!.bodyHtml).toContain("2 agreements are active");
  });

  it("says the agreements evolve, because the page says so", async () => {
    // Built from rows rather than frozen prose for this reason: the community
    // proposes and votes on these, so a hardcoded copy would be a promise the
    // community did not make.
    rows.agreements = [{ id: 1, title: "A", description: "B", category: "C" }];
    const g = await guidelines();
    expect(g!.bodyHtml).toContain("evolve as the community does");
  });

  it("says so plainly when none are active", async () => {
    const g = await guidelines();
    expect(g!.bodyHtml).toContain("No agreements are active yet");
  });
});
