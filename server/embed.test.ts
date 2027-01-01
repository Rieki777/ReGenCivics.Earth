/**
 * The embed pages over real HTTP, with hostile values in every input.
 *
 * The badge routes take ?name=, ?player= and ?org= straight from the link, and
 * the campaign widget prints a steward-written title and location. Until
 * 2026-09-25 all of them went into the HTML unescaped, so a crafted
 * regencivics.earth link rendered whatever markup it carried. What matters is
 * the bytes the page sends, so that is what this asserts.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { LIVE_PAUSE_NOTICE, LIVE_PAUSE_ONE } from "../shared/livePause";

const HOSTILE_TITLE = `<img src=x onerror="alert(1)">Hill Farm`;
const HOSTILE_PLACE = `</div><meta http-equiv="refresh" content="0;url=https://evil.example">`;

vi.mock("./db", () => ({
  // The widget reads the same progress inputs as every other surface.
  getCampaignProgressInputs: async (ids: number[]) =>
    new Map(ids.map((id) => [id, {
      items: [
        { id: 1, kind: "item", estimatedValue: 600, quantityWanted: 1, equipmentName: "Tractor" },
        { id: 2, kind: "role", capacityUnit: "count", estimatedValue: 400, quantityWanted: 1, roleTitle: "Cook" },
      ],
      rows: [{ campaignItemId: 1, status: "accepted", contributionType: "equipment", offerMode: "give", quantity: 1, value: 600, financialValue: 600, count: 1 }],
      lends: [],
      routes: [],
    }])),
  getDb: async () => ({
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => [
            { id: 7, applicationId: null, projectName: null, status: "active", isDemo: 0, currency: "USD", startedAt: new Date("2026-09-01"), durationDays: 90, title: HOSTILE_TITLE, location: HOSTILE_PLACE, financialTarget: 1000, pledgedTotal: 10 },
          ],
        }),
      }),
    }),
  }),
}));

/** What the live reading says (server/_core/crawler-content.ts). A test sets it. */
const reading = vi.hoisted(() => ({ now: { pause: null, season: null } as unknown }));
vi.mock("./_core/crawler-content", async (original) => ({
  ...(await original<typeof import("./_core/crawler-content")>()),
  readLiveSessions: async () => reading.now,
}));

const { registerEmbedRoutes, queryText, seasonWidgetBody } = await import("./routes/embed");

let server: Server;
let base: string;

beforeAll(async () => {
  const app = express();
  registerEmbedRoutes(app);
  await new Promise<void>((done) => {
    server = app.listen(0, "127.0.0.1", () => done());
  });
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
});

afterAll(async () => {
  if (server) await new Promise<void>((done) => server.close(() => done()));
});

const page = async (path: string) => (await fetch(`${base}${path}`)).text();

/** No tag the attacker wrote survives as a tag. (Escaped, "onerror=" is plain text.) */
function expectNoInjectedMarkup(html: string) {
  expect(html).not.toMatch(/<script/i);
  expect(html).not.toMatch(/<meta http-equiv/i);
  expect(html).not.toMatch(/<img/i);
  expect(html).not.toMatch(/<form/i);
  expect(html).not.toMatch(/<[a-z]+[^>]*\sonerror=/i);
}

describe("embed pages escape every value they print", () => {
  it("alliance badge: ?org= is escaped", async () => {
    const html = await page(`/embed/badge/alliance?org=${encodeURIComponent(`<script>alert(1)</script><form action="https://evil.example">`)}`);
    expectNoInjectedMarkup(html);
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("quest badge: ?name= and ?player= are escaped", async () => {
    const html = await page(
      `/embed/badge/quest/3?name=${encodeURIComponent(`<meta http-equiv="refresh" content="0;url=https://evil.example">`)}&player=${encodeURIComponent(`<img src=x onerror=alert(1)>`)}`,
    );
    expectNoInjectedMarkup(html);
    expect(html).toContain("&lt;meta http-equiv=&quot;refresh&quot;");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("quest badge: the route param in the default name is escaped", async () => {
    const html = await page(`/embed/badge/quest/${encodeURIComponent("<b>x</b>")}`);
    expect(html).not.toContain("<b>x</b>");
  });

  it("campaign widget: a steward-written title and location are escaped, in the body and the <title>", async () => {
    const html = await page("/embed/campaign/7");
    expectNoInjectedMarkup(html);
    expect(html).toContain("<title>&lt;img src=x onerror=&quot;alert(1)&quot;&gt;Hill Farm - ReGen Civics</title>");
    expect(html).toContain("&lt;/div&gt;&lt;meta http-equiv=&quot;refresh&quot;");
  });

  it("campaign widget: the two-line reading, one link to the project page, none of the old words", async () => {
    const html = await page("/embed/campaign/7");
    const inKind = html.indexOf("In-kind: 1 of 2 needs met");
    const money = html.indexOf("Money: $0 of $1,000");
    expect(inKind).toBeGreaterThan(-1);
    expect(money).toBeGreaterThan(inKind);
    expect(html).toContain('aria-valuetext="In-kind: 1 of 2 needs met"');
    expect(html).toContain(`href="https://regencivics.earth/project/c7-`);
    expect(html).toContain("?campaign=7");
    expect(html).toContain("See what's needed");
    expect(html).not.toMatch(/funded|Support This Project/i);
  });

  it("defaults still read plainly", async () => {
    expect(await page("/embed/badge/alliance")).toContain(">Alliance Partner</div>");
    expect(await page("/embed/badge/quest/2")).toContain("Quest 2");
  });
});

/** The Season's sessions follow a switch an admin flips with no deploy, so the widget follows the reading. */
describe("the Season widget", () => {
  const NOW = new Date("2027-01-10T12:00:00.000Z");
  const next = { week: 1, start: new Date("2027-01-12T15:30:00.000Z"), title: "Week 1" };
  const SAYS_IT_RUNS = /is Live|Join Now|\bdays\b/;
  const recordings = `href="https://regencivics.earth${LIVE_PAUSE_NOTICE.recordingsHref}"`;

  it("paused: says so, points to the recordings, and says nothing runs", () => {
    const html = seasonWidgetBody({ phase: "paused", next: null }, NOW);
    expect(html).toContain(LIVE_PAUSE_ONE.season2);
    expect(html).toContain(recordings);
    expect(html).toContain(LIVE_PAUSE_NOTICE.recordingsLabel);
    expect(html).not.toMatch(SAYS_IT_RUNS);
  });

  it("running: says the Season is live and offers to join", () => {
    const html = seasonWidgetBody({ phase: "running", next }, NOW);
    expect(html).toContain("Season 2 is Live");
    expect(html).toContain("Join Now");
    expect(html).not.toMatch(/on pause/);
  });

  it("before: counts down to the first session on the calendar", () => {
    const html = seasonWidgetBody({ phase: "before", next }, NOW);
    expect(html).toMatch(/>2<\/div><div[^>]*>days</);
    expect(html).toMatch(/>3<\/div><div[^>]*>hours</);
    expect(html).not.toMatch(/is Live|Join Now/);
    // With no first date there is nothing to count to.
    expect(seasonWidgetBody({ phase: "before", next: null }, NOW)).not.toMatch(SAYS_IT_RUNS);
  });

  it.each([
    ["between", "have no dates yet"],
    ["finished", "sessions are done"],
  ] as const)("%s: says what is true and points to the recordings", (phase, words) => {
    const html = seasonWidgetBody({ phase, next: null }, NOW);
    expect(html).toContain(words);
    expect(html).toContain(recordings);
    expect(html).not.toMatch(SAYS_IT_RUNS);
  });

  it("with no answer: names the Season and says nothing about its sessions", () => {
    for (const season of [null, { phase: "unknown", next: null } as const]) {
      const html = seasonWidgetBody(season, NOW);
      expect(html).toContain("Season 2 Incubator");
      expect(html).toContain("Learn More");
      expect(html).not.toMatch(/is Live|Join Now|on pause|no dates|\bdays\b/);
    }
  });

  it("as served: follows the reading, and is kept no longer than the reading is", async () => {
    reading.now = { pause: { season2: true, open_access: true }, season: { phase: "paused", ran: null, week: null, next: null, setByHand: false } };
    const res = await fetch(`${base}/embed/season`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    const html = await res.text();
    expect(html).toContain(LIVE_PAUSE_ONE.season2);
    expect(html).not.toMatch(SAYS_IT_RUNS);
    reading.now = { pause: null, season: null };
    expect(await page("/embed/season")).not.toMatch(/is Live|on pause/);
  });
});

describe("queryText", () => {
  it("caps length, trims, falls back on empty or non-string values", () => {
    expect(queryText("a".repeat(500), "x")).toHaveLength(80);
    expect(queryText("  Hill Farm  ", "x")).toBe("Hill Farm");
    expect(queryText("", "Alliance Partner")).toBe("Alliance Partner");
    expect(queryText(["a", "b"], "Fallback")).toBe("Fallback");
    expect(queryText(undefined, "<b>")).toBe("&lt;b&gt;");
  });
});
