/**
 * /schedule while the live sessions are paused, while they run, and before the
 * site knows which.
 *
 * On 2026-12-23, six weeks into the pause, the page still opened on "Upcoming
 * Episodes" and a big "Vote on call times" over an empty list, with the pause
 * notice further down and the recordings behind a second tab.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

vi.hoisted(() => {
  // applicationWindow works out its lines when it loads.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T07:00:00.000Z") });
});
vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));
vi.mock("@/components/SEO", async (orig) => ({ ...(await orig<object>()), SEO: () => null }));
const jsonLd = vi.hoisted(() => [] as unknown[]);
vi.mock("@/components/JsonLD", async (orig) => ({
  ...(await orig<object>()),
  JsonLD: ({ data }: { data: unknown }) => { jsonLd.push(data); return null; },
}));

import { mockData, mutationLog } from "../../../harness/trpc-stub";
import { BACK_EVENTS, BACK_NOW, BACK_SEASON_STATE, PAUSED_EVENTS, RUNNING_EVENTS, RUNNING_NOW, RUNNING_SEASON_STATE, SEASON2_LIBRARY } from "../../../harness/seasonFixtures";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import Schedule from "./Schedule";

const body = () => document.body.textContent ?? "";
const h1 = () => screen.getByRole("heading", { level: 1 });
const hero = () => h1().closest("section")!;
const setPause = (season2: boolean, open_access: boolean) => { mockData["events.livePause"] = { season2, open_access }; };

/** Nothing here makes sense unless calls are on the calendar. */
function expectNothingToJoin() {
  expect(body()).not.toMatch(/Upcoming Episodes/);
  expect(body()).not.toMatch(/streamed live/i);
  expect(body()).not.toMatch(/tune in/i);
  expect(screen.queryByRole("link", { name: /Vote on call times/ })).toBeNull();
  expect(screen.queryByRole("link", { name: /Join the call/ })).toBeNull();
  expect(screen.queryByRole("heading", { name: /Add these to your calendar/ })).toBeNull();
  expect(screen.queryByRole("heading", { name: /How to Join/ })).toBeNull();
}

describe("/schedule", () => {
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }));
    vi.setSystemTime(new Date("2026-12-23T07:00:00.000Z"));
    localStorage.clear();
    mutationLog.length = 0;
    jsonLd.length = 0;
    mockData["events.list"] = PAUSED_EVENTS;
    mockData["recordings.library"] = SEASON2_LIBRARY;
    setPause(true, true);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState({}, "", "/");
    for (const k of Object.keys(mockData)) delete mockData[k];
  });

  it("paused: the first screen says what ran, that calls are on pause, and what to do", () => {
    render(<Schedule />);
    expect(hero()).toHaveTextContent(LIVE_PAUSE_NOTICE.heading);
    expect(hero()).toHaveTextContent("Six of the 13 weeks ran, from September 26 to November 4.");
    expect(within(hero()).getByRole("link", { name: /Start with Week 1/ })).toHaveAttribute("href", "https://www.youtube.com/watch?v=F07NT2XiuaM");
    expectNothingToJoin();
  });

  it("paused: the six weeks in order, each opening its recording, and Week 3 says it has none", () => {
    render(<Schedule />);
    const list = screen.getByRole("list", { name: "The weeks that ran" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((li) => li.textContent?.match(/Week \d/)?.[0])).toEqual(["Week 1", "Week 2", "Week 3", "Week 4", "Week 5", "Week 6"]);
    expect(within(items[1]).getByRole("link", { name: /Incubator Overview/ })).toHaveAttribute("href", "https://www.youtube.com/watch?v=JS8YoJE1PUI");
    expect(items[1]).toHaveTextContent("Oct 7");
    expect(items[1]).toHaveTextContent("1h 11m");
    expect(items[2]).toHaveTextContent("No recording is up for this week.");
    expect(items[2].querySelector('a[href*="youtube.com"]')).toBeNull();
    // The titles people know, never the stream's own ("ReGen Civics: Open Session").
    expect(list).not.toHaveTextContent("Open Session");
    expect(list.querySelectorAll('a[href*="youtube.com/watch"]')).toHaveLength(5);
  });

  it("paused: recordings first, then what comes next, then hearing when dates return", () => {
    render(<Schedule />);
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    const at = (name: string) => headings.indexOf(name);
    expect(at("The weeks that ran")).toBeGreaterThanOrEqual(0);
    expect(at("What comes next")).toBeGreaterThan(at("The weeks that ran"));
    expect(at("Hear when dates return")).toBeGreaterThan(at("What comes next"));
    expect(body()).toMatch(/How-to videos, by email/);
    expect(body()).toMatch(/The crowdpooling round opens March 20/);
    expect(screen.getByRole("link", { name: /All recordings/ })).toHaveAttribute("href", "/recordings");
  });

  it("paused: asking to hear signs up for the newsletter and says to confirm", () => {
    render(<Schedule />);
    fireEvent.change(screen.getByRole("textbox", { name: "Your email" }), { target: { value: "ana@example.org" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me" }));
    expect(mutationLog).toContainEqual({ path: "newsletter.subscribe", input: { email: "ana@example.org", source: "quiet_schedule" } });
    // The form is gone, so focus goes to the line that took its place.
    expect(document.activeElement).toHaveTextContent("Check your email for a link to confirm.");
  });

  it("paused: no event is advertised to search engines, and #follow-along still lands somewhere", () => {
    render(<Schedule />);
    expect(JSON.stringify(jsonLd)).not.toMatch(/startDate/);
    expect(document.getElementById("follow-along")).not.toBeNull();
  });

  it("before the pause switch answers, or when it can't: sessions on the calendar are not advertised to search engines", () => {
    vi.setSystemTime(new Date(RUNNING_NOW));
    mockData["events.list"] = RUNNING_EVENTS;
    delete mockData["events.livePause"];
    render(<Schedule />);
    expect(JSON.stringify(jsonLd)).not.toMatch(/startDate/);
  });

  it("paused, after the round has opened: the page stops saying it opens", () => {
    vi.setSystemTime(new Date("2027-04-10T18:00:00.000Z"));
    render(<Schedule />);
    expect(body()).not.toMatch(/round opens March 20/);
    expect(body()).toMatch(/The crowdpooling round opened March 20/);
  });

  it("paused and the recordings did not load: says so and points to the library, with no counts", () => {
    mockData["events.list"] = undefined;
    render(<Schedule />);
    expect(hero()).toHaveTextContent(LIVE_PAUSE_NOTICE.heading);
    expect(body()).not.toMatch(/weeks ran/);
    expect(body()).toMatch(/The recordings did not load here/);
    expect(within(hero()).getByRole("link", { name: LIVE_PAUSE_NOTICE.recordingsLabel })).toHaveAttribute("href", "/recordings");
    expectNothingToJoin();
  });

  it("an unsubscribe link in an old email still works while paused", () => {
    window.history.replaceState({}, "", "/schedule?unsubscribe=8&token=abc");
    render(<Schedule />);
    expect(mutationLog).toContainEqual({ path: "events.unsubscribe", input: { eventId: 8, token: "abc" } });
  });

  it("only Season Two paused: the next Open Access session is there, and nothing says every call is paused", () => {
    setPause(true, false);
    render(<Schedule />);
    expect(screen.getByRole("heading", { name: "Open Access Session" })).toBeInTheDocument();
    expect(body()).not.toContain(LIVE_PAUSE_NOTICE.heading);
    expect(hero()).toHaveTextContent("Season Two is on pause");
    expect(screen.queryByRole("link", { name: /Vote on call times/ })).toBeNull();
  });

  it("a special event still shows while the weekly calls are paused", () => {
    mockData["events.list"] = [
      ...PAUSED_EVENTS,
      { ...PAUSED_EVENTS[1], id: 300, title: "Solstice gathering", type: "special", season: null, episodeNumber: null, status: "upcoming", recordingId: null, youtubeUrl: null, startTime: "2027-01-10T18:00:00.000Z", endTime: "2027-01-10T20:00:00.000Z" },
    ];
    render(<Schedule />);
    expect(screen.getByRole("heading", { name: "Coming up" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Solstice gathering" })).toBeInTheDocument();
  });

  it("before the site knows: no upcoming sessions, no vote, no call", () => {
    delete mockData["events.livePause"];
    mockData["events.livePause.loading"] = true;
    mockData["events.list"] = undefined;
    mockData["events.list.loading"] = true;
    render(<Schedule />);
    expectNothingToJoin();
    expect(body()).not.toContain(LIVE_PAUSE_NOTICE.heading);
    expect(body()).not.toMatch(/Open Access Session: /);
  });

  it("when both requests fail: points to the library, and lists no session from the code's own calendar", () => {
    vi.setSystemTime(new Date("2026-11-02T18:00:00.000Z"));
    delete mockData["events.livePause"];
    mockData["events.list"] = undefined;
    render(<Schedule />);
    expectNothingToJoin();
    expect(body()).not.toMatch(/Tokenomics/);
    expect(body()).not.toMatch(/No upcoming events/);
    expect(screen.getAllByRole("link", { name: /ecordings/ }).length).toBeGreaterThan(0);
  });

  it("running: it is the schedule again, by itself", () => {
    vi.setSystemTime(new Date(RUNNING_NOW));
    setPause(false, false);
    mockData["events.list"] = RUNNING_EVENTS;
    mockData["seasonSchedule.state"] = RUNNING_SEASON_STATE;
    render(<Schedule />);
    expect(h1()).toHaveTextContent("Upcoming Episodes");
    expect(screen.getByRole("link", { name: "Vote on call times" })).toHaveAttribute("href", "/season-schedule");
    expect(screen.getAllByRole("link", { name: /Join the call/ }).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Week 6: Growing Your Village" })).toBeInTheDocument();
    expect(screen.queryByText("Hear when dates return")).toBeNull();
    expect(body()).not.toContain(LIVE_PAUSE_NOTICE.heading);
    expect(JSON.stringify(jsonLd)).toMatch(/startDate/);
  });

  it("back after the pause, with Open Access still paused: the Season's own calendar is offered, and only that", () => {
    vi.setSystemTime(new Date(BACK_NOW));
    setPause(false, true);
    mockData["events.list"] = BACK_EVENTS;
    mockData["seasonSchedule.state"] = BACK_SEASON_STATE;
    render(<Schedule />);
    expect(screen.getByRole("heading", { name: "Add these to your calendar" })).toBeInTheDocument();
    const calendars = [...document.querySelectorAll('a[href*="calendar"]')].map((a) => decodeURIComponent(a.getAttribute("href")!));
    expect(calendars.some((h) => h.startsWith("webcal://") && h.endsWith("/calendar/season2.ics"))).toBe(true);
    expect(calendars.filter((h) => /calendar\/(all|open-access)\.ics/.test(h))).toEqual([]);
    expect(body()).not.toContain(LIVE_PAUSE_NOTICE.heading);
  });

  it("running on a time the organizers set: the sessions, and no vote on it", () => {
    vi.setSystemTime(new Date(RUNNING_NOW));
    setPause(false, false);
    mockData["events.list"] = RUNNING_EVENTS;
    mockData["seasonSchedule.state"] = { ...RUNNING_SEASON_STATE, setByHand: true };
    render(<Schedule />);
    expect(h1()).toHaveTextContent("Upcoming Episodes");
    expect(screen.queryByRole("link", { name: "Vote on call times" })).toBeNull();
  });
});
