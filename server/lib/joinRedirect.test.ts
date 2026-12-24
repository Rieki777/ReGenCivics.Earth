import { describe, expect, it } from "vitest";
import { HOLOS_REGEN_CIVICS_URL, HYLO_SEEDS_URL } from "@shared/communityLinks";
import { RIVERSIDE_ROOM_URL, SITE_ORIGIN } from "@shared/sessionLinks";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import { INTEROP_CIRCLE_SEASON, INTEROP_CIRCLE_TITLE, INTEROP_PAUSED_NOTICE } from "@shared/interopCircle";
import { OPEN_ACCESS_TITLE } from "@shared/sessionClock";
import {
  hostIsOldStudio,
  joinLandingHtml,
  joinPauseFor,
  parseJoinEventId,
  resolveJoinRedirectTarget,
  safeExternalHttpUrl,
} from "./joinRedirect";

describe("parseJoinEventId", () => {
  it("accepts positive integers as strings or numbers", () => {
    expect(parseJoinEventId("42")).toBe(42);
    expect(parseJoinEventId(7)).toBe(7);
    expect(parseJoinEventId(["9"])).toBe(9);
  });

  it("rejects missing, zero, negative, and non-integers", () => {
    expect(parseJoinEventId(undefined)).toBeNull();
    expect(parseJoinEventId(null)).toBeNull();
    expect(parseJoinEventId("")).toBeNull();
    expect(parseJoinEventId("0")).toBeNull();
    expect(parseJoinEventId("-1")).toBeNull();
    expect(parseJoinEventId("3.5")).toBeNull();
    expect(parseJoinEventId("abc")).toBeNull();
    expect(parseJoinEventId({})).toBeNull();
  });
});

describe("safeExternalHttpUrl", () => {
  it("allows http and https", () => {
    expect(safeExternalHttpUrl("https://zoom.us/j/1")).toBe("https://zoom.us/j/1");
    expect(safeExternalHttpUrl(" http://example.com/room ")).toBe("http://example.com/room");
  });

  it("rejects open-redirect payloads", () => {
    expect(safeExternalHttpUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalHttpUrl("data:text/html,hi")).toBeNull();
    expect(safeExternalHttpUrl("/relative")).toBeNull();
    expect(safeExternalHttpUrl("not a url")).toBeNull();
    expect(safeExternalHttpUrl(null)).toBeNull();
    expect(safeExternalHttpUrl("")).toBeNull();
  });
});

describe("resolveJoinRedirectTarget", () => {
  it("returns null when there is no event, so /join stays on this site", () => {
    expect(resolveJoinRedirectTarget(null)).toBeNull();
  });

  it("skips a stored old-studio URL and uses the backup meeting link", () => {
    expect(hostIsOldStudio(RIVERSIDE_ROOM_URL)).toBe(true);
    expect(
      resolveJoinRedirectTarget({
        riversideRoomUrl: "https://riverside.com/studio/custom-room",
        zoomUrl: "https://zoom.us/j/999",
      }),
    ).toBe("https://zoom.us/j/999");
  });

  it("uses a non-studio room URL when that is what the event stores", () => {
    expect(
      resolveJoinRedirectTarget({
        riversideRoomUrl: "https://enterholos.com/holon?h=regen-civics-seeds",
        zoomUrl: "https://zoom.us/j/999",
      }),
    ).toBe("https://enterholos.com/holon?h=regen-civics-seeds");
  });

  it("uses zoomUrl when the studio field is empty", () => {
    expect(
      resolveJoinRedirectTarget({
        riversideRoomUrl: null,
        zoomUrl: "https://zoom.us/j/999",
      }),
    ).toBe("https://zoom.us/j/999");
  });

  it("returns null when stored URLs are missing, unsafe, or only the old studio", () => {
    expect(resolveJoinRedirectTarget({ riversideRoomUrl: null, zoomUrl: null })).toBeNull();
    expect(
      resolveJoinRedirectTarget({
        riversideRoomUrl: "javascript:evil",
        zoomUrl: "/relative",
      }),
    ).toBeNull();
    expect(resolveJoinRedirectTarget({ riversideRoomUrl: RIVERSIDE_ROOM_URL, zoomUrl: null })).toBeNull();
    expect(
      resolveJoinRedirectTarget({
        riversideRoomUrl: "javascript:evil",
        zoomUrl: "https://zoom.us/j/ok",
      }),
    ).toBe("https://zoom.us/j/ok");
  });
});

describe("joinLandingHtml", () => {
  it("leads with a studio join button and keeps the other gather places", () => {
    const html = joinLandingHtml(null, { callTimeVote: true });
    expect(RIVERSIDE_ROOM_URL).toBe(
      "https://riverside.com/studio/rieki-cordon-riekis-studio/wvhy-zyit",
    );
    expect(html).toContain(`<a class="join-call" href="${RIVERSIDE_ROOM_URL}">Join the call</a>`);
    expect(html).toContain(`<a class="vote-times" href="${SITE_ORIGIN}/season-schedule">Vote on call times here</a>`);
    expect(html).toContain(".vote-times");
    expect(html.indexOf('class="join-call"')).toBeLessThan(html.indexOf('class="vote-times"'));
    expect(html).toContain("min-height: 72px");
    expect(html).toContain("min-height: 64px");
    expect(html).toContain("width: 100%");
    expect(html).toContain("background: #1a472a");
    expect(html).toContain("color: #ffffff");
    expect(html).toContain("outline: 3px solid #111111");
    expect(html).toContain(HOLOS_REGEN_CIVICS_URL);
    expect(html).toContain(HYLO_SEEDS_URL);
    expect(html).toContain("Watch on YouTube");
    expect(html).toContain("/schedule");
    expect(html.indexOf('class="join-call"')).toBeLessThan(html.indexOf(HOLOS_REGEN_CIVICS_URL));
  });
});

const RUNNING = { season2: false, open_access: false, circle: false };
const ALL_PAUSED = { season2: true, open_access: true, circle: true };
const WEEK_8 = { season: "Season 2", type: "episode", title: "Week 8: Tokenomics Part 1" };
const OPEN_CALL = { season: "Open", type: "open", title: OPEN_ACCESS_TITLE };
const CIRCLE_WEEK = { season: INTEROP_CIRCLE_SEASON, type: "special", title: INTEROP_CIRCLE_TITLE };
const ONE_OFF = { season: null, type: "special", title: "Land steward Q&A" };

describe("joinPauseFor", () => {
  it("answers plain /join with the pause only when every series is paused", () => {
    expect(joinPauseFor(null, ALL_PAUSED)).toBe("live");
    expect(joinPauseFor(null, RUNNING)).toBeNull();
    for (const back of ["season2", "open_access", "circle"] as const) {
      expect(joinPauseFor(null, { ...ALL_PAUSED, [back]: false }), back).toBeNull();
    }
  });

  it("answers a session's own link by that session's series", () => {
    expect(joinPauseFor(WEEK_8, { ...RUNNING, season2: true })).toBe("live");
    expect(joinPauseFor(WEEK_8, { ...ALL_PAUSED, season2: false })).toBeNull();
    expect(joinPauseFor(OPEN_CALL, { ...RUNNING, open_access: true })).toBe("live");
    expect(joinPauseFor(CIRCLE_WEEK, { ...RUNNING, circle: true })).toBe("circle");
    expect(joinPauseFor(CIRCLE_WEEK, { ...ALL_PAUSED, circle: false })).toBeNull();
  });

  it("never blocks a one-off call that belongs to no paused series", () => {
    expect(joinPauseFor(ONE_OFF, ALL_PAUSED)).toBeNull();
  });
});

describe("joinLandingHtml while the calls are paused", () => {
  it("offers the recordings in place of the studio and the time vote", () => {
    const html = joinLandingHtml("live");
    expect(html).toContain(`<h1>${LIVE_PAUSE_NOTICE.heading}</h1>`);
    expect(html).toContain(`<title>${LIVE_PAUSE_NOTICE.heading}</title>`);
    expect(html).toContain(LIVE_PAUSE_NOTICE.body);
    expect(html).toContain(`<a class="join-call" href="${SITE_ORIGIN}/recordings">${LIVE_PAUSE_NOTICE.recordingsLabel}</a>`);
    expect(html).not.toContain(RIVERSIDE_ROOM_URL);
    expect(html).not.toMatch(/Join the call|Vote on call times/);
    // The places the community still meets stay.
    expect(html).toContain(HOLOS_REGEN_CIVICS_URL);
    expect(html).toContain(HYLO_SEEDS_URL);
  });

  it("says the Circle is on a break on a Circle link, and points to the Circle page", () => {
    const html = joinLandingHtml("circle");
    expect(html).toContain(`<h1>${INTEROP_CIRCLE_TITLE}</h1>`);
    expect(html).toContain(INTEROP_PAUSED_NOTICE);
    expect(html).toContain(`<a class="join-call" href="${SITE_ORIGIN}/interop-sessions">`);
    expect(html).not.toContain(RIVERSIDE_ROOM_URL);
  });

  it("uses no em dash in any state", () => {
    for (const pause of [null, "live", "circle"] as const) {
      expect(joinLandingHtml(pause)).not.toContain(String.fromCharCode(0x2014));
    }
  });
});
