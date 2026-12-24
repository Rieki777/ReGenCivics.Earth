/** Which live sessions a page may invite people to (/land names any, /play an Open Access call). */
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));

import { mockData } from "../../../harness/trpc-stub";
import { PAUSED_SEASON_STATE, RUNNING_NOW, RUNNING_SEASON_STATE } from "../../../harness/seasonFixtures";
import { useSessionsAhead } from "./SessionsButton";

const ahead = () => renderHook(() => useSessionsAhead()).result.current;

describe("useSessionsAhead", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T07:00:00.000Z") });
    mockData["seasonSchedule.state"] = PAUSED_SEASON_STATE;
  });
  afterEach(() => {
    vi.useRealTimers();
    for (const k of Object.keys(mockData)) delete mockData[k];
  });

  it("nothing is ahead through a pause, or before the site has answered", () => {
    expect(ahead()).toEqual({ season: false, openCall: false });
    mockData["events.livePause"] = { season2: true, open_access: true };
    expect(ahead()).toEqual({ season: false, openCall: false });
  });

  it("tells a Season week from an Open Access call", () => {
    mockData["events.livePause"] = { season2: true, open_access: false };
    expect(ahead()).toEqual({ season: false, openCall: true });
    vi.setSystemTime(new Date(RUNNING_NOW));
    mockData["seasonSchedule.state"] = RUNNING_SEASON_STATE;
    mockData["events.livePause"] = { season2: false, open_access: true };
    expect(ahead()).toEqual({ season: true, openCall: false });
  });

  it("no Open Access call once the planned ones have gone by", () => {
    mockData["events.livePause"] = { season2: true, open_access: false };
    vi.setSystemTime(new Date("2027-05-01T18:00:00.000Z"));
    expect(ahead()).toEqual({ season: false, openCall: false });
  });
});
