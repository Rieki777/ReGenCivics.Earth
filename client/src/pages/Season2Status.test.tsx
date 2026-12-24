/**
 * /season2 as time passes: the hero, the closing call and the lines around
 * them follow the applications window (shared/applicationWindow.ts) and where
 * Season Two's sessions stand (shared/seasonProgress.ts).
 *
 * On 2026-12-22 the hero still read "Season Two · 13 seats · selected on the
 * Equinox" beside a pulsing dot, three months after that equinox, above a
 * large "Vote on call times" for sessions that were paused.
 *
 * The window is worked out when the module loads, so each test sets the clock
 * and imports the page fresh.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import { DATES_BY_EMAIL } from "@shared/seasonProgress";

const pause = vi.hoisted(() => ({ season2: false, open_access: false }));
vi.mock("@/components/LivePauseNotice", () => ({
  useLivePause: () => ({ ...pause, any: pause.season2 || pause.open_access }),
  LivePauseNotice: () => null,
}));
/** Where the sessions stand while the pause is off. */
const season = vi.hoisted(() => ({ phase: "running", setByHand: false, span: null as string | null, back: null as string | null }));
vi.mock("@/components/CallTimeVoteNudge", () => {
  const phase = () => (pause.season2 ? "paused" : season.phase);
  return {
    useSeasonCalls: phase,
    useSeasonStanding: () => ({ phase: phase(), voteOpen: !season.setByHand && ["before", "running", "between"].includes(phase()), setByHand: season.setByHand, span: season.span, back: season.back }),
  };
});
vi.mock("@/components/StickyThumbCta", () => ({ StickyThumbCta: () => null }));
vi.mock("@/components/ViewportTriggeredVideo", () => ({ ViewportTriggeredVideo: () => null }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/components/Season2Calendar", () => ({ Season2Calendar: () => null }));

const body = () => document.body.textContent ?? "";
/** The first screen: everything in the section that holds the h1. */
const hero = () => screen.getByRole("heading", { level: 1 }).closest("section")!;

async function show(on: string) {
  vi.setSystemTime(new Date(on));
  vi.resetModules();
  const { default: Season2 } = await import("./Season2");
  render(<Season2 />);
  for (const q of screen.getAllByRole("button", { expanded: false })) fireEvent.click(q);
}

describe("/season2 today", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: true, media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    }));
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
    vi.useFakeTimers();
    pause.season2 = false;
    pause.open_access = false;
    season.phase = "running";
    season.setByHand = false;
    season.span = null;
    season.back = null;
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("the badge says where applications stand, with no pulsing dot", async () => {
    await show("2026-12-22T18:00:00Z");
    expect(hero()).toHaveTextContent("Season 2 applications are open until March 20");
    expect(body()).not.toMatch(/selected on the Equinox/);
    expect(document.querySelector(".animate-pulse")).toBeNull();
  }, 30_000);

  it("the badge says applications are closed once they are", async () => {
    await show("2027-04-10T18:00:00Z");
    expect(screen.getAllByText("Season 2 applications are closed").length).toBeGreaterThan(0);
    expect(body()).not.toMatch(/selected on the Equinox/);
    expect(body()).not.toMatch(/applications are open/);
    expect(body()).toMatch(/bring it to the next season/);
  }, 30_000);

  it("while paused: the hero says so and leads to the recordings, with no vote and no call", async () => {
    pause.season2 = pause.open_access = true;
    await show("2026-12-22T18:00:00Z");
    expect(hero()).toHaveTextContent(LIVE_PAUSE_NOTICE.heading);
    for (const link of screen.getAllByRole("link", { name: LIVE_PAUSE_NOTICE.recordingsLabel })) {
      expect(link).toHaveAttribute("href", LIVE_PAUSE_NOTICE.recordingsHref);
    }
    expect(screen.queryByRole("link", { name: /Vote on call times/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Join the call/ })).toBeNull();
  }, 30_000);

  it("while paused: nothing on the page says sessions are running, live or on a calendar", async () => {
    pause.season2 = pause.open_access = true;
    await show("2026-12-22T18:00:00Z");
    expect(body()).not.toMatch(/sessions are running now/);
    expect(body()).not.toMatch(/follow along live/i);
    expect(body()).not.toMatch(/tune in each week/);
    expect(body()).not.toMatch(/through\s+December 19/);
    expect(document.querySelectorAll('a[href="/season-schedule"], a[href^="/schedule"]')).toHaveLength(0);
  }, 30_000);

  it.each([
    ["between", /its next sessions have no dates yet/, DATES_BY_EMAIL],
    ["finished", /its weekly sessions are done/, "The recordings are free to watch."],
  ])("%s: says so, and nothing says sessions are running, live, paused or on a calendar", async (phase, standing, line) => {
    season.phase = phase;
    await show("2027-01-05T18:00:00Z");
    expect(body()).toMatch(standing);
    expect(body()).toContain(line);
    expect(body()).not.toMatch(/sessions are running now|follow along live|tune in each week|through\s+December 19/i);
    expect(body()).not.toContain(LIVE_PAUSE_NOTICE.heading);
    expect(document.querySelectorAll('a[href^="/schedule"]')).toHaveLength(0);
    expect(hero().querySelector(`a[href="${LIVE_PAUSE_NOTICE.recordingsHref}"]`)).not.toBeNull();
    // Between dates the vote picks the time the next sessions will use.
    expect(screen.queryAllByRole("link", { name: /Vote on call times/ })).toHaveLength(phase === "between" ? 1 : 0);
  }, 30_000);

  it("back after a pause: names the weeks that came back, and never six months of weekly calls", async () => {
    season.back = "Weeks 7 to 13 run January 27 through March 17, 2027.";
    await show("2027-01-20T18:00:00Z");
    expect(body()).toContain("Thirteen weekly sessions. Weeks 7 to 13 run January 27 through March 17, 2027. Plan for");
    expect(body()).toContain("Thirteen weeks. Weeks 7 to 13 run January 27 through March 17, 2027. Thirteen live weekly sessions, plus");
    expect(body()).not.toMatch(/September 26/);
    expect(body()).not.toMatch(/December 19/);
    expect(screen.getAllByRole("link", { name: /Vote on call times/ })).toHaveLength(1);
  }, 30_000);

  it("with a time the organizers set, nobody is asked to vote on it", async () => {
    season.setByHand = true;
    await show("2027-01-20T18:00:00Z");
    expect(screen.queryByRole("link", { name: /Vote on call times/ })).toBeNull();
  }, 30_000);

  it("before the site knows, and when it cannot find out: says nothing about the sessions, and leads to the recordings", async () => {
    season.phase = "unknown";
    await show("2026-12-22T18:00:00Z");
    expect(body()).toMatch(/with a selection day held\s+in public\. Applications are open again/);
    expect(body()).toContain("Recordings of past sessions are free to watch.");
    expect(body()).not.toMatch(/sessions are running now|follow along live|tune in each week|through\s+December 19|no dates yet/i);
    expect(body()).not.toContain(LIVE_PAUSE_NOTICE.heading);
    expect(document.querySelectorAll('a[href="/season-schedule"], a[href^="/schedule"]')).toHaveLength(0);
    expect(hero().querySelector(`a[href="${LIVE_PAUSE_NOTICE.recordingsHref}"]`)).not.toBeNull();
  }, 30_000);

  it("Open Access running while Season 2 is paused: the call is still there to join", async () => {
    pause.season2 = true;
    await show("2026-12-22T18:00:00Z");
    expect(screen.getAllByRole("link", { name: /Join the call/ }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: /Vote on call times/ })).toBeNull();
  }, 30_000);

  it("while applications roll: the page asks for Season Two, never the next season", async () => {
    await show("2026-12-22T18:00:00Z");
    expect(body()).not.toMatch(/bring it to the next season/);
    expect(body()).not.toMatch(/We hold it for the next season/);
    for (const item of screen.getAllByRole("button", { pressed: false })) fireEvent.click(item);
    expect(body()).toMatch(/Your play is ready to go live/);
    expect(body()).not.toMatch(/Shortlisting is rolling/);
  }, 30_000);

  it("while sessions run: the vote, the call, the calendar and the dates are all there", async () => {
    season.span = "September 26 through December 23, 2026";
    await show("2026-11-02T18:00:00Z");
    expect(screen.getByRole("link", { name: /Vote on call times/ })).toHaveAttribute("href", "/season-schedule");
    expect(screen.getAllByRole("link", { name: /Join the call/ })).toHaveLength(2);
    expect(body()).toMatch(/its sessions are running now/);
    expect(body()).toMatch(/tune in each week/);
    expect(body()).toMatch(/September 26 through\s+December 23, 2026/);
    expect(screen.getByRole("link", { name: /See the full season schedule/ })).toHaveAttribute("href", "/schedule");
    expect(body()).not.toContain(LIVE_PAUSE_NOTICE.heading);
    expect(body()).not.toContain("—");
  }, 30_000);
});
