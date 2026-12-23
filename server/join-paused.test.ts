/**
 * GET /join against the pause switches: the route, with no database behind it.
 * The link is on phones and in old emails for months, so it has to say the
 * calls are paused while they are, and open the studio again by itself after.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { RIVERSIDE_ROOM_URL } from "@shared/sessionLinks";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import { INTEROP_CIRCLE_SEASON, INTEROP_PAUSED_NOTICE } from "@shared/interopCircle";

const state = {
  live: { season2: false, open_access: false },
  circle: false,
  lookupFails: false,
  row: null as Record<string, unknown> | null,
  voteOpen: true,
};
vi.mock("./lib/livePause", () => ({
  livePauseStatus: async () => {
    if (state.lookupFails) throw new Error("database down");
    return state.live;
  },
}));
vi.mock("./lib/interopCircle", () => ({ isCirclePaused: async () => state.circle }));
vi.mock("./lib/seasonSchedule", () => ({ activeSeasonVoteOpen: async () => state.voteOpen }));
vi.mock("./db", () => {
  const node: Record<string, unknown> = {};
  for (const m of ["select", "from", "where"]) node[m] = () => node;
  node.limit = async () => (state.row ? [state.row] : []);
  return { getDb: async () => node };
});

const { registerCalendarFeedRoutes } = await import("./routes/calendarFeed");

let server: Server;
let base = "";
beforeAll(async () => {
  const app = express();
  registerCalendarFeedRoutes(app);
  await new Promise<void>((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
});
afterAll(() => new Promise<void>((resolve) => { server.close(() => resolve()); }));
beforeEach(() => {
  state.live = { season2: false, open_access: false };
  state.circle = false;
  state.lookupFails = false;
  state.row = null;
  state.voteOpen = true;
});

async function join(path = "/join") {
  const res = await fetch(base + path, { redirect: "manual" });
  return { status: res.status, location: res.headers.get("location"), body: await res.text(), cache: res.headers.get("cache-control") };
}

describe("GET /join", () => {
  // The line followed the pause alone until 2026-12-23, so it would have asked
  // for votes after the last week had run (server/lib/seasonSchedule.sync.test.ts
  // has when the vote is open).
  it("asks for a vote on the call time only while there is one", async () => {
    expect((await join()).body).toContain("Vote on call times here");
    state.voteOpen = false;
    expect((await join()).body).not.toContain("Vote on call times here");
  });

  it("says the calls are paused while every series is, and offers no studio", async () => {
    state.live = { season2: true, open_access: true };
    state.circle = true;
    const { status, body, cache } = await join();
    expect(status).toBe(200);
    expect(body).toContain(LIVE_PAUSE_NOTICE.heading);
    expect(body).not.toContain(RIVERSIDE_ROOM_URL);
    // Five minutes: lifting the pause shows here almost at once.
    expect(cache).toBe("public, max-age=300");
  });

  it("opens the studio again as soon as one series is back", async () => {
    state.live = { season2: true, open_access: false };
    state.circle = true;
    state.voteOpen = false;
    const { body } = await join();
    expect(body).toContain(RIVERSIDE_ROOM_URL);
    // Season 2 is still paused, so its call time is not up for a vote.
    expect(body).not.toContain("Vote on call times here");
  });

  it("does not send a paused session's old invite to its stored room", async () => {
    state.live = { season2: true, open_access: false };
    state.row = { season: "Season 2", type: "episode", title: "Week 8", riversideRoomUrl: null, zoomUrl: "https://zoom.us/j/999" };
    const { status, location, body } = await join("/join?e=8");
    expect(status).toBe(200);
    expect(location).toBeNull();
    expect(body).toContain(LIVE_PAUSE_NOTICE.heading);
  });

  it("tells a Circle invite the Circle is on a break", async () => {
    state.circle = true;
    state.row = { season: INTEROP_CIRCLE_SEASON, type: "special", title: "Interoperability Circle", riversideRoomUrl: null, zoomUrl: null };
    expect((await join("/join?e=9")).body).toContain(INTEROP_PAUSED_NOTICE);
  });

  it("still sends a one-off call to its room while everything else is paused", async () => {
    state.live = { season2: true, open_access: true };
    state.circle = true;
    state.row = { season: null, type: "special", title: "Land steward Q&A", riversideRoomUrl: null, zoomUrl: "https://zoom.us/j/999" };
    const { status, location } = await join("/join?e=10");
    expect(status).toBe(302);
    expect(location).toBe("https://zoom.us/j/999");
  });

  it("opens the studio when the pause cannot be read, so a database hiccup never shuts a live call", async () => {
    state.lookupFails = true;
    const { status, body } = await join();
    expect(status).toBe(200);
    expect(body).toContain(RIVERSIDE_ROOM_URL);
  });
});
