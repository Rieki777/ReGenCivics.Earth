/**
 * /project/:key for a reader without JavaScript, from a stubbed page read.
 *
 * server/project-crawler.test.ts checks this route against a real database.
 * This file needs none: the page read (server/lib/project-page.ts) is stubbed,
 * so an example campaign and a real one can be set side by side with the same
 * needs and the same money figures, and each assertion can fail.
 *
 * The rule under test is the one server/example-truth.test.ts states for the
 * data: example campaigns tell the truth and are labelled as examples. Here it
 * is held for the words a crawler is served.
 *
 * A real project's page also states two facts the public project feed
 * publishes about it, its website and its video
 * (server/lib/project-public-facts.ts). The application read behind them is
 * stubbed too, so each case sets exactly what is stored.
 */
import { describe, expect, it, vi } from "vitest";
import {
  CAMPAIGN_CANCELLED_LINE,
  LAND_PROJECT_LINE,
  computeCampaignProgress,
  exampleCampaignHead,
  exampleCampaignLine,
  projectPageHead,
  type ProgressItem,
  type ProgressRoute,
} from "../shared/campaignProgress";
import { EXAMPLE_BANNER, NEEDS_TAB } from "../shared/crowdpoolCopy";

const pages = vi.hoisted(() => ({ byKey: {} as Record<string, unknown> }));
const apps = vi.hoisted(() => ({ byId: {} as Record<number, unknown>, reads: [] as number[] }));

vi.mock("./lib/project-page", () => ({
  resolvePublicProjectPage: async (key: string) => pages.byKey[key] ?? null,
}));
// No database: the page read above and these application rows are the only sources.
vi.mock("./db", () => ({
  getApplicationPublicFields: async (id: number) => {
    apps.reads.push(id);
    return apps.byId[id];
  },
}));

const { getProjectContent } = await import("./_core/crawler-content");

const SITE = "https://regencivics.earth";

const NEEDS: ProgressItem[] = [
  { id: 1, kind: "role", capacityUnit: "hours_per_week", capitalType: "experiential", roleTitle: "Farm manager", quantityWanted: 40, estimatedValue: 8000 },
  { id: 2, kind: "item", capitalType: "material", equipmentName: "Tractor", quantityWanted: 1, estimatedValue: 30000 },
];

/**
 * One project page as resolvePublicProjectPage returns it: with one live
 * campaign, or with none yet when `campaign` is false.
 */
function projectPage(opts: { key: string; name: string; example: boolean; applicationId?: number | null; campaign?: boolean; status?: string; text?: string }) {
  const campaign = {
    id: 79,
    title: `${opts.name} first build`,
    description: opts.text ?? "A village on a hill. It needs hands and tools.",
    status: opts.status ?? "active",
    isDemo: opts.example ? 1 : 0,
    financialTarget: 21000,
    currency: "USD",
    startedAt: "2026-09-01T00:00:00.000Z",
    publishedAt: "2026-09-01T00:00:00.000Z",
    durationDays: 90,
  };
  // Money through one route: an example route on an example, a verified one otherwise.
  const routes: ProgressRoute[] = [
    { partner: "maearth", status: opts.example ? "example" : "verified", cachedRaised: 8500, cachedCurrency: "USD", lastFetchedAt: null },
  ];
  const progress = computeCampaignProgress({ campaign, items: NEEDS, rows: [], lends: [], routes });
  const canonicalPath = `/project/${opts.key}`;
  pages.byKey[opts.key] = {
    canonicalPath,
    project: {
      applicationId: opts.applicationId ?? null,
      name: opts.name,
      location: "Guanacaste Province",
      country: "Costa Rica",
      isDemo: opts.example,
    },
    front: opts.campaign === false ? null : { ...campaign, items: NEEDS, progress },
  };
  return { canonicalPath, url: `${SITE}${canonicalPath}` };
}

/** The off-screen copy of the words: what an HTML-fetching crawler reads. */
function words(bodyHtml: string): string {
  const m = bodyHtml.match(/<div id="__crawler_content__"[^>]*>([\s\S]*)<\/div>/);
  return m ? m[1] : "";
}

/** A currency amount in any of the forms the progress lines and the list print. */
const AMOUNT = /[$£€]\s?\d|\b(?:USD|GBP|EUR)\b|\d{1,3}(?:,\d{3})+|\b\d{4,}\b/;

describe("an example campaign's page", () => {
  it("says it is an example in the title and the heading, and leads with the banner", async () => {
    const { canonicalPath } = projectPage({ key: "c79-harmony-valley", name: "Harmony Valley", example: true });
    const c = await getProjectContent("c79-harmony-valley");
    expect(c).not.toBeNull();

    const line = exampleCampaignLine("Harmony Valley");
    expect(line).toBe("Harmony Valley is an example campaign on ReGen Civics.");
    expect(c!.title).toBe("Harmony Valley is an example campaign on ReGen Civics");
    expect(c!.title).not.toMatch(/^Contribute to/);

    const text = words(c!.bodyHtml);
    expect(text).toContain("<h1>Harmony Valley is an example campaign on ReGen Civics</h1>");
    // The banner is the first paragraph, straight after the heading.
    expect(text).toMatch(/<\/h1>\s*<p>This is an example campaign\./);
    expect(text).toContain(`<p>${EXAMPLE_BANNER}</p>`);
    expect(text.indexOf(EXAMPLE_BANNER)).toBeLessThan(text.indexOf("Guanacaste Province"));

    expect(c!.description).toBe(`${EXAMPLE_BANNER} A village on a hill. It needs hands and tools.`);
    expect(c!.description!.length).toBeLessThanOrEqual(160);
    expect(c!.canonicalPath).toBe(canonicalPath);
    // The page sets the same head once it loads (client/src/pages/ProjectPage.tsx):
    // both take it from one function, so the two readers get one title.
    expect({ title: c!.title, description: c!.description }).toEqual(
      exampleCampaignHead("Harmony Valley", "A village on a hill. It needs hands and tools."),
    );
  });

  it("ends its description on a whole sentence when the campaign's text runs long", async () => {
    projectPage({ key: "c79-harmony-valley-long", name: "Harmony Valley", example: true });
    (pages.byKey["c79-harmony-valley-long"] as { front: { description: string } }).front.description =
      "A village of 2.5 hectares. It grows food for forty households across three terraces and a nursery, and it runs a weekly market. It needs hands.";
    const c = await getProjectContent("c79-harmony-valley-long");
    // The second sentence would pass 160 characters, so the description stops before it.
    expect(c!.description).toBe(`${EXAMPLE_BANNER} A village of 2.5 hectares.`);
    expect(c!.description!.length).toBeLessThanOrEqual(160);
  });

  it("emits no Project node and no amount in its JSON-LD", async () => {
    const { url } = projectPage({ key: "c79-harmony-valley-ld", name: "Harmony Valley", example: true });
    const c = await getProjectContent("c79-harmony-valley-ld");
    const ld = c!.jsonld as Record<string, unknown>;
    expect(ld["@type"]).toBe("WebPage");
    expect(ld.url).toBe(url);
    expect(ld.name).toBe("Harmony Valley is an example campaign on ReGen Civics");
    expect(ld.description).toBe(EXAMPLE_BANNER);
    const serialized = JSON.stringify(ld);
    expect(serialized).not.toContain("Project");
    // The path carries the campaign's id, so it is set aside before looking for a figure.
    expect(serialized.replace(url, "")).not.toMatch(AMOUNT);
  });

  it("states none of the example's made-up figures in its words", async () => {
    projectPage({ key: "c79-harmony-valley-words", name: "Harmony Valley", example: true });
    const c = await getProjectContent("c79-harmony-valley-words");
    const text = words(c!.bodyHtml);
    expect(text).not.toMatch(AMOUNT);
    expect(text).not.toContain("In-kind:");
    expect(text).not.toContain("Money:");
    // Its needs still show how a campaign works, under the example heading.
    expect(text).toContain(`<h2>${NEEDS_TAB.examplesHeading}</h2>`);
    expect(text).toContain("<li>Apply: Farm manager (No one has offered yet)</li>");
    expect(text).not.toContain("What this project needs");
    expect(text).toContain("On a real campaign, complete means the money half and the in-kind half both land by its close date.");
  });

  it("reads as an example whenever its front campaign is one, whatever the project flag says", async () => {
    projectPage({ key: "c79-front-only", name: "Hill Farm", example: true });
    (pages.byKey["c79-front-only"] as { project: { isDemo: boolean } }).project.isDemo = false;
    const c = await getProjectContent("c79-front-only");
    expect(c!.title).toBe("Hill Farm is an example campaign on ReGen Civics");
    expect((c!.jsonld as Record<string, unknown>)["@type"]).toBe("WebPage");
  });
});

describe("a real campaign's page", () => {
  it("keeps its Project node, its title and its two-line reading", async () => {
    const { url, canonicalPath } = projectPage({ key: "c80-cedar-ridge", name: "Cedar Ridge", example: false });
    const c = await getProjectContent("c80-cedar-ridge");
    expect(c).not.toBeNull();
    expect(c!.title).toBe("Contribute to Cedar Ridge | ReGen Civics");
    expect(c!.jsonld).toMatchObject({
      "@context": "https://schema.org",
      "@type": "Project",
      name: "Cedar Ridge",
      url,
      description: "A village on a hill. It needs hands and tools.",
      location: { "@type": "Place", name: "Guanacaste Province, Costa Rica" },
    });
    expect(c!.canonicalPath).toBe(canonicalPath);

    const text = words(c!.bodyHtml);
    expect(text).toContain("<h1>Cedar Ridge</h1>");
    expect(text).toContain("In-kind: 0 of 2 needs met ($0 of $38,000 confirmed)");
    expect(text).toContain("Money: $8,500 of $21,000 through partner routes");
    expect(text).toContain("2 needs still open. 1 role, 1 thing.");
    expect(text).toContain("<h2>What this project needs</h2>");
    expect(text).toContain("<li>Offer: Tractor (No one has offered yet)</li>");
    expect(text).not.toContain(EXAMPLE_BANNER);
    expect(text).not.toMatch(/example/i);
    expect(c!.description!.startsWith("2 needs still open. 1 role, 1 thing. A village on a hill.")).toBe(true);
  });

  it("is titled by its name when it has no campaign, as its page is", async () => {
    projectPage({ key: "508-oak-hollow", name: "Oak Hollow", example: false, campaign: false });
    const c = await getProjectContent("508-oak-hollow");
    expect(c!.title).toBe("Oak Hollow | ReGen Civics");
    expect(c!.title).not.toMatch(/Contribute/);
    // The page and the server take the head from one function.
    expect({ title: c!.title, description: c!.description }).toEqual(projectPageHead("Oak Hollow", { place: "Guanacaste Province, Costa Rica" }));
    expect(c!.description).toBe("Oak Hollow. Guanacaste Province, Costa Rica. A land project on ReGen Civics.");
    expect(c!.description).toBe(`Oak Hollow. Guanacaste Province, Costa Rica. ${LAND_PROJECT_LINE}.`);
  });

  it.each(["completed", "closed", "cancelled"])("is titled by its name once its campaign is %s, and counts no open needs in its description", async (status) => {
    projectPage({ key: `c81-cedar-ridge-${status}`, name: "Cedar Ridge", example: false, status });
    const c = await getProjectContent(`c81-cedar-ridge-${status}`);
    expect(c!.title).toBe("Cedar Ridge | ReGen Civics");
    expect(c!.description).toBe("A village on a hill. It needs hands and tools.");
  });

  it.each([
    ["completed", /<p>This campaign is complete\.<\/p>/],
    ["closed", /<p>Crowdpooling closed(?: on [^.<]+)?\. It didn't complete\.<\/p>/],
  ] as [string, RegExp][])("once its campaign is %s, says how it ended and lists no need as open", async (status, ended) => {
    projectPage({ key: `c83-cedar-ridge-${status}`, name: "Cedar Ridge", example: false, status });
    const text = words((await getProjectContent(`c83-cedar-ridge-${status}`))!.bodyHtml);
    expect(text).toMatch(ended);
    // The campaign's own text and its two-line reading stay.
    expect(text).toContain("<p>A village on a hill. It needs hands and tools.</p>");
    expect(text).toContain("In-kind: 0 of 2 needs met");
    // Nothing is asked for once the campaign has ended.
    expect(text).not.toMatch(/still open/);
    expect(text).not.toContain("What this project needs");
    expect(text).not.toMatch(/<li>(?:Offer|Apply|Lend|Give)[^<]*<\/li>/);
  });

  it("once its campaign is cancelled, says so in its notice's own heading and lists no need as open", async () => {
    projectPage({ key: "c84-cedar-ridge-cancelled", name: "Cedar Ridge", example: false, status: "cancelled" });
    const text = words((await getProjectContent("c84-cedar-ridge-cancelled"))!.bodyHtml);
    expect(CAMPAIGN_CANCELLED_LINE).toBe("This campaign has been cancelled.");
    // Once, after the two progress lines, where a completed campaign says how it ended.
    expect(text.split(`<p>${CAMPAIGN_CANCELLED_LINE}</p>`)).toHaveLength(2);
    expect(text.indexOf(CAMPAIGN_CANCELLED_LINE)).toBeGreaterThan(text.indexOf("Money:"));
    expect(text).not.toMatch(/still open/);
    expect(text).not.toContain("What this project needs");
    expect(text).not.toMatch(/<li>(?:Offer|Apply|Lend|Give|Sign up)[^<]*<\/li>/);
  });

  it.each(["active", "completed", "closed"])("does not say a campaign that is %s was cancelled", async (status) => {
    projectPage({ key: `c84-cedar-ridge-${status}`, name: "Cedar Ridge", example: false, status });
    const text = words((await getProjectContent(`c84-cedar-ridge-${status}`))!.bodyHtml);
    expect(text).not.toContain("cancelled");
  });

  it("asks for no need whose window has passed, and still for one whose window is ahead", async () => {
    projectPage({ key: "c86-cedar-ridge-windows", name: "Cedar Ridge", example: false });
    const page = pages.byKey["c86-cedar-ridge-windows"] as { front: { items: Array<Record<string, unknown>> } };
    // The tractor was wanted until a day long gone. The farm manager is wanted until a day far ahead.
    page.front.items = page.front.items.map((it) => ({ ...it, neededUntil: it.id === 2 ? "2020-01-01" : "2999-01-01" }));
    const text = words((await getProjectContent("c86-cedar-ridge-windows"))!.bodyHtml);
    expect(text).toContain("<h2>What this project needs</h2>");
    expect(text).toMatch(/<li>Apply: Farm manager \([^<]*\)<\/li>/);
    expect(text).not.toMatch(/<li>Offer: Tractor/);
  });

  it("asks for a need with no window at all", async () => {
    projectPage({ key: "c86-cedar-ridge-no-window", name: "Cedar Ridge", example: false });
    const text = words((await getProjectContent("c86-cedar-ridge-no-window"))!.bodyHtml);
    expect(text).toMatch(/<li>Apply: Farm manager \([^<]*\)<\/li>/);
    expect(text).toMatch(/<li>Offer: Tractor \([^<]*\)<\/li>/);
  });

  it("while its campaign is open, still counts and lists its open needs", async () => {
    projectPage({ key: "c85-cedar-ridge-open", name: "Cedar Ridge", example: false });
    const text = words((await getProjectContent("c85-cedar-ridge-open"))!.bodyHtml);
    expect(text).toContain("<p>2 needs still open. 1 role, 1 thing.</p>");
    expect(text).toContain("<h2>What this project needs</h2>");
    expect(text).not.toMatch(/This campaign is complete|Crowdpooling closed/);
  });

  it("ends its description on a whole piece of the campaign's text, where it used to be cut inside a word", async () => {
    const text =
      "Spring capture and storage for the market garden, with two new tanks and a gravity line to the orchard terraces. It also pays for the nursery roof and a tool library for the neighbours.";
    projectPage({ key: "c82-cedar-ridge-long", name: "Cedar Ridge", example: false, text });
    const c = await getProjectContent("c82-cedar-ridge-long");
    const lead = "2 needs still open. 1 role, 1 thing.";
    expect(`${lead} ${text}`.slice(0, 160)).toMatch(/[a-z]$/);
    expect(c!.description).toBe(`${lead} Spring capture and storage for the market garden, with two new tanks and a gravity line to the orchard terraces.`);
    expect(c!.description!.length).toBeLessThanOrEqual(160);
    expect(c!.description).toBe(projectPageHead("Cedar Ridge", { campaign: { status: "active", openLine: lead, text } }).description);
    // The words and the node still carry the whole text.
    expect(words(c!.bodyHtml)).toContain("a tool library for the neighbours.");
    expect((c!.jsonld as { description: string }).description).toBe(text);
  });

  it("has no content when the page does not resolve", async () => {
    expect(await getProjectContent("c999-nothing-here")).toBeNull();
  });
});

describe("a real project's public facts", () => {
  it("links a whole website address and names it in sameAs", async () => {
    apps.byId[501] = { status: "approved", projectType: "early_stage", websiteUrl: "https://cedarridge.example.org/land", videoUrl: "https://video.example.com/abc123" };
    projectPage({ key: "501-cedar-ridge", name: "Cedar Ridge", example: false, applicationId: 501 });
    const c = await getProjectContent("501-cedar-ridge");
    const text = words(c!.bodyHtml);
    expect(text).toContain('<li>Website: <a href="https://cedarridge.example.org/land">cedarridge.example.org/land</a></li>');
    expect(text).toContain('<li>Video: <a href="https://video.example.com/abc123">video.example.com/abc123</a></li>');
    // The facts sit under the name and the place, ahead of the campaign.
    expect(text.indexOf("Website:")).toBeGreaterThan(text.indexOf("Guanacaste Province"));
    expect(text.indexOf("Video:")).toBeLessThan(text.indexOf("first build"));
    // The stored type is no fact of the page.
    expect(text).not.toMatch(/Project type|Early stage/);

    const ld = c!.jsonld as Record<string, unknown>;
    expect(ld["@type"]).toBe("Project");
    expect(ld.sameAs).toEqual(["https://cedarridge.example.org/land"]);
    // The video is a link in the words only.
    expect(JSON.stringify(ld)).not.toContain("video.example.com");
  });

  it("leaves out an address that is not a whole URL, everywhere", async () => {
    apps.byId[502] = { status: "active", projectType: "mature", websiteUrl: "None", videoUrl: "cedarridge.example.org/video" };
    projectPage({ key: "502-cedar-ridge", name: "Cedar Ridge", example: false, applicationId: 502 });
    const c = await getProjectContent("502-cedar-ridge");
    const text = words(c!.bodyHtml);
    const everything = `${c!.title} ${c!.description} ${text} ${JSON.stringify(c!.jsonld)}`;
    // With neither address there is no fact to state, and no list for one.
    expect(text).toMatch(/<p>Guanacaste Province, Costa Rica<\/p>\s*<h2>/);
    expect(everything).not.toMatch(/Project type|Mature/);
    expect(everything).not.toContain("None");
    expect(everything).not.toContain("cedarridge.example.org");
    expect(everything).not.toMatch(/Website|Video/);
    expect(c!.jsonld as Record<string, unknown>).not.toHaveProperty("sameAs");
  });

  it("states them on a project page that has no campaign yet", async () => {
    apps.byId[503] = { status: "approved", projectType: "early_stage", websiteUrl: "https://rainbowbridge.example.org", videoUrl: null };
    const { url } = projectPage({ key: "503-rainbow-bridge", name: "Rainbow Bridge", example: false, applicationId: 503, campaign: false });
    const c = await getProjectContent("503-rainbow-bridge");
    const text = words(c!.bodyHtml);
    expect(text).toContain("<h1>Rainbow Bridge</h1>");
    expect(text).toContain('<a href="https://rainbowbridge.example.org/">rainbowbridge.example.org</a>');
    expect(text).not.toContain("Video");
    expect(c!.jsonld).toMatchObject({ "@type": "Project", name: "Rainbow Bridge", url, sameAs: ["https://rainbowbridge.example.org/"] });
    // With no campaign text, the page is described by its own name and place
    // and by what it is: the head the page sets once it has loaded, from the
    // same function.
    expect(c!.description).toBe("Rainbow Bridge. Guanacaste Province, Costa Rica. A land project on ReGen Civics.");
    expect({ title: c!.title, description: c!.description }).toEqual(projectPageHead("Rainbow Bridge", { place: "Guanacaste Province, Costa Rica" }));
    expect(`${c!.title} ${c!.description}`).not.toMatch(/Project type|Early stage/);
  });

  it("describes a page with nothing but a name and a place by those two, and by what it is", async () => {
    apps.byId[507] = { status: "rejected", projectType: "mature", websiteUrl: null, videoUrl: null };
    projectPage({ key: "507-oak-hollow", name: "Oak Hollow Ltd.", example: false, applicationId: 507, campaign: false });
    const c = await getProjectContent("507-oak-hollow");
    // A name that ends in a full stop does not double it.
    expect(c!.description).toBe("Oak Hollow Ltd. Guanacaste Province, Costa Rica. A land project on ReGen Civics.");
  });

  it.each([
    ["Lugo, Spain", "Spain", "Lugo, Spain"],
    ["Spain", "Spain", "Spain"],
    ["Moffat, Colorado, United States", "United States", "Moffat, Colorado, United States"],
    ["Lugo", "Spain", "Lugo, Spain"],
    ["Various", "", "Various"],
  ])("says the place once: %j in %j reads %j", async (location, country, place) => {
    const key = `516-terra-${`${location} in ${country}`.replace(/[^a-z]+/gi, "-").toLowerCase()}`;
    projectPage({ key, name: "Terra Vallalta", example: false, campaign: false });
    Object.assign((pages.byKey[key] as { project: Record<string, unknown> }).project, { location, country });
    const c = await getProjectContent(key);
    const everything = `${c!.title} ${c!.description} ${words(c!.bodyHtml)} ${JSON.stringify(c!.jsonld)}`;
    // The words, the description and the node's place say the same line, as the page's own header does.
    expect(words(c!.bodyHtml)).toContain(`<p>${place}</p>`);
    expect(c!.description).toBe(`Terra Vallalta. ${place}. A land project on ReGen Civics.`);
    expect((c!.jsonld as { location: { name: string } }).location.name).toBe(place);
    expect(everything).not.toMatch(/Spain, Spain|United States, United States/);
  });

  it.each(["early_stage", "mature"])("never states the stored project type: %s", async (projectType) => {
    const id = projectType === "mature" ? 518 : 517;
    apps.byId[id] = { status: "approved", projectType, websiteUrl: "https://cedarridge.example.org/land", videoUrl: null };
    for (const campaign of [true, false]) {
      const key = `${id}-cedar-ridge-${campaign ? "with" : "without"}`;
      projectPage({ key, name: "Cedar Ridge", example: false, applicationId: id, campaign });
      const c = await getProjectContent(key);
      const everything = `${c!.title} ${c!.description} ${c!.bodyHtml} ${JSON.stringify(c!.jsonld)}`;
      expect(everything).not.toMatch(/Project type|Early stage|Mature|early_stage/);
      expect(everything).toContain("cedarridge.example.org/land");
    }
  });

  it("takes a file somebody shared for neither a website nor a video", async () => {
    apps.byId[519] = {
      status: "approved",
      projectType: "early_stage",
      websiteUrl: "https://drive.google.com/drive/folders/1AbCdEfGh?usp=sharing",
      videoUrl: "https://photos.app.goo.gl/AbCdEfGh12345",
    };
    projectPage({ key: "519-cedar-ridge", name: "Cedar Ridge", example: false, applicationId: 519 });
    const c = await getProjectContent("519-cedar-ridge");
    const everything = `${c!.title} ${c!.description} ${c!.bodyHtml} ${JSON.stringify(c!.jsonld)}`;
    expect(everything).not.toMatch(/Website|Video|google|goo\.gl|sameAs/);
    expect(c!.jsonld as Record<string, unknown>).not.toHaveProperty("sameAs");
  });

  it.each(["submitted", "under_review"])("states none for a project that is %s, on the page its campaign gives it", async (status) => {
    // Such a project is not public yet. Its page keeps to the name, the place and the campaign until it is accepted.
    const id = status === "submitted" ? 509 : 510;
    apps.byId[id] = { status, projectType: "mature", websiteUrl: "https://cedarridge.example.org/land", videoUrl: "https://video.example.com/abc123" };
    projectPage({ key: `${id}-cedar-ridge`, name: "Cedar Ridge", example: false, applicationId: id });
    const c = await getProjectContent(`${id}-cedar-ridge`);
    const everything = `${c!.title} ${c!.description} ${words(c!.bodyHtml)} ${JSON.stringify(c!.jsonld)}`;
    expect(everything).not.toMatch(/Project type|Mature|cedarridge\.example\.org|video\.example\.com|sameAs/);
    // The page itself is still served, with its campaign.
    expect(words(c!.bodyHtml)).toContain("<h1>Cedar Ridge</h1>");
    expect(words(c!.bodyHtml)).toContain("<h2>What this project needs</h2>");
    expect((c!.jsonld as Record<string, unknown>)["@type"]).toBe("Project");
  });

  it("states none for a project the feed would not list", async () => {
    apps.byId[504] = { status: "rejected", projectType: "mature", websiteUrl: "https://cedarridge.example.org/land", videoUrl: "https://video.example.com/abc123" };
    projectPage({ key: "504-cedar-ridge", name: "Cedar Ridge", example: false, applicationId: 504 });
    const c = await getProjectContent("504-cedar-ridge");
    const everything = `${words(c!.bodyHtml)} ${JSON.stringify(c!.jsonld)}`;
    expect(everything).not.toMatch(/Project type|cedarridge\.example\.org|video\.example\.com|sameAs/);
    expect((c!.jsonld as Record<string, unknown>)["@type"]).toBe("Project");
  });

  it("states nothing else the application holds", async () => {
    apps.byId[505] = {
      status: "approved",
      projectType: "early_stage",
      websiteUrl: null,
      videoUrl: null,
      vision: "PRIVATE-VISION",
      fundingNeeds: "PRIVATE-FUNDING",
      contactEmail: "steward@cedarridge.example.org",
      latitude: 42.44,
      longitude: -123.33,
    };
    projectPage({ key: "505-cedar-ridge", name: "Cedar Ridge", example: false, applicationId: 505 });
    const c = await getProjectContent("505-cedar-ridge");
    const everything = `${c!.title} ${c!.description} ${c!.bodyHtml} ${JSON.stringify(c!.jsonld)}`;
    for (const hidden of ["PRIVATE", "steward@", "42.44", "123.33"]) expect(everything).not.toContain(hidden);
  });

  it("states none for an example, whatever the application behind it holds", async () => {
    apps.byId[506] = { status: "approved", projectType: "mature", websiteUrl: "https://cedarridge.example.org/land", videoUrl: null };
    projectPage({ key: "506-harmony-valley", name: "Harmony Valley", example: true, applicationId: 506 });
    const c = await getProjectContent("506-harmony-valley");
    const everything = `${c!.title} ${c!.description} ${c!.bodyHtml} ${JSON.stringify(c!.jsonld)}`;
    expect(everything).not.toMatch(/Project type|Mature|cedarridge\.example\.org|sameAs/);
    expect((c!.jsonld as Record<string, unknown>)["@type"]).toBe("WebPage");
  });

  it("reads no application for an example that has none", async () => {
    projectPage({ key: "c86-harmony-valley", name: "Harmony Valley", example: true });
    const before = apps.reads.length;
    await getProjectContent("c86-harmony-valley");
    expect(apps.reads.length).toBe(before);
  });
});

/**
 * The page read is several questions to the database, one after another. The
 * facts are one more. When the key names the application they are asked for
 * beside the page read, so the page waits no longer for them. Each is asked
 * for once, and the page's words are then kept ten minutes.
 */
describe("when a real project's facts are asked for", () => {
  const FACTS = { status: "approved", projectType: "early_stage", websiteUrl: "https://cedarridge.example.org/land", videoUrl: null };
  const asked = (since: number) => apps.reads.slice(since);

  it("a key that names the application: once, while the page read is still out", async () => {
    apps.byId[511] = FACTS;
    const { canonicalPath } = projectPage({ key: "511-cedar-ridge", name: "Cedar Ridge", example: false, applicationId: 511 });
    // The page read answers only when it is let go.
    const page = pages.byKey["511-cedar-ridge"];
    let letGo: () => void = () => {};
    pages.byKey["511-cedar-ridge"] = new Promise((resolve) => {
      letGo = () => resolve(page);
    });
    const before = apps.reads.length;
    const content = getProjectContent("511-cedar-ridge");
    await vi.waitFor(() => expect(asked(before)).toEqual([511]));
    letGo();
    const c = await content;
    expect(asked(before)).toEqual([511]);
    expect(c!.canonicalPath).toBe(canonicalPath);
    expect(words(c!.bodyHtml)).toContain('<li>Website: <a href="https://cedarridge.example.org/land">');
    expect((c!.jsonld as Record<string, unknown>).sameAs).toEqual(["https://cedarridge.example.org/land"]);
  });

  it("a key that names a campaign of that application: once, after the page has said which application", async () => {
    apps.byId[512] = FACTS;
    projectPage({ key: "c87-cedar-ridge", name: "Cedar Ridge", example: false, applicationId: 512 });
    const before = apps.reads.length;
    const c = await getProjectContent("c87-cedar-ridge");
    expect(asked(before)).toEqual([512]);
    expect(words(c!.bodyHtml)).toContain('<li>Website: <a href="https://cedarridge.example.org/land">');
  });

  it("a campaign with no application: never", async () => {
    projectPage({ key: "c88-cedar-ridge", name: "Cedar Ridge", example: false });
    const before = apps.reads.length;
    const c = await getProjectContent("c88-cedar-ridge");
    expect(asked(before)).toEqual([]);
    expect(words(c!.bodyHtml)).not.toMatch(/Website|Video|Project type/);
  });

  it("states the facts of the application the page belongs to, and of no other", async () => {
    // The page read never answers with another application for an application
    // key. If it did, the facts asked for beside it would not be this page's.
    apps.byId[513] = { status: "approved", projectType: "mature", websiteUrl: "https://other.example.org", videoUrl: null };
    apps.byId[514] = FACTS;
    projectPage({ key: "513-cedar-ridge", name: "Cedar Ridge", example: false, applicationId: 514 });
    const before = apps.reads.length;
    const c = await getProjectContent("513-cedar-ridge");
    expect(asked(before)).toEqual([513, 514]);
    const everything = `${c!.title} ${c!.description} ${c!.bodyHtml} ${JSON.stringify(c!.jsonld)}`;
    expect(everything).toContain("cedarridge.example.org/land");
    expect(everything).not.toMatch(/other\.example\.org/);
  });

  it("asks nothing more while the page's words are kept", async () => {
    apps.byId[515] = FACTS;
    projectPage({ key: "515-cedar-ridge", name: "Cedar Ridge", example: false, applicationId: 515 });
    const before = apps.reads.length;
    const first = await getProjectContent("515-cedar-ridge");
    const second = await getProjectContent("515-cedar-ridge");
    expect(second).toBe(first);
    expect(asked(before)).toEqual([515]);
  });

  it("a key that names an application with no page: the page is not there, and nothing is stated", async () => {
    apps.byId[516] = FACTS;
    expect(await getProjectContent("516-nothing-here")).toBeNull();
  });
});

/**
 * A project's name, its place, its campaign's title and text and each need's
 * title are text a member wrote. Some of it is stored with &, < and > as
 * entities already and some of it raw, and these words go into the page every
 * visitor's browser receives. So each piece is served escaped, once: a tag in
 * it is text, and a stored entity is not escaped a second time.
 */
describe("text a member wrote, on a project page", () => {
  const NAME = 'Hill & <b>Orchard</b> "Q" </title><script>alert(1)</script>';
  const NAME_SERVED = "Hill &amp; &lt;b&gt;Orchard&lt;/b&gt; &quot;Q&quot; &lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;";

  type StubbedPage = {
    project: { location: string; country: string };
    front: { title: string; description: string; items: ProgressItem[] };
  };

  /** A page whose every member-written field carries a tag, a quote or a stored entity. */
  function pageWithMarkup(key: string, example: boolean, applicationId: number | null = null) {
    const made = projectPage({ key, name: NAME, example, applicationId });
    const page = pages.byKey[key] as StubbedPage;
    page.project.location = "Glen &amp; <i>Roy</i>";
    page.project.country = "Scot&lt;land&gt;";
    page.front.title = "Oak &amp; Ash <em>barn</em>";
    page.front.description = "Posts &lt; 2 m <img src=x onerror=alert(1)>. Second line.";
    page.front.items = [
      { ...NEEDS[0], roleTitle: "Farm <b>manager</b> &amp; cook" },
      { ...NEEDS[1], equipmentName: 'Tractor "T-1" <script>x</script>' },
    ];
    return made;
  }

  /** No tag from the member's text survives as a tag, and nothing is escaped twice. */
  function expectEscapedOnce(html: string) {
    for (const tag of ["<b>", "</b>", "<i>", "<em>", "<img", "<script", "</script", "</title"]) {
      expect(html, tag).not.toContain(tag);
    }
    expect(html).not.toMatch(/&amp;(?:amp|lt|gt|quot);/);
  }

  it("is escaped once on an example's page: the heading, the place, the campaign and its needs", async () => {
    pageWithMarkup("c81-markup-example", true);
    const c = await getProjectContent("c81-markup-example");
    const text = words(c!.bodyHtml);
    expect(text).toContain(`<h1>${NAME_SERVED} is an example campaign on ReGen Civics</h1>`);
    expect(text).toContain("<p>Glen &amp; &lt;i&gt;Roy&lt;/i&gt;, Scot&lt;land&gt;</p>");
    expect(text).toContain("<h2>Oak &amp; Ash &lt;em&gt;barn&lt;/em&gt;</h2>");
    expect(text).toContain("<p>Posts &lt; 2 m &lt;img src=x onerror=alert(1)&gt;. Second line.</p>");
    expect(text).toContain("<li>Apply: Farm &lt;b&gt;manager&lt;/b&gt; &amp; cook (No one has offered yet)</li>");
    expect(text).toContain("<li>Offer: Tractor &quot;T-1&quot; &lt;script&gt;x&lt;/script&gt; (No one has offered yet)</li>");
    // Both copies of the words, the one inside <noscript> too.
    expectEscapedOnce(c!.bodyHtml);
  });

  // The title, the description and the node are escaped where they are written
  // into the page (injectMetaTags and injectCrawlerContent in server/_core/vite.ts).
  it("leaves an example's title, description and node as the text itself", async () => {
    pageWithMarkup("c82-markup-example-head", true);
    const c = await getProjectContent("c82-markup-example-head");
    const ld = c!.jsonld as Record<string, unknown>;
    expect(c!.title).toBe(`${NAME} is an example campaign on ReGen Civics`);
    expect(ld.name).toBe(c!.title);
    expect(c!.description).toBe(`${EXAMPLE_BANNER} Posts < 2 m <img src=x onerror=alert(1)>. Second line.`);
    expect(`${c!.title} ${c!.description} ${JSON.stringify(ld)}`).not.toMatch(/&(?:amp|lt|gt|quot);/);
  });

  it("is escaped once on a real project's page, with its website's address", async () => {
    apps.byId[508] = { status: "approved", projectType: "early_stage", websiteUrl: "https://hill.example.org/land?plot=1&view=map", videoUrl: null };
    pageWithMarkup("508-markup-real", false, 508);
    const c = await getProjectContent("508-markup-real");
    const text = words(c!.bodyHtml);
    expect(text).toContain(`<h1>${NAME_SERVED}</h1>`);
    expect(text).toContain("<p>Glen &amp; &lt;i&gt;Roy&lt;/i&gt;, Scot&lt;land&gt;</p>");
    expect(text).toContain("<h2>Oak &amp; Ash &lt;em&gt;barn&lt;/em&gt;</h2>");
    expect(text).toContain("<p>Posts &lt; 2 m &lt;img src=x onerror=alert(1)&gt;. Second line.</p>");
    expect(text).toContain("<li>Apply: Farm &lt;b&gt;manager&lt;/b&gt; &amp; cook (No one has offered yet)</li>");
    expect(text).toContain("<li>Offer: Tractor &quot;T-1&quot; &lt;script&gt;x&lt;/script&gt; (No one has offered yet)</li>");
    // The address is escaped where it is the link and where it is the link's words.
    expect(text).toContain(
      '<li>Website: <a href="https://hill.example.org/land?plot=1&amp;view=map">hill.example.org/land?plot=1&amp;view=map</a></li>',
    );
    expectEscapedOnce(c!.bodyHtml);

    // The head and the node carry the text itself.
    const ld = c!.jsonld as { name: string; description: string; location: { name: string }; sameAs: string[] };
    expect(c!.title).toBe(`Contribute to ${NAME} | ReGen Civics`);
    expect(ld.name).toBe(NAME);
    expect(ld.location.name).toBe("Glen & <i>Roy</i>, Scot<land>");
    expect(ld.description).toBe("Posts < 2 m <img src=x onerror=alert(1)>. Second line.");
    expect(ld.sameAs).toEqual(["https://hill.example.org/land?plot=1&view=map"]);
  });
});
