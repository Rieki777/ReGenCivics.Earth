/**
 * The words a reader without JavaScript is served, held to the page's own rule
 * for when a session may be offered.
 *
 * The pages decide it in two hooks (SessionsButton.tsx): an Open Access call
 * is ahead while the catalog holds a date to come and the switch reads
 * running, and a Season session while the Season's rows and switch say it is
 * running or about to start. The server decides the same two things for the
 * words it serves (openCalls and seasonCalls in server/_core/crawler-content.ts).
 * Each case here puts one state in front of both and asks for one answer, so a
 * page and its served words cannot say two things.
 */
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));

import { mockData } from "../../../harness/trpc-stub";
import { BACK_NOW, BACK_SEASON_STATE, PAUSED_SEASON_STATE, RUNNING_NOW, RUNNING_SEASON_STATE } from "../../../harness/seasonFixtures";
import { openCalls, seasonCalls, type LiveSessions } from "../../../server/_core/crawler-content";
import { seasonProgress } from "@shared/seasonProgress";
import { ACTIVE_SEASON, SEASON_SCHEDULES } from "@shared/seasonSchedule";
import type { LivePauseStatus } from "@shared/livePause";
import { useOpenCallAhead, useSessionsAhead } from "./SessionsButton";

type SeasonState = { sessions: { week: number; startTime: string; endTime: string | null; status: string }[] };

/** The Season's standing as the server reads it: its rows and its switch, through the shared rule. */
function standing(state: SeasonState, paused: boolean, now: Date) {
  return {
    ...seasonProgress({
      rows: state.sessions.map((r) => ({ week: r.week, start: new Date(r.startTime), end: r.endTime ? new Date(r.endTime) : null, status: r.status })),
      paused,
      now,
      total: SEASON_SCHEDULES[ACTIVE_SEASON].weeks.length,
    }),
    setByHand: false,
  } as unknown as NonNullable<LiveSessions["season"]>;
}

afterEach(() => {
  vi.useRealTimers();
  for (const k of Object.keys(mockData)) delete mockData[k];
});

describe("an Open Access call: the page's button and the served words decide alike", () => {
  const WHILE_DATED = "2026-12-24T07:00:00.000Z";
  const AFTER_THE_LAST = "2027-05-01T18:00:00.000Z";
  const answers: [string, LivePauseStatus | undefined][] = [
    ["no answer yet", undefined],
    ["both running", { season2: false, open_access: false }],
    ["Season Two paused", { season2: true, open_access: false }],
    ["the Open Access calls paused", { season2: false, open_access: true }],
    ["both paused", { season2: true, open_access: true }],
  ];

  for (const [when, now] of [["while a date is ahead", WHILE_DATED], ["after the last planned date", AFTER_THE_LAST]] as const) {
    it.each(answers)(`${when}, with %s`, (_name, pause) => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
      mockData["seasonSchedule.state"] = PAUSED_SEASON_STATE;
      if (pause) mockData["events.livePause"] = pause;
      const page = renderHook(() => useOpenCallAhead()).result.current;
      const served = openCalls({ pause: pause ?? null, season: null }, new Date(now));
      expect(served === "ahead").toBe(page);
      // With no answer the words say nothing, and the page offers no session.
      if (!pause) expect(served).toBe("unknown");
    });
  }

  it("covers a state where a call is ahead and one where it is not", () => {
    expect(openCalls({ pause: { season2: false, open_access: false }, season: null }, new Date(WHILE_DATED))).toBe("ahead");
    expect(openCalls({ pause: { season2: false, open_access: false }, season: null }, new Date(AFTER_THE_LAST))).toBe("none");
  });
});

describe("a Season Two session: the page's button and the served words decide alike", () => {
  const cases: [string, string, SeasonState, LivePauseStatus | undefined, boolean][] = [
    ["paused, six weeks in", "2026-12-24T07:00:00.000Z", PAUSED_SEASON_STATE as unknown as SeasonState, { season2: true, open_access: true }, false],
    ["running, with weeks ahead", RUNNING_NOW, RUNNING_SEASON_STATE as unknown as SeasonState, { season2: false, open_access: false }, true],
    ["back after the pause, with new dates", BACK_NOW, BACK_SEASON_STATE as unknown as SeasonState, { season2: false, open_access: false }, true],
    ["the pause lifted and no dates set", "2026-12-24T07:00:00.000Z", PAUSED_SEASON_STATE as unknown as SeasonState, { season2: false, open_access: false }, false],
    ["no answer from the switch", RUNNING_NOW, RUNNING_SEASON_STATE as unknown as SeasonState, undefined, false],
  ];

  it.each(cases)("%s", (_name, now, state, pause, ahead) => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
    mockData["seasonSchedule.state"] = state;
    if (pause) mockData["events.livePause"] = pause;
    const page = renderHook(() => useSessionsAhead()).result.current.season;
    // With no answer from the switch the server has no standing to read either.
    const served = seasonCalls({ pause: pause ?? null, season: pause ? standing(state, pause.season2, new Date(now)) : null });
    expect(page).toBe(ahead);
    expect(served === "ahead").toBe(ahead);
  });

  it("the server reads paused, between dates and no answer apart, and offers a session in none of them", () => {
    const at = new Date("2026-12-24T07:00:00.000Z");
    const rows = PAUSED_SEASON_STATE as unknown as SeasonState;
    expect(seasonCalls({ pause: null, season: standing(rows, true, at) })).toBe("paused");
    expect(seasonCalls({ pause: null, season: standing(rows, false, at) })).toBe("none");
    expect(seasonCalls({ pause: null, season: null })).toBe("unknown");
  });
});
