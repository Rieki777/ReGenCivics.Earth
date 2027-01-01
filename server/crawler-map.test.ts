/**
 * /map for a reader without JavaScript: each accepted land project by name
 * and place, linked to its own page, from the rows of the public project list
 * (GET /api/federation/projects.json).
 *
 * The database is stubbed, so each case sets which applications are stored,
 * and a read can fail or stay open. The page is asked for through the resolver
 * the server calls (resolveCrawlerContent), so each case also shows that /map
 * reaches its words.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Application } from "../drizzle/schema";
import { decodeBasicEntities } from "../shared/htmlText";
import { FEED_LINKS, HUB_PAGES, NO_WORDS_YET, PAGE_DESCRIPTIONS } from "../shared/machinePages";
import { placeLine } from "../shared/placeLine";
import { projectPathForApplication } from "../shared/projectKey";
import { federationProjects } from "./lib/public-projects";
import { emailText } from "./test-fixtures/emailText";
// @ts-expect-error plain .mjs module, typed loosely on purpose
import { SUMMARY_SURFACES, checkGeneratedText } from "../scripts/check-fund-claims.mjs";

// Each case loads the builders afresh, so a busy machine gets room.
vi.setConfig({ testTimeout: 60_000 });

/** The application rows the database holds, how often they were asked for, and how the read behaves. */
const rows = vi.hoisted(() => ({
  applications: [] as unknown[],
  asked: 0,
  fails: false,
  hold: null as Promise<void> | null,
}));

vi.mock("./db", () => ({
  getAllApplications: async () => {
    rows.asked++;
    // A case may hold the read open, or have it fail.
    if (rows.hold) await rows.hold;
    if (rows.fails) throw new Error("database unavailable");
    return rows.applications;
  },
}));

const SITE = "https://regencivics.earth";

/**
 * One application as the read returns it, with the contact the read joins on.
 * Every field the words never show is one NEVER_SHOWN finds. It carries the
 * word PRIVATE, the host private.example or the digits 4242, as the two user
 * ids and the year of the date do, or it is the status or the project type,
 * whose values that pattern names.
 */
const application = (status: string, over: Record<string, unknown> = {}) =>
  ({
    id: 31, userId: 42427, stewardUserId: 42428, status, projectName: "Hill Farm", projectType: "early_stage", location: "Puna", country: "USA",
    vision: "PRIVATE food for the valley", teamDescription: "PRIVATE three families", regenerativePractices: "PRIVATE agroforestry", timeCommitment: "PRIVATE two days a week",
    websiteUrl: "https://private.example/land", videoUrl: "https://private.example/film",
    impactData: { hectaresUnderRegeneration: 4242, context: "PRIVATE notes on the land" }, submittedAt: new Date("4242-12-20T00:00:00Z"),
    fundingNeeds: "PRIVATE a well", currentFunding: "PRIVATE savings", additionalNotes: "PRIVATE we are splitting up",
    companionTranscript: "PRIVATE talk", documentsUrl: "https://private.example/deck", latitude: 19.4242, longitude: -155.4242,
    contactEmail: "ana@private.example", contactName: "PRIVATE Ana",
    ...over,
  }) as unknown as Application;

/** What the words never show of an application or of its row in the public list. */
const NEVER_SHOWN = /PRIVATE|private\.example|4242|early_stage|approved|\bactive\b|\buserId\b|contact/i;

/** The statuses of an application that is no public project (server/public-projects.test.ts). */
const NOT_ACCEPTED = ["draft", "submitted", "under_review", "changes_requested", "rejected", "inactive"];

/** The off-screen copy of the words: what an HTML-fetching crawler reads. */
function words(c: { bodyHtml: string } | null): string {
  return c?.bodyHtml.match(/<div id="__crawler_content__"[^>]*>([\s\S]*)<\/div>/)?.[1] ?? "";
}

/** The same words as a reader of plain text gets them: one block a line, each link's address after its label. */
const lines = (c: { bodyHtml: string } | null): string => emailText(words(c));

/** Everything a crawler is served for the page: head, words and structured data. */
function everything(c: { title?: string; description?: string; bodyHtml: string; jsonld?: object }): string {
  return [c.title ?? "", c.description ?? "", c.bodyHtml, JSON.stringify(c.jsonld ?? {})].join("\n");
}

/** The projects the words list, in the order they list them: each link's address and its name as served. */
function listed(c: { bodyHtml: string } | null): { url: string; name: string }[] {
  return Array.from(words(c).matchAll(/<li><a href="([^"]+)">([^<]*)<\/a>/g), (match) => ({ url: match[1], name: match[2] }));
}

/** No tag of the words holds anything but a link's address, and no comment sits among them. */
function expectBareTags(c: { bodyHtml: string } | null) {
  expect(words(c).replace(/<a href="[^"]+">/g, "")).not.toMatch(/<[a-z0-9]+\s|<!--/i);
}

/** The words with no list: the heading, the page's own description and the two links. */
const FIXED = [
  "Regenerative Land Map",
  "Explore a living map of regenerative land projects and organizations across the globe.",
  `Land projects, as JSON [${SITE}/api/federation/projects.json]. Land projects [${SITE}/land].`,
].join("\n");

/** /map as the server asks for it. */
const map = async () => (await import("./_core/crawler-content")).resolveCrawlerContent("/map");

// The first load of the builders compiles everything they import. It happens
// here once, with its own time limit, so no single case has to carry it.
beforeAll(async () => {
  await import("./_core/crawler-content");
  await import("./_core/crawler-map");
}, 240_000);

beforeEach(() => {
  rows.applications = [];
  rows.asked = 0;
  rows.fails = false;
  rows.hold = null;
  // The list is held ten minutes, so each case needs fresh module state.
  vi.resetModules();
});

describe("/map with accepted projects", () => {
  it("lists each one by name and place, linked to its own page, between the fixed words", async () => {
    rows.applications = [
      application("approved"),
      application("active", { id: 52, projectName: "Oak Hollow", location: "Lugo, Spain", country: "Spain" }),
    ];
    const c = await map();
    expect(c).not.toBeNull();
    expect(lines(c)).toBe(
      [
        "Regenerative Land Map",
        "Explore a living map of regenerative land projects and organizations across the globe.",
        "Land projects",
        `Hill Farm [${SITE}/project/31-hill-farm], Puna, USA`,
        `Oak Hollow [${SITE}/project/52-oak-hollow], Lugo, Spain`,
        `Land projects, as JSON [${SITE}/api/federation/projects.json]. Land projects [${SITE}/land].`,
      ].join("\n"),
    );
    // The list is one list, under one heading.
    expect(words(c).match(/<h2>/g)).toHaveLength(1);
    expect(words(c).match(/<ul>/g)).toHaveLength(1);
    expectBareTags(c);
  });

  it.each(["approved", "active"])("lists a project that is %s", async (status) => {
    rows.applications = [application(status)];
    expect(listed(await map())).toEqual([{ url: `${SITE}/project/31-hill-farm`, name: "Hill Farm" }]);
  });

  it.each(NOT_ACCEPTED)("leaves out an application that is %s", async (status) => {
    rows.applications = [
      application(status, { id: 44, projectName: "Waiting Meadow", location: "Braga", country: "Portugal" }),
      application("approved"),
    ];
    const c = await map();
    expect(listed(c)).toEqual([{ url: `${SITE}/project/31-hill-farm`, name: "Hill Farm" }]);
    expect(everything(c!)).not.toMatch(/Waiting Meadow|Braga|Portugal|project\/44|waiting-meadow/);

    // Alone, it leaves the words with no list at all.
    vi.resetModules();
    rows.applications = [application(status, { id: 44, projectName: "Waiting Meadow", location: "Braga", country: "Portugal" })];
    expect(lines(await map())).toBe(FIXED);
  });

  it("says a place once", async () => {
    const places: [number, string, string | null][] = [
      [1, "Lugo, Spain", "Spain"],
      [2, "Lugo", "Spain"],
      [3, "Valle de Lugo, SPAIN ", " spain"],
      [4, "Puna", null],
      [5, "", "Costa Rica"],
    ];
    rows.applications = places.map(([id, location, country]) => application("approved", { id, projectName: `Farm ${id}`, location, country }));
    const text = lines(await map());
    expect(text).toContain(`Farm 1 [${SITE}/project/1-farm-1], Lugo, Spain\n`);
    expect(text).toContain(`Farm 2 [${SITE}/project/2-farm-2], Lugo, Spain\n`);
    expect(text).toContain(`Farm 3 [${SITE}/project/3-farm-3], Valle de Lugo, SPAIN\n`);
    expect(text).toContain(`Farm 4 [${SITE}/project/4-farm-4], Puna\n`);
    expect(text).toContain(`Farm 5 [${SITE}/project/5-farm-5], Costa Rica\n`);
    expect(text).not.toMatch(/Spain, Spain|SPAIN, spain/i);
    // Each is the line shared/placeLine.ts gives.
    for (const [id, location, country] of places) expect(text).toContain(`/project/${id}-farm-${id}], ${placeLine(location, country)}\n`);
  });

  it("gives a project with no place its name alone, without the spaces stored around it", async () => {
    rows.applications = [application("approved", { projectName: " Hill Farm ", location: "  ", country: null })];
    expect(words(await map())).toContain(`<li><a href="${SITE}/project/31-hill-farm">Hill Farm</a></li>`);
  });

  it("serves a name and a place with markup in them as text, escaped once", async () => {
    // Some of this text is stored with &, < and > as entities already and some of it raw.
    const name = 'Oak &amp; Ash <b>barn</b> "raising"';
    rows.applications = [application("approved", { id: 9, projectName: name, location: "Glen </li><script>x</script>", country: "Wales &lt;north&gt;" })];
    const body = words(await map());
    expect(body).toContain(
      `<li><a href="${SITE}/project/9-oak-ash-b-barn-b-raising">Oak &amp; Ash &lt;b&gt;barn&lt;/b&gt; &quot;raising&quot;</a>, Glen &lt;/li&gt;&lt;script&gt;x&lt;/script&gt;, Wales &lt;north&gt;</li>`,
    );
    for (const tag of ["<b>", "</b>", "<script", "</script"]) expect(body, tag).not.toContain(tag);
    expect(body).not.toMatch(/&amp;(?:amp|lt|gt|quot);/);
    // The list still closes where it was opened: one item, and the two links after it.
    expect(body.match(/<li>/g)).toHaveLength(1);
    expect(body.match(/<\/li>/g)).toHaveLength(1);
  });

  it("links each project to its own path on this site", async () => {
    const stored = [
      application("approved"),
      application("active", { id: 52, projectName: "Seeds &amp; Soil", location: "Lugo", country: "Spain" }),
    ];
    rows.applications = stored;
    const links = listed(await map()).map((project) => project.url);
    expect(links).toEqual([`${SITE}${projectPathForApplication(31, "Hill Farm")}`, `${SITE}${projectPathForApplication(52, "Seeds &amp; Soil")}`]);
    expect(links).toEqual([`${SITE}/project/31-hill-farm`, `${SITE}/project/52-seeds-soil`]);
  });

  it("prints nothing else of a project: no type, website, video, impact, funding, contact or status", async () => {
    rows.applications = [application("approved"), application("active", { id: 52, projectName: "Oak Hollow" })];
    // The public list gives a website, a video and an impact summary for these rows. The words leave them out.
    const inList = JSON.stringify(federationProjects(rows.applications as Application[]));
    expect(inList).toContain("https://private.example/land");
    expect(inList).toContain("4242");
    const c = await map();
    expect(listed(c)).toHaveLength(2);
    expect(everything(c!)).not.toMatch(NEVER_SHOWN);
    // The only addresses are the two projects' pages and the two closing links.
    expect(Array.from(everything(c!).matchAll(/href="([^"]+)"/g), (match) => match[1])).toEqual(
      // The words are on the page twice (wrapForInjection).
      [1, 2].flatMap(() => [`${SITE}/project/31-hill-farm`, `${SITE}/project/52-oak-hollow`, `${SITE}/api/federation/projects.json`, `${SITE}/land`]),
    );
  });
});

describe("/map and the public project list", () => {
  it("hold the same projects in the same order", async () => {
    // As the read returns them, newest first, with applications that are no public project among them.
    const stored = [
      application("approved", { id: 52, projectName: "Willow Bend", location: "Lugo, Spain", country: "Spain" }),
      application("submitted", { id: 12, projectName: "Waiting Meadow" }),
      application("active", { id: 7, projectName: "Alder &amp; Elm", location: "Puna", country: "USA" }),
      application("rejected", { id: 80, projectName: "Closed Gate" }),
      application("approved", { id: 31, projectName: "Hill Farm", location: "Braga", country: null }),
    ];
    rows.applications = stored;
    const json = federationProjects(stored);
    expect(json.map((project) => project.id)).toEqual([52, 7, 31]);

    const inWords = listed(await map());
    expect(inWords.map((project) => project.url)).toEqual(json.map((project) => project.profileUrl));
    expect(inWords.map((project) => decodeBasicEntities(project.name))).toEqual(json.map((project) => decodeBasicEntities(project.name)));
  });

  it("are built from one read through one function", () => {
    const call = "federationProjects(await db.getAllApplications())";
    expect(readFileSync(resolve(__dirname, "_core/crawler-map.ts"), "utf8").split(call)).toHaveLength(2);
    const index = readFileSync(resolve(__dirname, "_core/index.ts"), "utf8");
    const handler = index.slice(index.indexOf(`app.get("${FEED_LINKS.projects.path}"`));
    expect(handler.slice(0, 1500)).toContain(call);
  });

  it("link the list itself, at the address the server answers", async () => {
    expect(FEED_LINKS.projects.path).toBe("/api/federation/projects.json");
    expect(words(await map())).toContain(`<a href="${SITE}${FEED_LINKS.projects.path}">${FEED_LINKS.projects.label}</a>`);
  });
});

describe("/map with no list to give", () => {
  /** A sentence that says projects are listed, or counts them. */
  const PROMISES_PROJECTS = /\b(?:below|listed|following|these projects|each project|\d+ (?:land )?projects?)\b/i;

  /** No list, no heading over one, no link to a project, and no sentence that promises one. */
  function expectFixedWords(c: { bodyHtml: string } | null) {
    expect(c).not.toBeNull();
    expect(lines(c)).toBe(FIXED);
    expect(words(c)).not.toMatch(/<ul|<ol|<li|<h2|\/project\//);
    // The words are the heading, one sentence and one line of links.
    expect(words(c).match(/<p>/g)).toHaveLength(2);
    expect(lines(c)).not.toMatch(PROMISES_PROJECTS);
    expectBareTags(c);
  }

  it("gives the fixed words when no project is accepted", async () => {
    expectFixedWords(await map());
    expect(rows.asked).toBe(1);
  });

  it("gives the fixed words when the read fails", async () => {
    rows.applications = [application("approved")];
    rows.fails = true;
    expectFixedWords(await map());
    expect(rows.asked).toBe(1);
  });

  it("gives the fixed words when the read runs past its limit", async () => {
    rows.applications = [application("approved")];
    // The database takes the question and never answers.
    rows.hold = new Promise<void>(() => {});
    const mod = await import("./_core/crawler-map");
    vi.useFakeTimers();
    try {
      let answered = false;
      const asked = mod.getMapContent().then((c) => {
        answered = true;
        return c;
      });
      await vi.advanceTimersByTimeAsync(mod.MAP_READ_LIMIT_MS - 1);
      expect(answered).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(answered).toBe(true);
      expectFixedWords(await asked);
      expect(rows.asked).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("lists the projects when the read answers inside its limit", async () => {
    rows.applications = [application("approved")];
    const mod = await import("./_core/crawler-map");
    vi.useFakeTimers();
    try {
      rows.hold = new Promise<void>((done) => {
        setTimeout(done, mod.MAP_READ_LIMIT_MS - 1);
      });
      const asked = mod.getMapContent();
      await vi.advanceTimersByTimeAsync(mod.MAP_READ_LIMIT_MS - 1);
      expect(listed(await asked)).toEqual([{ url: `${SITE}/project/31-hill-farm`, name: "Hill Farm" }]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("writes one line in the server's log for a read with no answer, and none for a read that answers", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    /** The lines the map's read wrote. */
    const written = () => log.mock.calls.filter(([first]) => String(first).startsWith("[crawler-map]"));
    try {
      rows.applications = [application("approved")];
      expect(listed(await map())).toHaveLength(1);
      expect(written()).toEqual([]);

      // The read fails while three ask: one read, so one line, with the reason.
      vi.resetModules();
      rows.fails = true;
      const mod = await import("./_core/crawler-map");
      for (const c of await Promise.all([mod.getMapContent(), mod.getMapContent(), mod.getMapContent()])) expect(lines(c)).toBe(FIXED);
      expect(rows.asked).toBe(2);
      expect(written()).toEqual([["[crawler-map] no answer from the project list:", "database unavailable"]]);
    } finally {
      log.mockRestore();
    }
  });

  it("the pattern for a promise catches the sentences it is there for", () => {
    for (const sentence of ["The projects are listed below.", "2 land projects are on the map.", "Each project links to its own page.", "13 projects"]) {
      expect(PROMISES_PROJECTS.test(sentence), sentence).toBe(true);
    }
  });
});

describe("what a request for /map costs", () => {
  it("asks the database one question, and everyone who asks while it is out shares the answer", async () => {
    let letGo: () => void = () => {};
    rows.hold = new Promise<void>((done) => {
      letGo = done;
    });
    rows.applications = [application("approved")];
    const mod = await import("./_core/crawler-map");
    const asked = [mod.getMapContent(), mod.getMapContent(), mod.getMapContent()];
    try {
      await vi.waitFor(() => {
        expect(rows.asked).toBe(1);
      });
    } finally {
      letGo();
    }
    for (const c of await Promise.all(asked)) expect(listed(c)).toHaveLength(1);
    // And none while the answer is held.
    await mod.getMapContent();
    expect(rows.asked).toBe(1);
  });

  it("holds an answer ten minutes, and asks again after half a minute when there was none", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-31T12:00:00Z"));
      rows.applications = [application("approved")];
      const mod = await import("./_core/crawler-map");
      await mod.getMapContent();
      vi.setSystemTime(new Date("2026-12-31T12:09:59Z"));
      await mod.getMapContent();
      expect(rows.asked).toBe(1);
      vi.setSystemTime(new Date("2026-12-31T12:10:01Z"));
      await mod.getMapContent();
      expect(rows.asked).toBe(2);

      // Now the read fails: no answer is held for half a minute only.
      rows.fails = true;
      vi.setSystemTime(new Date("2026-12-31T12:20:02Z"));
      expect(lines(await mod.getMapContent())).toBe(FIXED);
      expect(rows.asked).toBe(3);
      // The shorter wait is set once the answer is in.
      await Promise.resolve();
      rows.fails = false;
      vi.setSystemTime(new Date("2026-12-31T12:20:31Z"));
      expect(lines(await mod.getMapContent())).toBe(FIXED);
      expect(rows.asked).toBe(3);
      vi.setSystemTime(new Date("2026-12-31T12:20:33Z"));
      expect(listed(await mod.getMapContent())).toHaveLength(1);
      expect(rows.asked).toBe(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it("holds an answer with no project in it ten minutes, as it holds any answer", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-31T12:00:00Z"));
      // No application is stored: the database answers, with nothing to list.
      const mod = await import("./_core/crawler-map");
      expect(lines(await mod.getMapContent())).toBe(FIXED);
      // A shorter wait would be set once the answer is in.
      await Promise.resolve();
      vi.setSystemTime(new Date("2026-12-31T12:09:59Z"));
      await mod.getMapContent();
      expect(rows.asked).toBe(1);
      vi.setSystemTime(new Date("2026-12-31T12:10:01Z"));
      await mod.getMapContent();
      expect(rows.asked).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives up on a read past its limit once for everyone, and asks again half a minute later", async () => {
    rows.applications = [application("approved")];
    // The database takes each question and never answers.
    rows.hold = new Promise<void>(() => {});
    const mod = await import("./_core/crawler-map");
    vi.useFakeTimers();
    try {
      // Each request is seen to be answered before its words are waited for.
      const answered = { first: false, next: false };
      const first = mod.getMapContent().then((c) => {
        answered.first = true;
        return c;
      });
      await vi.advanceTimersByTimeAsync(mod.MAP_READ_LIMIT_MS);
      expect(answered.first).toBe(true);
      expect(lines(await first)).toBe(FIXED);

      // Whoever asks next has the fixed words at once, with no wait of their own and no new question.
      const next = mod.getMapContent().then((c) => {
        answered.next = true;
        return c;
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(answered.next).toBe(true);
      expect(lines(await next)).toBe(FIXED);
      expect(rows.asked).toBe(1);

      // Half a minute after the read was given up, the question goes out again.
      await vi.advanceTimersByTimeAsync(29_999);
      void mod.getMapContent();
      expect(rows.asked).toBe(1);
      await vi.advanceTimersByTimeAsync(2);
      void mod.getMapContent();
      expect(rows.asked).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives up on the read before a program stops waiting for the page's words", async () => {
    const { MAP_READ_LIMIT_MS } = await import("./_core/crawler-map");
    // How long the server waits for a page's words: a person's browser, then a program.
    const waits = /\? ([\d_]+) : ([\d_]+);/.exec(readFileSync(resolve(__dirname, "_core/vite.ts"), "utf8").split("const waitsForWords")[1] ?? "");
    expect(waits, "the two waits in server/_core/vite.ts").not.toBeNull();
    const program = Number(waits![2].replace(/_/g, ""));
    expect(program).toBeGreaterThan(Number(waits![1].replace(/_/g, "")));
    expect(MAP_READ_LIMIT_MS).toBeGreaterThan(0);
    expect(MAP_READ_LIMIT_MS).toBeLessThan(program);
  });
});

describe("/map's own words", () => {
  const routeTable = readFileSync(resolve(__dirname, "_core/vite.ts"), "utf8");
  const row = routeTable.split("\n").find((line) => line.trimStart().startsWith('"/map":')) ?? "";
  const label = (pagePath: string) => HUB_PAGES.find((page) => page.path === pagePath)?.label;

  it("sets no title, description or structured data, so the page keeps the head the route table gives it", async () => {
    for (const list of [[], [application("approved")]]) {
      vi.resetModules();
      rows.applications = list;
      const c = await map();
      expect(c!.title).toBeUndefined();
      expect(c!.description).toBeUndefined();
      expect(c!.jsonld).toBeUndefined();
      expect(c!.robots).toBeUndefined();
    }
    expect(row).toContain(`description: ${JSON.stringify(PAGE_DESCRIPTIONS["/map"])}`);
  });

  it("opens with the page's own description, under the label the hub's llms.txt gives the page", async () => {
    expect(label("/map")).toBe("Regenerative Land Map");
    expect(PAGE_DESCRIPTIONS["/map"]).toBe("Explore a living map of regenerative land projects and organizations across the globe.");
    const body = words(await map());
    expect(body).toMatch(new RegExp(`<h1>${label("/map")}</h1>\\s*<p>${PAGE_DESCRIPTIONS["/map"].replace(/[.]/g, "\\.")}</p>`));
    // The heading is the name the page's title opens with.
    expect(row).toContain(`title: "${label("/map")}: ReGen Civics"`);
  });

  it("closes on the public list and on /land, each under the label that file gives it", async () => {
    expect(label("/land")).toBe("Land projects");
    expect(FEED_LINKS.projects.label).toBe("Land projects, as JSON");
    expect(words(await map())).toMatch(
      new RegExp(`<p><a href="${SITE}${FEED_LINKS.projects.path}">${FEED_LINKS.projects.label}</a>\\. <a href="${SITE}/land">${label("/land")}</a>\\.</p>\\s*</article>`),
    );
  });

  it("is a page with words: the resolver builds it, and the list of pages without words does not hold it", () => {
    const crawler = readFileSync(resolve(__dirname, "_core/crawler-content.ts"), "utf8");
    expect(crawler.slice(crawler.indexOf("export async function resolveCrawlerContent("))).toContain('reqPath === "/map"');
    expect(NO_WORDS_YET).not.toContain("/map");
  });

  it("passes the fund gate's checks as served, and its file is one the gate reads for typed counts", async () => {
    expect(SUMMARY_SURFACES).toContain("server/_core/crawler-map.ts");
    for (const list of [[], [application("approved"), application("active", { id: 52, projectName: "Oak Hollow", location: "Lugo, Spain", country: "Spain" })]]) {
      vi.resetModules();
      rows.applications = list;
      const text = lines(await map());
      // The checks read the page's words: the three fixed lines, and with a list its heading and a line for each project.
      expect(text.split("\n")).toHaveLength(list.length ? list.length + 4 : 3);
      expect(checkGeneratedText("map.txt", text)).toEqual({ retired: [], g5: [], traction: [] });
    }
    // In words like these, a typed count is what the checks find.
    expect(checkGeneratedText("map.txt", `${FIXED}\n13 land projects are on the map.`).traction).toHaveLength(1);
  });
});
