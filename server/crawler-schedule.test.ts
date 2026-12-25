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
 *
 * The rows and the pause switches are each kept five minutes, so a series
 * that is paused or brought back shows on the page within five.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ACCEPTANCE_LINE } from "@shared/applicationWindow";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import { SEASON_ONE } from "@shared/regenYear";
import { emailText } from "./test-fixtures/emailText";
// @ts-expect-error plain .mjs module, typed loosely on purpose
import { findTraction } from "../scripts/check-fund-claims.mjs";

const rows = vi.hoisted(() => ({ value: [] as unknown[], asked: 0, hold: null as Promise<void> | null }));
/** The pause switches on Admin > Events, and how often they were asked. */
const pause = vi.hoisted(() => ({ read: async (): Promise<unknown> => ({ season2: false, open_access: false }), asked: 0 }));
/** Where the Season's weeks stand, and how often that was asked. */
const season = vi.hoisted(() => ({ read: async (): Promise<unknown> => ({ phase: "running", ran: [], week: null, next: null, setByHand: false }), asked: 0 }));
/** Whether there is a database to ask. */
const database = vi.hoisted(() => ({ there: true }));

vi.mock("./db", () => ({
  // With no database the reader has no answer at all.
  getDb: async () => (database.there ? {} : null),
  getUpcomingEventsSnapshot: async () => {
    rows.asked++;
    // A case may hold the rows read open, to see what else is asked meanwhile.
    if (rows.hold) await rows.hold;
    return rows.value;
  },
}));
vi.mock("./lib/livePause", () => ({
  livePauseStatus: () => {
    pause.asked++;
    return pause.read();
  },
}));
// The Season's own module brings in its letters and its sync; only its reading is needed here.
vi.mock("./lib/seasonSchedule", () => ({
  seasonStanding: () => {
    season.asked++;
    return season.read();
  },
}));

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

const RUNNING = { phase: "running", ran: [], week: null, next: null, setByHand: false };

beforeEach(() => {
  rows.value = [];
  rows.asked = 0;
  rows.hold = null;
  setPause(false, false);
  season.read = async () => RUNNING;
  pause.asked = 0;
  season.asked = 0;
  database.there = true;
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
    // The notice stands alone: the line for a calendar that is merely empty is not beside it.
    expect(words(c)).not.toContain("No sessions are currently scheduled");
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

describe("/schedule and a switch that is flipped", () => {
  it("shows a pause within five minutes, and asks for the rows and the switches together", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-24T12:00:00Z"));
      rows.value = [OPEN_ACCESS, EPISODE];
      const mod = await import("./_core/crawler-content");
      const before = words(await mod.getScheduleContent());
      expect(before).toContain("Week 7: Tokenomics Part 1");
      expect(before).not.toMatch(/pause/i);

      // An admin pauses Season Two. Four minutes on, the answer in hand is still the old one.
      setPause(true, false);
      vi.setSystemTime(new Date("2026-12-24T12:04:00Z"));
      expect(words(await mod.getScheduleContent())).toContain("Week 7: Tokenomics Part 1");
      expect(pause.asked).toBe(1);
      expect(rows.asked).toBe(1);

      // Past five minutes the switches and the rows are asked again, and the page says so.
      vi.setSystemTime(new Date("2026-12-24T12:05:01Z"));
      const after = words(await mod.getScheduleContent());
      expect(after).toContain("Season Two is on pause.");
      expect(after).not.toContain("Tokenomics");
      expect(after).toContain("ReGen Civics Open Access Session");
      expect(pause.asked).toBe(2);
      expect(rows.asked).toBe(2);

      // Both are kept again, for the next five minutes.
      vi.setSystemTime(new Date("2026-12-24T12:10:00Z"));
      await mod.getScheduleContent();
      expect(pause.asked).toBe(2);
      expect(rows.asked).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("lists a series that is brought back within five minutes, where it said nothing was scheduled for up to ten", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-24T12:00:00Z"));
      // Every call is paused. A pause cancels its sessions, so the rows read finds none.
      setPause(true, true);
      rows.value = [];
      const mod = await import("./_core/crawler-content");
      expect(words(await mod.getScheduleContent())).toContain(LIVE_PAUSE_NOTICE.heading);

      // A minute later an admin brings both series back, and their sessions are open again.
      vi.setSystemTime(new Date("2026-12-24T12:01:00Z"));
      setPause(false, false);
      rows.value = [OPEN_ACCESS, EPISODE];
      // Inside five minutes the answer in hand still stands, whole: the pause, and no session.
      vi.setSystemTime(new Date("2026-12-24T12:04:59Z"));
      const kept = words(await mod.getScheduleContent());
      expect(kept).toContain(LIVE_PAUSE_NOTICE.heading);
      expect(kept).not.toContain("No sessions are currently scheduled");

      // Past five minutes both are asked again, and the sessions are listed.
      vi.setSystemTime(new Date("2026-12-24T12:05:01Z"));
      const back = words(await mod.getScheduleContent());
      expect(back).toContain("ReGen Civics Open Access Session");
      expect(back).toContain("Week 7: Tokenomics Part 1");
      expect(back).not.toMatch(/pause|No sessions are currently scheduled|Nothing scheduled/i);
      expect(pause.asked).toBe(2);
      expect(rows.asked).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("is no page at all when the rows cannot be read", async () => {
    rows.value = null as never;
    const mod = await import("./_core/crawler-content");
    expect(await mod.getScheduleContent()).toBeNull();
  });

  it("is put together from the rows and the switches it is given", async () => {
    const { scheduleContent } = await import("./_core/crawler-content");
    const both = [OPEN_ACCESS, EPISODE] as never;
    expect(words(scheduleContent(both, { season2: false, open_access: false }))).toContain("Week 7: Tokenomics Part 1");
    expect(words(scheduleContent(both, { season2: true, open_access: false }))).not.toContain("Tokenomics");
    // With no answer about the switches, the dated rows still stand and no pause is said.
    const unknown = words(scheduleContent(both, null));
    expect(unknown).toContain("Week 7: Tokenomics Part 1");
    expect(unknown).not.toMatch(/pause/i);
  });
});

describe("/schedule and the reads behind it, held open", () => {
  /** A promise a case lets go of when it has seen enough. */
  function holding() {
    let letGo: () => void = () => {};
    const held = new Promise<void>((done) => {
      letGo = done;
    });
    return { held, letGo: () => letGo() };
  }

  it("has asked for the rows and the switches while neither has answered", async () => {
    // Asked one after the other, in either order, only the first would be out.
    const { held, letGo } = holding();
    rows.hold = held;
    rows.value = [OPEN_ACCESS];
    pause.read = () => held.then(() => ({ season2: false, open_access: false }));
    const mod = await import("./_core/crawler-content");
    const content = mod.getScheduleContent();
    try {
      await vi.waitFor(() => {
        expect(rows.asked).toBe(1);
        expect(pause.asked).toBe(1);
      });
    } finally {
      letGo();
    }
    expect(words(await content)).toContain("ReGen Civics Open Access Session");
    expect(rows.asked).toBe(1);
    expect(pause.asked).toBe(1);
  });

  it("has asked the switches and the Season while neither has answered", async () => {
    const { held, letGo } = holding();
    pause.read = () => held.then(() => ({ season2: true, open_access: false }));
    season.read = () => held.then(() => RUNNING);
    const mod = await import("./_core/crawler-content");
    const reading = mod.readLiveSessions();
    try {
      await vi.waitFor(() => {
        expect(pause.asked).toBe(1);
        expect(season.asked).toBe(1);
      });
    } finally {
      letGo();
    }
    expect(await reading).toEqual({ pause: { season2: true, open_access: false }, season: RUNNING });
    expect(pause.asked).toBe(1);
    expect(season.asked).toBe(1);
  });
});

describe("/schedule keeps its page's own title", () => {
  it.each([
    ["with a session ahead", [OPEN_ACCESS, EPISODE]],
    ["with nothing ahead", []],
  ])("%s: the words give no title of their own, so the route's stands", async (_state, value) => {
    rows.value = value;
    const c = await fresh();
    expect(c).not.toBeNull();
    expect(c!.title).toBeUndefined();
    expect(JSON.stringify(c)).not.toContain('"title":"Upcoming sessions"');
  });
});

describe("where the live sessions stand: the one read every page shares", () => {
  const load = () => import("./_core/crawler-content");

  it("asks the two switches and the Season together, once, however many pages ask", async () => {
    setPause(true, false);
    const mod = await load();
    const [a, b] = await Promise.all([mod.readLiveSessions(), mod.readLiveSessions()]);
    await mod.getScheduleContent();
    const c = await mod.readLiveSessions();
    expect(a).toEqual({ pause: { season2: true, open_access: false }, season: RUNNING });
    expect(b).toBe(a);
    expect(c).toBe(a);
    expect(pause.asked).toBe(1);
    expect(season.asked).toBe(1);
  });

  it("has no answer with no database, where the switches would otherwise read as running", async () => {
    database.there = false;
    const mod = await load();
    expect(await mod.readLiveSessions()).toEqual({ pause: null, season: null });
    expect(await mod.readLiveSessions()).toEqual(mod.NO_LIVE_ANSWER);
    expect(pause.asked).toBe(0);
    expect(season.asked).toBe(0);
  });

  it("keeps the part that answered when the other read fails", async () => {
    pause.read = async () => { throw new Error("no answer"); };
    const mod = await load();
    expect(await mod.readLiveSessions()).toEqual({ pause: null, season: RUNNING });

    vi.resetModules();
    setPause(false, true);
    season.read = () => { throw new Error("no rows"); };
    expect(await (await load()).readLiveSessions()).toEqual({ pause: { season2: false, open_access: true }, season: null });
  });

  it("gives up on a read that takes longer than two seconds", async () => {
    pause.read = () => new Promise(() => {});
    const mod = await load();
    const started = Date.now();
    expect(await mod.readLiveSessions()).toEqual({ pause: null, season: null });
    expect(Date.now() - started).toBeLessThan(4000);
  }, 15_000);

  it("keeps a whole answer for five minutes, and asks again after half a minute when a part was missing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-24T12:00:00Z"));
      const mod = await load();
      await mod.readLiveSessions();
      vi.setSystemTime(new Date("2026-12-24T12:04:59Z"));
      await mod.readLiveSessions();
      expect(pause.asked).toBe(1);
      vi.setSystemTime(new Date("2026-12-24T12:05:01Z"));
      await mod.readLiveSessions();
      expect(pause.asked).toBe(2);

      // Now the Season's read fails: the answer is kept for half a minute only.
      season.read = async () => { throw new Error("no rows"); };
      vi.setSystemTime(new Date("2026-12-24T12:10:02Z"));
      expect((await mod.readLiveSessions()).season).toBeNull();
      expect(pause.asked).toBe(3);
      // The shorter wait is set once the answer is in.
      await Promise.resolve();
      vi.setSystemTime(new Date("2026-12-24T12:10:20Z"));
      await mod.readLiveSessions();
      expect(pause.asked).toBe(3);
      vi.setSystemTime(new Date("2026-12-24T12:10:33Z"));
      await mod.readLiveSessions();
      expect(pause.asked).toBe(4);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("what a page may say of a series", () => {
  const load = () => import("./_core/crawler-content");
  /** The catalog's Open Access dates run from May 2026 to April 2027 (shared/sessionClock.ts). */
  const WHILE_DATED = new Date("2026-12-24T12:00:00Z");
  const AFTER_THE_LAST = new Date("2027-06-01T12:00:00Z");
  const standing = (phase: string) => ({ ...RUNNING, phase }) as never;

  it("Open Access: a call is ahead only while the switch reads running and the catalog holds a date to come", async () => {
    const { openCalls } = await load();
    const on = { pause: { season2: false, open_access: false }, season: null };
    const off = { pause: { season2: false, open_access: true }, season: null };
    expect(openCalls(on, WHILE_DATED)).toBe("ahead");
    expect(openCalls(on, AFTER_THE_LAST)).toBe("none");
    expect(openCalls(off, WHILE_DATED)).toBe("paused");
    expect(openCalls(off, AFTER_THE_LAST)).toBe("paused");
    expect(openCalls({ pause: null, season: standing("running") }, WHILE_DATED)).toBe("unknown");
    // Season Two's switch has no say over the Open Access calls.
    expect(openCalls({ pause: { season2: true, open_access: false }, season: standing("paused") }, WHILE_DATED)).toBe("ahead");
  });

  it("Season Two: a session is ahead only while the Season reads running or about to start", async () => {
    const { seasonCalls } = await load();
    const on = { season2: false, open_access: false };
    expect(seasonCalls({ pause: on, season: standing("running") })).toBe("ahead");
    expect(seasonCalls({ pause: on, season: standing("before") })).toBe("ahead");
    expect(seasonCalls({ pause: on, season: standing("paused") })).toBe("paused");
    expect(seasonCalls({ pause: on, season: standing("between") })).toBe("none");
    expect(seasonCalls({ pause: on, season: standing("finished") })).toBe("none");
    expect(seasonCalls({ pause: on, season: standing("unknown") })).toBe("unknown");
    // The switches alone do not say a session is ahead.
    expect(seasonCalls({ pause: on, season: null })).toBe("unknown");
  });

  it("puts a pause in the site's own words: its notice when every series is paused, one sentence when one is", async () => {
    const { pausedHtml } = await load();
    const both = pausedHtml({ season2: true, open_access: true }, "open_access");
    expect(both).toContain(LIVE_PAUSE_NOTICE.heading);
    expect(both).toContain(LIVE_PAUSE_NOTICE.body);
    expect(both).toContain(`<a href="https://regencivics.earth${LIVE_PAUSE_NOTICE.recordingsHref}">${LIVE_PAUSE_NOTICE.recordingsLabel}</a>`);
    expect(pausedHtml({ season2: true, open_access: true }, "season2")).toBe(both);
    expect(pausedHtml({ season2: false, open_access: true }, "open_access")).toMatch(/^The Open Access Sessions are on pause\. /);
    expect(pausedHtml({ season2: true, open_access: false }, "season2")).toMatch(/^Season Two is on pause\. /);
    // Nothing for a series that runs, and nothing with no answer.
    expect(pausedHtml({ season2: true, open_access: false }, "open_access")).toBe("");
    expect(pausedHtml(null, "season2")).toBe("");
    expect(pausedHtml(null, "open_access")).toBe("");
  });
});

describe("the fixed entries, which are written at build and read no switch", () => {
  const source = readFileSync(resolve(__dirname, "_core/crawler-content.ts"), "utf8");
  const table = source.slice(source.indexOf("const PAGE_CONTENT"), source.indexOf("export function getStaticPageContent"));
  const paths = [...table.matchAll(/^  "(\/[^"]*)": \{$/gm)].map((m) => m[1]);
  /** A sentence that says a session is ahead, running, or held on a rhythm, or that tells a reader to follow or watch one. */
  const PROMISES_A_SESSION =
    /upcoming sessions?|open sessions?|follow along|watch the sessions|join (?:the|a|an) (?:call|session)|sessions? (?:run|are running|meet|stream)|Design Season runs|runs to the December|\bweekly\b|\bmonthly\b|next (?:dated )?(?:session|call)|on pause/i;

  it("finds the fixed entries, so the check below has something to read", () => {
    expect(paths.length).toBeGreaterThanOrEqual(25);
    for (const path of ["/", "/seasons", "/connect", "/apply", "/land"]) expect(paths).toContain(path);
    // The pages that speak of sessions are no longer fixed entries.
    for (const path of ["/play", "/season2", "/season-schedule", "/schedule", "/campaigns"]) expect(paths).not.toContain(path);
  });

  it("the pattern would catch each line that used to promise a session", () => {
    for (const line of [
      "join an open session first",
      "the upcoming sessions",
      "You can follow along live",
      "its 13-week Design Season runs to the December solstice",
      "New ones are announced in the newsletter and at the open sessions.",
      "Open Access Sessions run monthly",
      "Next dated call",
      // What being accepted means, while a Season takes rolling applications.
      ACCEPTANCE_LINE,
      "From there it's up to each village and project to follow along, watch the sessions, and do the parts your project needs",
    ]) {
      expect(PROMISES_A_SESSION.test(line), line).toBe(true);
    }
    expect(ACCEPTANCE_LINE).toMatch(/follow along, watch the sessions/);
  });

  it("not one of them promises a session", async () => {
    const { getStaticPageContent } = await import("./_core/crawler-content");
    for (const path of paths) {
      const entry = getStaticPageContent(path);
      expect(entry, path).not.toBeNull();
      expect(emailText(entry!.bodyHtml), path).not.toMatch(PROMISES_A_SESSION);
    }
  });

  it.each([
    ["while Season 2 takes rolling applications, when the status says to watch the sessions", "2026-12-24T12:00:00Z", /applications are open and rolling until the crowdpooling round opens on March 20\. We review them as they come in and email you as we go\./, true],
    ["in a Design Season with no rolling intake, when the status says to follow along live", "2027-10-15T12:00:00Z", /applications are closed\. If your project is ready/, true],
    ["in the Rest Season, while review is open", "2027-07-10T12:00:00Z", /applications are open until/, false],
    ["in the Build Season, while applications are held", "2027-04-10T12:00:00Z", /applications are closed\. You can apply anytime/, false],
  ] as [string, string, RegExp, boolean][])("on any date, not one of them promises a session: %s", async (_when, date, says, statusSpeaksOfSessions) => {
    // The applications status two entries print is worked out from the date when the server starts.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(date) });
    try {
      vi.resetModules();
      const { getStaticPageContent } = await import("./_core/crawler-content");
      const { APPLICATIONS_STATUS } = await import("../shared/applicationWindow");
      for (const path of paths) expect(emailText(getStaticPageContent(path)!.bodyHtml), path).not.toMatch(PROMISES_A_SESSION);
      for (const path of ["/apply", "/seasons"]) {
        const text = emailText(getStaticPageContent(path)!.bodyHtml);
        expect(text, path).toMatch(says);
        // The sentence on what being accepted means tells a project to watch the sessions. It is never in a fixed entry.
        expect(text, path).not.toContain("Being accepted means");
      }
      // The status itself speaks of the sessions in two of the four, which is why the entries do not print it whole then.
      expect(PROMISES_A_SESSION.test(APPLICATIONS_STATUS)).toBe(statusSpeaksOfSessions);
    } finally {
      vi.useRealTimers();
      vi.resetModules();
    }
  });

  it("today's status is one of the two that speak of the sessions, and the two entries print the open line alone", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T12:00:00Z") });
    try {
      vi.resetModules();
      const { getStaticPageContent } = await import("./_core/crawler-content");
      const { APPLICATIONS_HEADLINE, APPLICATIONS_STATUS } = await import("../shared/applicationWindow");
      expect(APPLICATIONS_STATUS).toBe(`${APPLICATIONS_HEADLINE} ${ACCEPTANCE_LINE}`);
      for (const path of ["/apply", "/seasons"]) {
        const text = emailText(getStaticPageContent(path)!.bodyHtml);
        expect(text, path).toContain(APPLICATIONS_HEADLINE);
        expect(text, path).not.toContain(ACCEPTANCE_LINE);
        expect(text, path).not.toMatch(/watch the sessions|follow along/);
      }
    } finally {
      vi.useRealTimers();
      vi.resetModules();
    }
  });

  it("not one of them states a count of projects, players or members, apart from the Season One record", async () => {
    // The fund-claims gate reads source files, where a number that arrives
    // through a constant is not a number yet. This reads the words as served.
    // The Season One record (shared/regenYear.ts) may appear, as it may in
    // server/crawler-serving.test.ts: every other count stays out.
    const { getStaticPageContent } = await import("./_core/crawler-content");
    const record = new Set([SEASON_ONE.applied, SEASON_ONE.presented, SEASON_ONE.selected].map((n) => `${n} land projects`));
    // The words once: the block is on the page twice (wrapForInjection).
    const counts = (path: string) =>
      (findTraction(`${path}.html`, words(getStaticPageContent(path))) as { match: string }[]).map((hit) => hit.match);
    const found = paths.flatMap((path) => counts(path).filter((match) => !record.has(match)).map((match) => `${path}: ${match}`));
    expect(found).toEqual([]);
    // The rule does see the record where it is served, so the check above reads real words.
    expect(counts("/seasons")).toEqual([`${SEASON_ONE.applied} land projects`]);
    expect(counts("/opportunity")).toEqual([`${SEASON_ONE.applied} land projects`]);
    // And it would see a count written into an entry.
    expect((findTraction("/land.html", "42 land projects in the network") as { match: string }[]).map((hit) => hit.match)).toEqual(["42 land projects"]);
  });

  it("/connect still links to the schedule, by its name", async () => {
    const { getStaticPageContent } = await import("./_core/crawler-content");
    expect(getStaticPageContent("/connect")!.bodyHtml).toContain('<a href="/schedule">the schedule</a>');
  });

  it("/seasons says when Season 2 opened, and no longer how long its sessions run", async () => {
    const { getStaticPageContent } = await import("./_core/crawler-content");
    const text = getStaticPageContent("/seasons")!.bodyHtml;
    expect(text).toContain("Season 2 opened at the September 2026 equinox with a public Selection Day. The cohort and every community project");
    expect(text).not.toMatch(/December solstice/);
  });
});
