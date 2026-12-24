/**
 * /interop-sessions: what the page says about Season Two while its live
 * sessions run and while they are paused (ADR-80), and what it stops offering
 * while the Circle is on a break.
 *
 * The page read "Running now ... already under way" for six weeks of the pause
 * (found 2026-12-22): it never read events.livePause.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/components/interop/InteropSheets", () => ({ InteropSheets: () => null }));
vi.mock("@/components/AuthDialog", () => ({ AuthDialog: () => null }));

import { mockData } from "../../../harness/trpc-stub";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import { formatLocalDate, formatStartWithReference } from "@/lib/calendarLinks";
import InteropSessions from "./InteropSessions";

const body = () => document.body.textContent ?? "";
const setCircle = (paused: boolean) => {
  mockData["interopSessions.schedule"] = { slot: "wed", pinned: false, paused, sessions: [], members: 0 };
};

describe("/interop-sessions", () => {
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }));
    localStorage.clear();
    setCircle(false);
    mockData["events.livePause"] = { season2: false, open_access: false };
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    for (const k of Object.keys(mockData)) delete mockData[k];
  });

  // The Circle's letter has one button, to #sessions: the page gave Pacific
  // time only, so 4pm on a Wednesday read as Wednesday in Bali too.
  it("shows the next sessions in the reader's own time zone, with the Circle's calendar under them", () => {
    const starts = ["2027-01-28T00:00:00Z", "2027-02-04T00:00:00Z"].map((d) => new Date(d));
    mockData["interopSessions.schedule"] = { slot: "wed", pinned: false, paused: false, members: 2, sessions: starts.map((startTime, id) => ({ id, startTime })) };
    render(<InteropSessions />);
    const sessions = within(document.getElementById("sessions")!);
    expect(sessions.getAllByRole("listitem").map((li) => li.textContent)).toEqual(starts.map((d) => `${formatLocalDate(d)}, ${formatStartWithReference(d)}`));
    expect(sessions.getByRole("link", { name: "Google Calendar" })).toHaveAttribute("href", expect.stringContaining("interop-circle.ics"));
  });

  it("while Season 2 is paused: says so, and sends people to the recordings", () => {
    mockData["events.livePause"] = { season2: true, open_access: true };
    render(<InteropSessions />);

    expect(body()).not.toMatch(/running now/i);
    expect(body()).not.toMatch(/already under way/i);
    expect(screen.getByText("On pause")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: LIVE_PAUSE_NOTICE.heading })).toBeInTheDocument();
    expect(screen.getByText(LIVE_PAUSE_NOTICE.body)).toBeInTheDocument();
    for (const link of screen.getAllByRole("link", { name: LIVE_PAUSE_NOTICE.recordingsLabel })) {
      expect(link).toHaveAttribute("href", LIVE_PAUSE_NOTICE.recordingsHref);
    }

    // Nothing left that only makes sense while sessions run.
    expect(screen.queryByRole("link", { name: /Every session, past and upcoming/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Season Two's weekly time/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Follow the season live/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Season Two, and how it works/ })).toHaveAttribute("href", "/season2");
  });

  it("while Season 2 runs: unchanged", () => {
    render(<InteropSessions />);
    expect(screen.getByText("Running now")).toBeInTheDocument();
    expect(body()).toMatch(/already under way/);
    expect(screen.getByRole("link", { name: /Every session, past and upcoming/ })).toHaveAttribute("href", "/schedule");
    expect(screen.getByRole("link", { name: /Season Two's weekly time/ })).toHaveAttribute("href", "/season-schedule");
    expect(screen.getByRole("link", { name: /Follow the season live on YouTube/ })).toBeInTheDocument();
    expect(screen.queryByText(LIVE_PAUSE_NOTICE.heading)).toBeNull();
  });

  it("while the Circle is on a break: no calendar to add, and no reminder button for a form that isn't there", () => {
    setCircle(true);
    localStorage.setItem("interop-my-vote", "wed");
    render(<InteropSessions />);
    expect(screen.queryByRole("textbox", { name: /Email for Circle reminders/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Get the reminders too/ })).toBeNull();
    expect(body()).not.toMatch(/Add the calendar below/);
    expect(body()).not.toMatch(/Just want it on your calendar/);
    expect(body()).not.toMatch(/New, weekly/);
  });

  it("while the Circle runs: the sign-up, the reminder button and the calendar are there", () => {
    localStorage.setItem("interop-my-vote", "wed");
    render(<InteropSessions />);
    expect(screen.getByRole("textbox", { name: /Email for Circle reminders/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Get the reminders too/ })).toBeInTheDocument();
    expect(body()).toMatch(/Just want it on your calendar/);
    expect(screen.getByText("New, weekly")).toBeInTheDocument();
  });

  it("asks for the dates again after a vote: that hand may have moved them", () => {
    const asked = vi.fn();
    mockData["interopSessions.schedule.onRefetch"] = asked;
    render(<InteropSessions />);
    fireEvent.click(screen.getAllByRole("button", { pressed: false })[0]!);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  /** jsdom measures nothing, so a control's height on a touch screen is read from the classes that set it. */
  const tooSmallToTap = () =>
    Array.from(document.querySelectorAll("a, button"))
      .filter((el) => {
        const classes = el.className.split(/\s+/);
        const floor = ["min-h-11", "min-h-[44px]", "pointer-coarse:min-h-11"].some((c) => classes.includes(c));
        // A minimum height does nothing on inline text.
        return !floor || !["flex", "inline-flex"].some((c) => classes.includes(c));
      })
      .map((el) => el.textContent);

  it.each([
    ["on pause, signed out", true, false],
    ["on pause, signed in", true, true],
    ["running, signed out", false, false],
  ])("%s: every link and button is 44px on a touch screen", (_label, paused, signedIn) => {
    // It measured 36, 38, 38 and 20 on a phone during the pause.
    setCircle(paused);
    mockData["events.livePause"] = { season2: paused, open_access: paused };
    mockData["interopSessions.directory"] = { entries: [{ name: "Ana", repoUrl: "https://github.com/seed/tool", agent: null }], total: 1 };
    if (signedIn) mockData["auth.me"] = { id: 7, name: "Ana", role: "user" };
    localStorage.setItem("interop-my-vote", "wed");
    render(<InteropSessions />);
    expect(screen.getByRole("link", { name: /seed\/tool/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "You are in" })).toBeInTheDocument();
    expect(signedIn ? screen.getByRole("link", { name: "Your profile" }) : screen.getByRole("button", { name: "Create your profile" })).toBeInTheDocument();
    expect(tooSmallToTap()).toEqual([]);
  });

  it("has no small print too faint to read", () => {
    mockData["interopSessions.directory"] = { entries: [{ name: "Ana", repoUrl: null, agent: null }], total: 9 };
    localStorage.setItem("interop-my-vote", "wed");
    render(<InteropSessions />);
    for (const words of [/An email is all reminders need/, /Public, and it is the list/, /Showing the 1 most recently updated of 9/]) {
      expect(screen.getByText(words)).toHaveClass("text-white/70");
    }
  });
});
