/**
 * /play for a reader without JavaScript.
 *
 * The page ends on "Not sure where to start?" and a button that invites to an
 * open session only while one is ahead (client/src/components/SessionsButton.tsx).
 * The served words follow the same rule, in four states: a call ahead, the
 * calls paused, running with no date ahead, and no answer from the switch.
 * With no answer they say nothing about sessions at all.
 *
 * Until this change the words said "join an open session first" in every
 * state, through a pause that began on 2026-11-09, and called the earlier
 * tokens "the Fund tokens".
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { COOP } from "../shared/fund";
import { LIVE_PAUSE_NOTICE } from "../shared/livePause";

/** The pause switches, the Season's standing and the database, as the shared reader asks for them. */
const live = vi.hoisted(() => ({
  database: true,
  pause: async (): Promise<unknown> => ({ season2: false, open_access: false }),
  asked: 0,
}));

vi.mock("./db", () => ({ getDb: async () => (live.database ? {} : null) }));
vi.mock("./lib/livePause", () => ({
  livePauseStatus: () => {
    live.asked++;
    return live.pause();
  },
}));
vi.mock("./lib/seasonSchedule", () => ({
  seasonStanding: async () => ({ phase: "paused", ran: [], week: null, next: null, setByHand: false }),
}));

import { playContent, type CrawlerContent, type LiveSessions } from "./_core/crawler-content";

/** The catalog's Open Access dates run to April 2027 (shared/sessionClock.ts). */
const WHILE_DATED = new Date("2026-12-24T12:00:00Z");
const AFTER_THE_LAST = new Date("2027-06-01T12:00:00Z");

const RUNNING: LiveSessions = { pause: { season2: false, open_access: false }, season: null };
const OPEN_PAUSED: LiveSessions = { pause: { season2: false, open_access: true }, season: null };
const ALL_PAUSED: LiveSessions = { pause: { season2: true, open_access: true }, season: null };
const SEASON_PAUSED: LiveSessions = { pause: { season2: true, open_access: false }, season: null };
const NO_ANSWER: LiveSessions = { pause: null, season: null };

/** The off-screen copy of the words: what an HTML-fetching crawler reads. */
function words(c: CrawlerContent): string {
  return c.bodyHtml.match(/<div id="__crawler_content__"[^>]*>([\s\S]*)<\/div>/)?.[1] ?? "";
}

/** Any word about a session, a call, a pause or a recording. */
const ABOUT_SESSIONS = /session|\bcalls?\b|pause|recording|\blive\b|schedule|upcoming|weekly|monthly/i;
const INVITATION = '<a href="/schedule">join an open session first</a>';
const page = readFileSync(resolve(__dirname, "..", "client/src/pages/Play.tsx"), "utf8");

describe("/play and the Open Access calls", () => {
  it("invites to an open session while one is ahead, in the page's own words", () => {
    const text = words(playContent(RUNNING, WHILE_DATED));
    expect(text).toContain(`If you are not sure where to start, ${INVITATION}, or go straight to <a href="/quest">the quest board</a>.`);
    // The page's button carries the same words.
    expect(page).toContain('label="Join an Open Session First"');
    expect("Join an Open Session First".toLowerCase()).toBe("join an open session first");
    expect(text).not.toMatch(/pause|recording/i);
  });

  it("Season Two's pause does not take the invitation away: the Open Access calls have their own switch", () => {
    expect(words(playContent(SEASON_PAUSED, WHILE_DATED))).toContain(INVITATION);
  });

  it("while the Open Access calls are paused, says so in the site's words and invites to none", () => {
    const text = words(playContent(OPEN_PAUSED, WHILE_DATED));
    expect(text).not.toContain("join an open session");
    expect(text).toContain('If you are not sure where to start, go straight to <a href="/quest">the quest board</a>.');
    expect(text).toContain("<p>The Open Access Sessions are on pause. ");
    expect(text).toContain(`<a href="https://regencivics.earth${LIVE_PAUSE_NOTICE.recordingsHref}">`);
  });

  it("while every series is paused, carries the site's own notice", () => {
    const text = words(playContent(ALL_PAUSED, WHILE_DATED));
    expect(text).not.toContain("join an open session");
    expect(text).toContain(`<p>${LIVE_PAUSE_NOTICE.heading}. ${LIVE_PAUSE_NOTICE.body} `);
    expect(text).toContain(`>${LIVE_PAUSE_NOTICE.recordingsLabel}</a>.</p>`);
  });

  it("with the switch running and no date ahead, points to the recordings, as the page's button does", () => {
    const text = words(playContent(RUNNING, AFTER_THE_LAST));
    expect(text).not.toContain("join an open session");
    expect(text).not.toMatch(/pause/i);
    expect(text).toContain(`<p><a href="https://regencivics.earth${LIVE_PAUSE_NOTICE.recordingsHref}">Recordings of past sessions</a> are free to watch.</p>`);
  });

  it("with no answer from the switch, says nothing about sessions at all", () => {
    for (const now of [WHILE_DATED, AFTER_THE_LAST]) {
      const text = words(playContent(NO_ANSWER, now));
      expect(text).toContain('If you are not sure where to start, go straight to <a href="/quest">the quest board</a>.');
      expect(text).not.toMatch(ABOUT_SESSIONS);
      expect(text).not.toMatch(/<p>\s*<\/p>/);
    }
  });

  it("the pattern for a word about sessions would catch each line it guards against", () => {
    for (const line of [INVITATION, "The Open Access Sessions are on pause.", LIVE_PAUSE_NOTICE.heading, LIVE_PAUSE_NOTICE.recordingsLabel, "Recordings of past sessions"]) {
      expect(ABOUT_SESSIONS.test(line), line).toBe(true);
    }
  });
});

describe("/play in every state", () => {
  const states: [string, CrawlerContent][] = [
    ["a call ahead", playContent(RUNNING, WHILE_DATED)],
    ["the calls paused", playContent(OPEN_PAUSED, WHILE_DATED)],
    ["every series paused", playContent(ALL_PAUSED, WHILE_DATED)],
    ["no date ahead", playContent(RUNNING, AFTER_THE_LAST)],
    ["no answer", playContent(NO_ANSWER, WHILE_DATED)],
  ];

  it.each(states)("keeps the page's opening and its paths with %s", (_state, c) => {
    const text = words(c);
    expect(text).toContain("<h1>Play the Infinite Game: ways in for five minutes or five years</h1>");
    expect(text).toContain("Everyone can play. Whether you have five minutes or five years, there is a way to participate in regenerating civilization");
    expect(page).toContain("Everyone can play. Whether you have five minutes or five years, there is a way to");
    for (const path of ["Quest.", "Trade.", "Claim."]) expect(text).toContain(`<strong>${path}</strong>`);
  });

  it.each(states)("names the tokens as the page does and calls nothing a Fund with %s", (_state, c) => {
    const text = words(c);
    // The page's own heading for the two tokens, and the one sentence the site may say about tokens.
    expect(text).toContain("<h2>ReGen Game Tokens + RGVoice</h2>");
    expect(page).toContain('<span className="text-amber-400">ReGen Game Tokens</span> + <span className="text-[#7dd87d]">RGVoice</span>');
    expect(text).toContain(COOP.tokensNote);
    expect(page).toContain("{COOP.tokensNote}");
    expect(text).not.toMatch(/\bFund\b|fund tokens|not the Fund/i);
    expect(text).not.toMatch(/\$RCivics|RCVoice/);
  });

  it.each(states)("leaves the title and description to the route's own with %s", (_state, c) => {
    expect(c.title).toBeUndefined();
    expect(c.description).toBeUndefined();
    expect(c.jsonld).toBeUndefined();
  });

  it("has its own title in the route table", () => {
    const table = readFileSync(resolve(__dirname, "_core/vite.ts"), "utf8");
    expect(table).toMatch(/"\/play":\s*\{ title: "Play the Game: ReGen Civics"/);
  });
});

describe("/play as the server resolves it", () => {
  beforeEach(() => {
    live.database = true;
    live.asked = 0;
    live.pause = async () => ({ season2: false, open_access: false });
    // The shared answer is kept for five minutes, so each case needs fresh module state.
    vi.resetModules();
  });

  const resolved = async () => (await import("./_core/crawler-content")).resolveCrawlerContent("/play");

  it("running: reads the switch when the page is asked for, once", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(WHILE_DATED);
      expect(words((await resolved())!)).toContain(INVITATION);
      expect(live.asked).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("paused: the invitation is gone and the pause is said", async () => {
    live.pause = async () => ({ season2: true, open_access: true });
    const text = words((await resolved())!);
    expect(text).not.toContain("join an open session");
    expect(text).toContain(LIVE_PAUSE_NOTICE.heading);
  });

  it("read failed: still serves the page, with no word about sessions", async () => {
    live.pause = async () => { throw new Error("database unavailable"); };
    const c = await resolved();
    expect(c).not.toBeNull();
    expect(words(c!)).toContain("five minutes or five years");
    expect(words(c!)).not.toMatch(ABOUT_SESSIONS);
  });

  it("no database: the same as a failed read, and never an invitation", async () => {
    live.database = false;
    const text = words((await resolved())!);
    expect(text).not.toMatch(ABOUT_SESSIONS);
    expect(live.asked).toBe(0);
  });

  it("is no longer a fixed entry of the static table", async () => {
    const { getStaticPageContent } = await import("./_core/crawler-content");
    expect(getStaticPageContent("/play")).toBeNull();
  });
});
