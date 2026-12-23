/**
 * /schedule for a non-executing agent.
 *
 * This route is first in the rewritten plan for one measured reason: the phase
 * -2 baseline asked four models and ChatGPT the four funnel questions, 36
 * answers, and not one came back with a date. A dated session is the only
 * object an agent can put on a calendar; "explore our ecosystem" is not. The
 * sessions were in production for humans and invisible to agents.
 *
 * The db module is mocked so this runs with no database, which also lets the
 * past-event and empty cases be asserted deterministically rather than
 * depending on whatever happens to be scheduled today.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import { emailText } from "./test-fixtures/emailText";

const rows = vi.hoisted(() => ({ value: [] as unknown[] }));
/** The pause switches on Admin > Events. */
const pause = vi.hoisted(() => ({ read: async () => ({ season2: false, open_access: false }) }));

vi.mock("./db", () => ({
  getUpcomingEventsSnapshot: async () => rows.value,
}));
vi.mock("./lib/livePause", () => ({ livePauseStatus: () => pause.read() }));

const { getScheduleContent } = await import("./_core/crawler-content");

/** The JSON-LD Event nodes, unwrapped from the ItemList. */
function events(jsonld: unknown) {
  const list = (jsonld as { itemListElement?: { item: Record<string, unknown> }[] })
    .itemListElement;
  return (list ?? []).map((l) => l.item);
}

const soon = new Date("2027-03-18T17:00:00.000Z");
const later = new Date("2027-04-15T17:00:00.000Z");

const OPEN_ACCESS = { id: 1, title: "ReGen Civics Open Access Session", description: null, type: "open", startTime: soon, endTime: null, status: "upcoming", season: "Open", episodeNumber: null };
const EPISODE = { id: 2, title: "Week 7: Tokenomics Part 1", description: null, type: "episode", startTime: later, endTime: null, status: "upcoming", season: "Season 2", episodeNumber: 7 };

beforeEach(() => {
  rows.value = [];
  setPause(false, false);
  // getScheduleContent caches for ten minutes, so each test needs its own
  // module state. Resetting the registry is cheaper than exporting a cache
  // clearer that only tests would ever call.
  vi.resetModules();
});

async function fresh() {
  const mod = await import("./_core/crawler-content");
  return mod.getScheduleContent();
}

function setPause(season2: boolean, open_access: boolean) {
  pause.read = async () => ({ season2, open_access });
}

/** The words, once: the block is on the page twice (wrapForInjection). */
const words = (c: { bodyHtml: string } | null) => emailText(c!.bodyHtml.match(/<article>[\s\S]*?<\/article>/)![0]);
const RECORDINGS = "[https://regencivics.earth/recordings]";

describe("/schedule crawler content", () => {
  it("puts a real date in the prose and an ISO date in the JSON-LD", async () => {
    rows.value = [
      {
        id: 1,
        title: "Open Access Session",
        description: "A monthly open call.",
        type: "open",
        startTime: soon,
        endTime: null,
        status: "upcoming",
        season: null,
        episodeNumber: null,
      },
    ];
    const c = await fresh();
    expect(c).not.toBeNull();

    // The readable form, for a model lifting prose.
    expect(c!.bodyHtml).toContain("March 18, 2027");
    // The machine form, for a model reading structured data. Both are the same
    // instant; a mismatch between them is the failure worth catching.
    expect(events(c!.jsonld)[0].startDate).toBe(soon.toISOString());
    expect(events(c!.jsonld)[0]["@type"]).toBe("Event");
  });

  it("names the next session in the opening sentence", async () => {
    rows.value = [
      { id: 1, title: "Season Two, episode 4", description: null, type: "episode", startTime: soon, endTime: null, status: "upcoming", season: "Season Two", episodeNumber: 4 },
      { id: 2, title: "Open Access Session", description: null, type: "open", startTime: later, endTime: null, status: "upcoming", season: null, episodeNumber: null },
    ];
    const c = await fresh();
    // Answer-first: the first thing an agent reads is the next dated thing,
    // not a paragraph about what a session is.
    expect(c!.bodyHtml).toMatch(/next session is Season Two, episode 4 on Thursday, March 18, 2027/);
  });

  it("never puts a meeting link in the payload", async () => {
    // An agent that hands a stranger a live Zoom url has routed round the
    // registration step, which is the only gate between a cold query and a
    // room with people in it.
    rows.value = [
      { id: 1, title: "Open Access Session", description: null, type: "open", startTime: soon, endTime: null, status: "upcoming", season: null, episodeNumber: null, zoomUrl: "https://zoom.us/j/secret" },
    ];
    const c = await fresh();
    expect(c!.bodyHtml).not.toContain("zoom.us");
    expect(JSON.stringify(c!.jsonld)).not.toContain("zoom.us");
    expect(events(c!.jsonld)[0].location).toEqual({
      "@type": "VirtualLocation",
      url: "https://regencivics.earth/schedule",
    });
  });

  it("says so plainly when nothing is scheduled, and promises no rhythm and no dates", async () => {
    // The empty case has to read as "nothing scheduled", never as a page that
    // failed to load. An agent told nothing is on can say so; an agent handed
    // an empty shell invents.
    const c = await fresh();
    expect(words(c)).toContain(`No sessions are currently scheduled. Recordings of past sessions ${RECORDINGS} are free to watch.`);
    expect(words(c)).not.toMatch(/monthly|weekly|new dates|next dates|upcoming|pause/i);
    expect(events(c!.jsonld)).toHaveLength(0);
  });

  it("while every call is paused, reads the site's own notice and points to the recordings", async () => {
    setPause(true, true);
    const c = await fresh();
    expect(words(c)).toContain(`${LIVE_PAUSE_NOTICE.heading}. ${LIVE_PAUSE_NOTICE.body}`);
    expect(words(c)).toContain(`${LIVE_PAUSE_NOTICE.recordingsLabel} ${RECORDINGS}`);
    expect(words(c)).not.toMatch(/monthly|weekly|new dates|next dates|upcoming/i);
    expect(events(c!.jsonld)).toHaveLength(0);
  });

  it("while only Season Two is paused, says that, and still lists the Open Access Session", async () => {
    setPause(true, false);
    // A week the catalog added since the pause began, not cancelled yet.
    rows.value = [OPEN_ACCESS, EPISODE];
    const c = await fresh();
    expect(words(c)).toMatch(/^Upcoming ReGen Civics sessions\nThe next session is ReGen Civics Open Access Session on Thursday, March 18, 2027/);
    expect(words(c)).toContain("Season Two is on pause.");
    expect(words(c)).toContain("Open Access Sessions run monthly.");
    expect(words(c)).not.toMatch(/weekly|Tokenomics/);
    expect(words(c)).not.toContain(LIVE_PAUSE_NOTICE.heading);
    expect(events(c!.jsonld)).toHaveLength(1);
  });

  it("while only the Open Access Sessions are paused, says that, and still lists Season Two", async () => {
    setPause(false, true);
    rows.value = [EPISODE];
    const c = await fresh();
    expect(words(c)).toContain("The Open Access Sessions are on pause.");
    expect(words(c)).toContain("Season Two episodes run weekly through the incubator cohort.");
    expect(words(c)).not.toMatch(/monthly/);
  });

  it("with both on the calendar, says how often each runs", async () => {
    rows.value = [OPEN_ACCESS, EPISODE];
    expect(words(await fresh())).toContain(
      "Sessions are open calls anyone can join: Open Access Sessions run monthly, and Season Two episodes run weekly through the incubator cohort.",
    );
  });

  it("says nothing about a pause when it cannot tell", async () => {
    pause.read = async () => { throw new Error("no answer"); };
    rows.value = [OPEN_ACCESS];
    const c = await fresh();
    expect(words(c)).toContain("The next session is ReGen Civics Open Access Session");
    expect(words(c)).not.toMatch(/pause/i);
  });

  it("is described in search by one sentence, on the server and in the app, that is true whether or not a session is dated", () => {
    const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");
    const served = read("server/_core/vite.ts").match(/"\/schedule":\s*\{[^}]*?description: "([^"]+)"/)?.[1];
    const inApp = read("client/src/components/SEO.tsx").match(/\n  schedule: \{[^}]*?description: '([^']+)'/)?.[1];
    expect(served).toBe("ReGen Civics community sessions: the dates of any ahead, and recordings of past ones, free to watch.");
    expect(inApp).toBe(served);
  });

  it("escapes a title, so an event name cannot inject markup", async () => {
    rows.value = [
      { id: 1, title: '</h3><script>x</script>', description: null, type: "open", startTime: soon, endTime: null, status: "upcoming", season: null, episodeNumber: null },
    ];
    const c = await fresh();
    expect(c!.bodyHtml).not.toContain("<script>x</script>");
    expect(c!.bodyHtml).toContain("&lt;script&gt;");
  });
});
