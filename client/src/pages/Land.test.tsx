/**
 * /land while the live sessions are paused, while one is on the calendar, and
 * before the site knows which.
 *
 * On 24 Dec 2026, six weeks into the pause, two of its buttons still said "Join
 * Next Session" and led to a page with no dates, and its heading and the
 * paragraph under it were the same sentence.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  // applicationWindow works out its lines when it loads.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T07:00:00.000Z") });
});
vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));
vi.mock("@/components/SEO", async (orig) => ({ ...(await orig<object>()), SEO: () => null }));

import { mockData } from "../../../harness/trpc-stub";
import { PAUSED_SEASON_STATE, RUNNING_NOW, RUNNING_SEASON_STATE } from "../../../harness/seasonFixtures";
import { ACCEPTANCE_LINE } from "@shared/applicationWindow";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import Land from "./Land";

const setPause = (season2: boolean, open_access: boolean) => { mockData["events.livePause"] = { season2, open_access }; };
const body = () => document.body.textContent ?? "";
/** What the closed "Community of Practice" card says. */
const community = () => {
  const card = screen.getByRole("button", { name: "Community of Practice" });
  fireEvent.click(card);
  return card.parentElement!.textContent;
};
/** How often a line is on the page. */
const times = (line: string) => body().split(line).length - 1;
/** The hero's second button and the one at the foot. */
const toSchedule = () => screen.getAllByRole("link").filter((a) => a.getAttribute("href") === "/schedule").map((a) => a.textContent?.trim());

describe("/land", () => {
  beforeEach(() => {
    for (const name of ["IntersectionObserver", "ResizeObserver"]) {
      vi.stubGlobal(name, class { observe() {} unobserve() {} disconnect() {} });
    }
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }));
    vi.setSystemTime(new Date("2026-12-24T07:00:00.000Z"));
    // The quote that greets a visit would hold the page back.
    sessionStorage.setItem("hero-quote-seen", "1");
    mockData["seasonSchedule.state"] = PAUSED_SEASON_STATE;
    setPause(true, true);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    for (const k of Object.keys(mockData)) delete mockData[k];
  });

  it("says what we do once: the design in the heading, the crowdpooling under it", () => {
    render(<Land />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "We help you design the economic, financial, and governance Game your land project needs to thrive.",
    );
    expect(body()).toContain("Then you gather all nine forms of capital through crowdpooling with your season cohort.");
    expect(body().match(/We help you design the economic, financial, and governance/g)).toHaveLength(1);
  });

  it("paused: both buttons offer the recordings, and nothing speaks of a next session or regular calls", () => {
    render(<Land />);
    expect(toSchedule()).toEqual(["Watch the Season 2 recordings", "Watch the Season 2 recordings"]);
    expect(community()).toMatch(/The forum is open, and recordings of past sessions are free to watch\./);
    expect(body()).not.toMatch(/next session|regular calls|follow along live/i);
  });

  it("paused: wherever it tells an accepted project to watch the sessions, it says they are on pause", () => {
    render(<Land />);
    expect(times(ACCEPTANCE_LINE)).toBe(2);
    expect(times(`${LIVE_PAUSE_NOTICE.heading}. ${LIVE_PAUSE_NOTICE.ifAccepted}`)).toBe(2);
  });

  it("while the site does not know, or could not find out: the same, no promise", () => {
    delete mockData["seasonSchedule.state"];
    delete mockData["events.livePause"];
    for (const flag of ["loading", "error"]) {
      mockData[`events.livePause.${flag}`] = true;
      render(<Land />);
      expect(toSchedule()).toEqual(["Watch the Season 2 recordings", "Watch the Season 2 recordings"]);
      expect(body()).not.toMatch(/next session|regular calls|on pause/i);
      cleanup();
      delete mockData[`events.livePause.${flag}`];
    }
  });

  it("the pause is off and no week has a date: still no next session", () => {
    vi.setSystemTime(new Date("2027-05-01T18:00:00.000Z"));
    setPause(false, false);
    render(<Land />);
    expect(toSchedule()).toEqual(["Watch the Season 2 recordings", "Watch the Season 2 recordings"]);
  });

  it("the Season runs: the next session is there to join", () => {
    vi.setSystemTime(new Date(RUNNING_NOW));
    mockData["seasonSchedule.state"] = RUNNING_SEASON_STATE;
    setPause(false, false);
    render(<Land />);
    expect(toSchedule()).toEqual(["Join Next Session", "Join Next Session"]);
    expect(body()).not.toMatch(/on pause/i);
    expect(community()).toMatch(/regular calls/);
  });

  it("only the Season is paused: the next Open Access call is there to join", () => {
    setPause(true, false);
    render(<Land />);
    expect(toSchedule()).toEqual(["Join Next Session", "Join Next Session"]);
  });

  it("applications are for the Season that takes them", () => {
    render(<Land />);
    expect(screen.getByRole("heading", { name: "Apply for Season 2" })).toBeInTheDocument();
    expect(body()).not.toMatch(/next season/i);
  });
});
