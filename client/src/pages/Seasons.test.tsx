/**
 * /seasons says what ran, what is happening now and what comes next, from the
 * live schedule and the pause switch.
 *
 * On 2026-12-23 it said "This season, thirteen land projects design their
 * games" in the Resource Season, "Every Wednesday at 10am Pacific" during the
 * pause, marked all 13 weeks complete after six, and, whenever the schedule
 * request was slow or failed, "Season 2's Design Season is complete ... the
 * crowdpooling round is open".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T07:00:00.000Z") });
});
vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));
vi.mock("@/components/SEO", async (orig) => ({ ...(await orig<object>()), SEO: () => null }));

import { mockData } from "../../../harness/trpc-stub";
import { BACK_NOW, BACK_SEASON_STATE, PAUSED_SEASON_STATE, RUNNING_NOW, RUNNING_SEASON_STATE } from "../../../harness/seasonFixtures";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import { DATES_BY_EMAIL } from "@shared/seasonProgress";
import Seasons from "./Seasons";

const body = () => document.body.textContent ?? "";
const setPause = (season2: boolean, open_access: boolean) => { mockData["events.livePause"] = { season2, open_access }; };
/** The Season 2 section, right under the wheel. */
const today = () => document.getElementById("season-2")!;
/** Season 2's own stop on the story timeline. */
const designStop = () => screen.getByRole("heading", { level: 3, name: "Season 2 · Design" }).closest("li")!;

function expectNoFalseStates() {
  expect(body()).not.toMatch(/Design Season is complete/);
  expect(body()).not.toMatch(/round is open/);
  expect(body()).not.toMatch(/Anyone can follow along live/);
  expect(body()).not.toMatch(/Follow along live/i);
  expect(body()).not.toMatch(/(Every|meets) (Wednesday|Saturday)/);
  expect(body()).not.toMatch(/This season, thirteen land projects/);
  expect(body()).not.toMatch(/This week/);
  expect(within(designStop()).queryByText("Complete")).toBeNull();
}

describe("/seasons", () => {
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: true, media: query, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }));
    vi.setSystemTime(new Date("2026-12-23T07:00:00.000Z"));
    localStorage.clear();
    mockData["seasonSchedule.state"] = PAUSED_SEASON_STATE;
    setPause(true, true);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    for (const k of Object.keys(mockData)) delete mockData[k];
  });

  it("paused: leads with the Resource Season, what ran, and the round to come", () => {
    render(<Seasons />);
    expectNoFalseStates();
    expect(today()).toHaveTextContent("the Resource Season");
    // The wheel's own line for the season: seven weeks of design are still to come.
    expect(body()).not.toMatch(/designs are done/);
    expect(today()).toHaveTextContent("Six of the 13 weeks ran");
    expect(today()).toHaveTextContent("Weeks 7 to 13 have no dates yet.");
    expect(today()).toHaveTextContent(LIVE_PAUSE_NOTICE.heading);
    expect(today()).toHaveTextContent("The crowdpooling round opens March 20");
    expect(within(today()).getByRole("link", { name: /Watch the weeks that ran/ })).toHaveAttribute("href", "/schedule");
  });

  it("paused: the week list dates the six that ran and says the rest have none", () => {
    render(<Seasons />);
    fireEvent.click(screen.getByRole("button", { name: /The 13 weeks of the Design Season/ }));
    const row = (title: string) => screen.getByRole("heading", { level: 4, name: title }).closest("li")!;
    expect(row("Growing Your Village")).toHaveTextContent("Nov 4");
    expect(row("Tokenomics Part 1")).toHaveTextContent("No date yet");
    expect(row("Selection Day")).not.toHaveTextContent("No date yet");
  });

  it("paused: the timeline says six weeks ran and marks nothing complete that isn't", () => {
    render(<Seasons />);
    expect(designStop()).toHaveTextContent("On pause");
    expect(designStop()).toHaveTextContent("Six of the 13 weeks ran, from September 26 to November 4");
    expect(designStop()).not.toHaveTextContent("Thirteen land projects design their games");
    const resource = screen.getByRole("heading", { level: 3, name: "Resource" }).closest("li")!;
    expect(resource).toHaveTextContent("Now");
    expect(resource).toHaveTextContent("opens March 20");
  });

  it("paused: no call times, and no link to a call or a calendar", () => {
    render(<Seasons />);
    expect(body()).not.toMatch(/10am Pacific|11am Pacific/);
    expect(screen.queryByRole("heading", { name: /Session times for every region/ })).toBeNull();
    expect(document.querySelector('a[href="/schedule#follow-along"]')).toBeNull();
    expect(screen.queryByRole("link", { name: /Open Access Sessions/ })).toBeNull();
  });

  it("the wheel's Design tab sends people to the recordings while nothing is live", () => {
    render(<Seasons />);
    fireEvent.click(screen.getByRole("tab", { name: /Design Season/ }));
    expect(body()).not.toMatch(/Follow along live/i);
    expect(screen.getAllByRole("link", { name: /Watch the weeks that ran/ }).length).toBeGreaterThan(1);
  });

  it.each([
    ["the schedule fails", () => { delete mockData["seasonSchedule.state"]; }],
    ["both requests fail", () => { delete mockData["seasonSchedule.state"]; delete mockData["events.livePause"]; }],
    ["both are still loading", () => {
      delete mockData["seasonSchedule.state"]; delete mockData["events.livePause"];
      mockData["seasonSchedule.state.loading"] = true; mockData["events.livePause.loading"] = true;
    }],
  ])("when %s: says less, and nothing false", (_name, arrange) => {
    arrange();
    render(<Seasons />);
    expectNoFalseStates();
    expect(body()).not.toMatch(/weeks ran/);
    expect(body()).not.toMatch(/Dec 19/);
    expect(body()).not.toMatch(/10am Pacific|11am Pacific/);
    expect(today()).toHaveTextContent("The crowdpooling round opens March 20");
  });

  // The last planned week is over on December 26, whether or not it met.
  it.each(["2026-12-23T07:00:00.000Z", "2027-01-05T18:00:00.000Z"])("resumed with no new dates, on %s: still not complete, and the dates will come by email", (day) => {
    vi.setSystemTime(new Date(day));
    setPause(false, false);
    render(<Seasons />);
    expect(today()).toHaveTextContent(DATES_BY_EMAIL);
    expect(body()).not.toMatch(/Design Season is complete/);
    expect(body()).not.toContain(LIVE_PAUSE_NOTICE.heading);
    expect(today()).toHaveTextContent("Weeks 7 to 13 have no dates yet.");
    expect(within(designStop()).queryByText("Complete")).toBeNull();
  });

  it("running in the Design Season: this week, the time and the stream are back", () => {
    vi.setSystemTime(new Date(RUNNING_NOW));
    setPause(false, false);
    mockData["seasonSchedule.state"] = RUNNING_SEASON_STATE;
    render(<Seasons />);
    expect(body()).toMatch(/This season, thirteen land projects/);
    expect(today()).toHaveTextContent("Week 5 of 13: Game Guides & Economic Systems");
    expect(today()).toHaveTextContent("Next session: Wednesday, November 4.");
    expect(body()).toMatch(/Every Wednesday at 10am Pacific/);
    expect(screen.getByRole("heading", { name: /Session times for every region/ })).toBeInTheDocument();
    expect(designStop()).toHaveTextContent("Now");
  });

  it("back in January: Week 7 is next, and nothing in November is this week", () => {
    vi.setSystemTime(new Date(BACK_NOW));
    setPause(false, true);
    mockData["seasonSchedule.state"] = BACK_SEASON_STATE;
    render(<Seasons />);
    expect(today()).toHaveTextContent("Week 7 is next: January 27");
    expect(today()).not.toHaveTextContent("Week 6 of 13");
    expect(today()).toHaveTextContent("Weeks 7 to 13 run January 27 through March 17, 2027. Wednesdays at 10am Pacific.");
    fireEvent.click(screen.getByRole("button", { name: /The 13 weeks of the Design Season/ }));
    expect(body()).not.toMatch(/This week/);
    expect(body()).not.toContain(LIVE_PAUSE_NOTICE.heading);
  });

  it("every week ran: complete, and the round is open only once it is", () => {
    const last = RUNNING_SEASON_STATE.sessions.map((s) => ({ ...s, status: "completed" }));
    mockData["seasonSchedule.state"] = { ...RUNNING_SEASON_STATE, sessions: last };
    setPause(false, false);
    vi.setSystemTime(new Date("2027-01-10T18:00:00.000Z"));
    const { unmount } = render(<Seasons />);
    expect(today()).toHaveTextContent("All 13 weeks ran");
    expect(within(designStop()).getByText("Complete")).toBeInTheDocument();
    expect(body()).not.toMatch(/round is open|round opened/);
    unmount();
  });
});
