/**
 * /season-schedule in each state Season Two can be in: paused, running,
 * between dates, finished, and before the site knows.
 *
 * On 2026-12-23 its title said "Season Two meets Wednesdays at 10am Pacific",
 * with a calendar button and a live vote under it, six weeks after the last
 * session.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T07:00:00.000Z") });
});
vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));
const seo = vi.hoisted(() => ({ description: "" }));
vi.mock("@/components/SEO", async (orig) => ({
  ...(await orig<object>()),
  SEO: (p: { description: string }) => { seo.description = p.description; return null; },
}));

import { mockData, mutationLog } from "../../../harness/trpc-stub";
import { BACK_EVENTS, BACK_NOW, BACK_SEASON_STATE, PAUSED_EVENTS, PAUSED_SEASON_STATE, RUNNING_EVENTS, RUNNING_NOW, RUNNING_SEASON_STATE, SEASON2_LIBRARY } from "../../../harness/seasonFixtures";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import { DATES_BY_EMAIL } from "@shared/seasonProgress";
import SeasonSchedule from "./SeasonSchedule";

const body = () => document.body.textContent ?? "";
const h1 = () => screen.getByRole("heading", { level: 1 });
const setPause = (paused: boolean) => { mockData["events.livePause"] = { season2: paused, open_access: paused }; };

function expectNoVoteOrDates() {
  expect(h1()).not.toHaveTextContent(/meets/);
  expect(body()).not.toMatch(/Next session/);
  expect(body()).not.toMatch(/Wednesdays at 10am/);
  expect(screen.queryByRole("button", { name: /I can make this/ })).toBeNull();
  expect(screen.queryByRole("link", { name: /Add the season to your calendar/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /Send to the organizers/ })).toBeNull();
}

describe("/season-schedule", () => {
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }));
    vi.setSystemTime(new Date("2026-12-23T07:00:00.000Z"));
    localStorage.clear();
    mutationLog.length = 0;
    mockData["seasonSchedule.state"] = PAUSED_SEASON_STATE;
    mockData["events.list"] = PAUSED_EVENTS;
    mockData["recordings.library"] = SEASON2_LIBRARY;
    setPause(true);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    for (const k of Object.keys(mockData)) delete mockData[k];
  });

  it("paused: says so in the title, shows the weeks that ran, and offers no vote or calendar", () => {
    render(<SeasonSchedule />);
    expect(h1()).toHaveTextContent("Season Two is on pause");
    expect(body()).toMatch(/Six of the 13 weeks ran, from September 26 to November 4\./);
    expect(body()).toContain(DATES_BY_EMAIL);
    expectNoVoteOrDates();
    const list = screen.getByRole("list", { name: "The weeks that ran" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(6);
    expect(seo.description).not.toMatch(/vote/i);
  });

  it("paused: Week 1 is public, so nobody is asked for a video to add before it goes public", () => {
    render(<SeasonSchedule />);
    expect(body()).not.toMatch(/before it goes public/);
    expect(body()).not.toMatch(/send your video/);
  });

  it("paused: the projects and the notes people shared stay on the page, and their picks stay in the browser", () => {
    localStorage.setItem("season-schedule:Season 2:vote", "tue,wed");
    render(<SeasonSchedule />);
    expect(screen.getByRole("heading", { name: /The projects in Season Two/ })).toBeInTheDocument();
    expect(body()).toMatch(/Cedar Spiral/);
    expect(body()).toMatch(/Economics that fit what our land needs/);
    expect(localStorage.getItem("season-schedule:Season 2:vote")).toBe("tue,wed");
    expect(mutationLog.filter((m) => m.path === "seasonSchedule.setSlots")).toHaveLength(0);
  });

  it("a shared note filed with no session ahead is not called after the Season", () => {
    mockData["seasonSchedule.state"] = {
      ...PAUSED_SEASON_STATE,
      publicNotes: [
        { week: null, topic: "How do we keep going meanwhile?", facilitation: null, displayName: null, projectName: null, createdAt: "2026-11-20T18:00:00.000Z" },
        { week: null, topic: "A worksheet for the budget", facilitation: null, displayName: "Jo", projectName: "Cedar Spiral", createdAt: "2026-11-19T18:00:00.000Z" },
      ],
    };
    render(<SeasonSchedule />);
    expect(body()).toMatch(/How do we keep going meanwhile\?/);
    expect(body()).toMatch(/Cedar Spiral, Jo/);
    expect(body()).not.toMatch(/After the Season/);
  });

  // The pause is off and weeks 7 to 13 have no dates. The last planned week is
  // over on December 26, whether or not it met.
  describe.each(["2026-12-23T07:00:00.000Z", "2027-01-05T18:00:00.000Z"])("between dates, on %s", (day) => {
    beforeEach(() => {
      vi.setSystemTime(new Date(day));
      setPause(false);
    });

    it("says what ran, and that the next dates will come by email", () => {
      render(<SeasonSchedule />);
      expect(h1()).toHaveTextContent(/^Season Two$/);
      expect(body()).toContain("Weeks 7 to 13 have no dates yet.");
      expect(body()).toContain(DATES_BY_EMAIL);
      expect(body()).not.toMatch(/has finished|on pause/);
    });

    it("takes a project's picks for the time the next sessions will use", () => {
      localStorage.setItem("season-schedule:project", "Hill Farm");
      render(<SeasonSchedule />);
      const times = screen.getAllByRole("button", { name: "I can make this" });
      expect(times).toHaveLength(3);
      fireEvent.click(times[1]);
      expect(mutationLog).toContainEqual({
        path: "seasonSchedule.setSlots",
        input: expect.objectContaining({ season: "Season 2", slots: ["wed"], projectName: "Hill Farm" }),
      });
      expect(body()).toMatch(/Your picks save as you tap/);
    });
  });

  it("between dates: names no day a session would meet, and no holiday plan", () => {
    // Early December, with the rest of the weeks taken off the calendar by hand.
    vi.setSystemTime(new Date("2026-12-01T18:00:00.000Z"));
    setPause(false);
    render(<SeasonSchedule />);
    expect(screen.getAllByRole("button", { name: "I can make this" })).toHaveLength(3);
    expect(body()).not.toMatch(/would meet|Your time:|Next session|Holidays:|US clocks change/);
    expect(body()).not.toMatch(/Season Two meets/);
    expect(screen.queryByRole("link", { name: /Add the season to your calendar/ })).toBeNull();
  });

  it("between dates with a time the organizers set: asks for no votes, since they would move nothing", () => {
    setPause(false);
    mockData["seasonSchedule.state"] = { ...PAUSED_SEASON_STATE, setByHand: true };
    render(<SeasonSchedule />);
    expect(screen.queryByRole("button", { name: "I can make this" })).toBeNull();
    expect(body()).not.toMatch(/keeps following the vote|vote moves/i);
  });

  it("finished: says so, with nothing to vote on and no dates to wait for", () => {
    vi.setSystemTime(new Date("2027-03-10T18:00:00.000Z"));
    setPause(false);
    mockData["seasonSchedule.state"] = {
      ...RUNNING_SEASON_STATE,
      sessions: RUNNING_SEASON_STATE.sessions.map((s) => ({ ...s, status: "completed" })),
    };
    render(<SeasonSchedule />);
    expect(h1()).toHaveTextContent("Season Two has finished");
    expect(body()).toMatch(/All 13 weeks ran/);
    expect(body()).not.toContain(DATES_BY_EMAIL);
    expectNoVoteOrDates();
  });

  it("before the site knows, and when it cannot find out: names no time and takes no vote", () => {
    delete mockData["events.livePause"];
    render(<SeasonSchedule />);
    expect(h1()).toHaveTextContent("Season Two");
    expectNoVoteOrDates();
    expect(body()).not.toContain(LIVE_PAUSE_NOTICE.heading);
    // The six weeks that ran are a fact. That the others have no dates is not one yet.
    expect(body()).toMatch(/Six of the 13 weeks ran/);
    expect(body()).not.toMatch(/no dates? yet/);
  });

  describe("back after a pause, on new dates", () => {
    beforeEach(() => {
      vi.setSystemTime(new Date(BACK_NOW));
      setPause(false);
      mockData["seasonSchedule.state"] = BACK_SEASON_STATE;
      mockData["events.list"] = BACK_EVENTS;
    });

    it("the vote is open, and says when each time would meet counted from them", () => {
      render(<SeasonSchedule />);
      expect(h1()).toHaveTextContent("Season Two meets Wednesdays at 10am Pacific");
      expect(screen.getAllByRole("button", { name: "I can make this" })).toHaveLength(3);
      // From the 2026 dates there was no week left to name, though a move was promised.
      expect(body()).toContain("Week 7 would meet Saturday, January 30.");
      expect(body()).toContain("Week 7 would meet Tuesday, February 2.");
      // Until the return letter has gone, a move writes to nobody. The page is right in every case.
      expect(body()).toContain("every session more than three days out moves there, and this page shows the new dates.");
      expect(body()).not.toMatch(/everyone gets an email/);
      expect(body()).not.toMatch(/Holidays:/);
    });

    // The letter about the new dates has one button, to #weeks. The quiet page
    // drawn while the answers were on their way had that name too, at the top,
    // and the page stopped there.
    it("opens at the dates from the letter: nothing is called #weeks until it is known which list shows", () => {
      delete mockData["seasonSchedule.state"];
      mockData["seasonSchedule.state.loading"] = true;
      const { unmount } = render(<SeasonSchedule />);
      expect(document.getElementById("weeks")).toBeNull();
      unmount();
      delete mockData["seasonSchedule.state.loading"];
      mockData["seasonSchedule.state"] = BACK_SEASON_STATE;
      render(<SeasonSchedule />);
      const weeks = document.getElementById("weeks")!;
      // The calendar buttons come before the dates, so a phone shows both at once.
      const [google] = within(weeks).getAllByRole("link", { name: "Google Calendar" });
      expect(google!.compareDocumentPosition(within(weeks).getByText(/^Week 7:/)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("with a time the organizers set: the time and the dates, no vote and no promise of a move", () => {
      mockData["seasonSchedule.state"] = { ...BACK_SEASON_STATE, setByHand: true };
      render(<SeasonSchedule />);
      expect(h1()).toHaveTextContent("Season Two meets Wednesdays at 10am Pacific");
      expect(body()).toContain("The organizers set this time, so there is no vote on it right now.");
      expect(screen.queryByRole("button", { name: "I can make this" })).toBeNull();
      expect(body()).not.toMatch(/\bvote (moves|on the weekly)|following|follows|everyone gets an email|Change your picks/i);
      expect(seo.description).not.toMatch(/vote/i);
      expect(screen.getByRole("link", { name: /Add the season to your calendar/ })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Every session still to come" })).toBeInTheDocument();
    });
  });

  it("running: the time, the vote, the weeks ahead and the notes are back", () => {
    vi.setSystemTime(new Date(RUNNING_NOW));
    setPause(false);
    mockData["seasonSchedule.state"] = RUNNING_SEASON_STATE;
    mockData["events.list"] = RUNNING_EVENTS;
    render(<SeasonSchedule />);
    expect(h1()).toHaveTextContent("Season Two meets Wednesdays at 10am Pacific");
    expect(screen.getAllByRole("button", { name: /I can make this/ })).toHaveLength(3);
    expect(screen.getByRole("link", { name: /Add the season to your calendar/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Every session still to come" })).toBeInTheDocument();
    expect(body()).toMatch(/Week 7 would meet/);
    expect(body()).toMatch(/Holidays:/);
    expect(screen.getByRole("button", { name: /Send to the organizers/ })).toBeInTheDocument();
    expect(seo.description).toMatch(/vote/i);
  });
});
