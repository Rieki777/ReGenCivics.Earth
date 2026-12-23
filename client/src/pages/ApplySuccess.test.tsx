/**
 * /apply/success: what a land steward reads the moment their application goes
 * in. Until 2026-12-23 it said the Season was live and promised a reminder
 * before every session while every session was paused.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));
vi.mock("@/components/SEO", () => ({ default: () => null, SEO: () => null }));
vi.mock("@/components/BackButton", () => ({ BackButton: () => null }));

// The window is worked out when the module loads. Mocked so these tests keep
// their meaning after March 20, 2027 (as in ApplySignedOut.test.tsx).
const win = vi.hoisted(() => ({ now: new Date("2026-12-23T18:00:00Z") }));
vi.mock("@shared/applicationWindow", async (orig) => {
  const real = await orig<typeof import("@shared/applicationWindow")>();
  const s = () => real.intakeStatus(win.now);
  return {
    ...real,
    get APPLICATIONS() { return s(); },
    get APPLICATIONS_CLOSED_LINE() { return real.applicationCopy(s()).closedLine; },
  };
});

import ApplySuccess from "./ApplySuccess";
import { mockData } from "../../../harness/trpc-stub";
import { PAUSED_SEASON_STATE, RUNNING_NOW, RUNNING_SEASON_STATE } from "../../../harness/seasonFixtures";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";

const body = () => document.body.textContent ?? "";
const hrefOf = (name: string | RegExp) => screen.getByRole("link", { name }).getAttribute("href");
/** What only running calls can say. */
const CALL_PROMISES = /is live now|weekly time|follow along live|reminder/i;
const setPause = (season2: boolean) => { mockData["events.livePause"] = { season2, open_access: season2 }; };
const stepTitles = () => screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
/** Every week on the calendar has met. */
const EVERY_WEEK_RAN = {
  ...RUNNING_SEASON_STATE,
  sessions: RUNNING_SEASON_STATE.sessions.map((s) => ({ ...s, status: "completed" })),
};

describe("/apply/success", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T18:00:00Z") });
    win.now = new Date("2026-12-23T18:00:00Z");
    mockData["seasonSchedule.state"] = PAUSED_SEASON_STATE;
    setPause(true);
  });
  afterEach(() => {
    vi.useRealTimers();
    for (const k of Object.keys(mockData)) delete mockData[k];
  });

  it("while the calls are paused, offers the recordings and promises no session", () => {
    render(<ApplySuccess />);
    expect(body()).toContain(LIVE_PAUSE_NOTICE.heading);
    expect(body()).toContain(LIVE_PAUSE_NOTICE.ifAccepted);
    expect(hrefOf(LIVE_PAUSE_NOTICE.recordingsLabel)).toBe("/recordings");
    expect(body()).not.toMatch(CALL_PROMISES);
  });

  it("while the calls run, links the Season Schedule and promises the reminders", () => {
    vi.setSystemTime(new Date(RUNNING_NOW));
    mockData["seasonSchedule.state"] = RUNNING_SEASON_STATE;
    setPause(false);
    render(<ApplySuccess />);
    expect(body()).toContain("Season 2 is live now");
    expect(hrefOf("Season Schedule")).toBe("/season-schedule");
    expect(body()).toMatch(/reminder before every session/);
    expect(body()).not.toContain(LIVE_PAUSE_NOTICE.heading);
  });

  // Six weeks ran and seven are still to come, whatever the planned dates do.
  it.each(["2026-12-23T18:00:00Z", "2027-01-05T18:00:00Z"])("on %s with no pause and no dates, says the dates will come by email", (day) => {
    vi.setSystemTime(new Date(day));
    win.now = new Date(day);
    setPause(false);
    render(<ApplySuccess />);
    expect(stepTitles()).toContain("Season 2's next sessions have no dates yet");
    expect(body()).toContain(LIVE_PAUSE_NOTICE.ifAccepted);
    expect(hrefOf(LIVE_PAUSE_NOTICE.recordingsLabel)).toBe("/recordings");
    expect(body()).not.toMatch(CALL_PROMISES);
    expect(body()).not.toContain(LIVE_PAUSE_NOTICE.heading);
  });

  it("once every week has run, says so and offers the recordings", () => {
    vi.setSystemTime(new Date("2027-03-10T18:00:00Z"));
    win.now = new Date("2027-03-10T18:00:00Z");
    mockData["seasonSchedule.state"] = EVERY_WEEK_RAN;
    setPause(false);
    render(<ApplySuccess />);
    expect(stepTitles()).toContain("Season 2's weekly sessions are done");
    expect(hrefOf(LIVE_PAUSE_NOTICE.recordingsLabel)).toBe("/recordings");
    expect(body()).not.toMatch(CALL_PROMISES);
    expect(body()).not.toMatch(/we will email you when the next dates/);
  });

  it.each([
    ["the pause has not answered", () => { delete mockData["events.livePause"]; }],
    ["the sessions have not loaded", () => { setPause(false); delete mockData["seasonSchedule.state"]; }],
  ])("claims nothing about the sessions while %s", (_what, arrange) => {
    arrange();
    render(<ApplySuccess />);
    expect(body()).not.toMatch(CALL_PROMISES);
    expect(body()).not.toContain(LIVE_PAUSE_NOTICE.heading);
    expect(body()).toContain("We review applications as they come in");
  });

  it("after March 20 says the application is held for the next season, with no session promised", () => {
    win.now = new Date("2027-04-10T18:00:00Z");
    setPause(false);
    render(<ApplySuccess />);
    expect(body()).toContain("Season 2 applications are closed. We'll hold your application for the next season.");
    expect(body()).not.toMatch(CALL_PROMISES);
  });

  it("does not let Season 2's pause speak for Season 3", () => {
    win.now = new Date("2027-10-01T18:00:00Z");
    render(<ApplySuccess />);
    expect(hrefOf("follow along live")).toBe("/schedule#follow-along");
  });

  it("leads to the application's own status page", () => {
    render(<ApplySuccess />);
    expect(hrefOf("See your application")).toBe("/apply/status");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("uses no em dash", () => {
    render(<ApplySuccess />);
    expect(body()).not.toContain(String.fromCharCode(0x2014));
  });
});
