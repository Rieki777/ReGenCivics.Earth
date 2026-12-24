/**
 * The event lists, the two votes that set session times, and the admin's changes.
 *
 * Until 2026-12-23 a list waited up to two seconds for the syncs, so that the
 * first load after a vote showed the new time. The promise is the same and is
 * kept the other way round: whoever moves a session waits until its rows are
 * written, and a list never waits for anybody. Nobody waits for the letters a
 * move sends to everyone signed up.
 *
 * The real code, on the stand-in database (server/test-stand-in-db.ts).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ sendEmail: vi.fn() }));
vi.mock("mysql2/promise", async () => ({ default: (await import("./test-stand-in-db")).standInMysql }));
vi.mock("./_core/email", async (original) => ({ ...(await original<object>()), sendEmail: h.sendEmail }));
// Every letter carries a signed link, and real signing runs beside the event
// loop: on a busy machine it ends after untilQuiet() has stopped waiting.
vi.mock("./lib/emailLinkSecret", async (original) => ({ ...(await original<object>()), signEmailLink: async () => "signed" }));
vi.mock("./_core/googlecal", () => ({ removeSeriesFromGoogleCalendar: async () => undefined, pushEventToGoogleCalendar: async () => undefined }));

import { eq } from "drizzle-orm";
import { countRounds, holdNextAnswer, resetStandIn, standInDb, untilQuiet } from "./test-stand-in-db";
import { eventAutoReminders, eventSignups, events, interopTimeVotes, seasonScheduleVotes, siteSettings } from "../drizzle/schema";
import { SEASON2_CURRICULUM, episodeTitle } from "@shared/season2Curriculum";
import { SEASON2_EPISODE_DATES, sessionEndUtc, sessionStartUtc } from "@shared/sessionClock";
import { INTEROP_APPLIED_SETTING, INTEROP_CIRCLE_SEASON, INTEROP_LEADER_SETTING, INTEROP_PAUSED_SETTING } from "@shared/interopCircle";
import { LIVE_PAUSE_SETTING } from "@shared/livePause";
import { eventsRouter } from "./routes/events";
import { interopSessionsRouter } from "./routes/interopSessions";
import { seasonScheduleRouter } from "./routes/seasonSchedule";
import { syncCatalogEvents } from "./lib/syncCatalogEvents";
import { syncInteropCircle } from "./lib/interopCircle";
import { syncSeasonSchedules } from "./lib/seasonSchedule";

const DAY = 86_400_000;
const START = Date.parse("2026-10-20T20:00:00Z"); // a Tuesday
let now = START;

let ip = 0;
const ctx = (role?: string) => ({
  user: role ? { id: 1, role, email: "ada@example.org", name: "Ada" } : null, authMethod: null,
  req: { protocol: "https", ip: `10.94.0.${(ip += 1)}`, headers: {}, socket: {} }, res: {},
}) as never;
const visitor = () => eventsRouter.createCaller(ctx());
const admin = () => eventsRouter.createCaller(ctx("admin"));
const circle = () => interopSessionsRouter.createCaller(ctx());
const season = () => seasonScheduleRouter.createCaller(ctx());

const put = (table: unknown, rows: unknown[]) => standInDb().insert(table as typeof events).values(rows as never);
const set = (key: string, value: string) =>
  standInDb().insert(siteSettings).values({ key, value }).onDuplicateKeyUpdate({ set: { value } });
const starts = (rows: Array<{ season: string | null; startTime: Date; status: string }>, name: string) =>
  rows.filter((r) => r.season === name && r.status === "upcoming").map((r) => r.startTime.toISOString());

/** Weeks 5 to 13 still to come on Saturdays, the way they opened. */
async function putSeason(): Promise<void> {
  await put(events, SEASON2_EPISODE_DATES.map((day, i) => ({
    title: episodeTitle(SEASON2_CURRICULUM[i]!), description: SEASON2_CURRICULUM[i]!.description, type: "episode", season: "Season 2",
    episodeNumber: SEASON2_CURRICULUM[i]!.week, timezone: "PDT", startTime: sessionStartUtc(day), endTime: sessionEndUtc(day),
    status: sessionEndUtc(day).getTime() < now ? "completed" : "upcoming",
  })));
}
/** Two Circle weeks on Tuesdays, someone signed up, and Thursday one hand short of a lead it held for days. */
async function putCircle(): Promise<void> {
  await put(events, [7, 14].map((days) => ({
    title: "Circle", type: "special", season: INTEROP_CIRCLE_SEASON, status: "upcoming", timezone: "PDT",
    startTime: new Date(Date.parse("2026-10-20T17:00:00Z") + days * DAY), endTime: new Date(Date.parse("2026-10-20T18:00:00Z") + days * DAY),
  })));
  for (const row of await standInDb().select({ id: events.id }).from(events).where(eq(events.season, INTEROP_CIRCLE_SEASON))) {
    await put(eventSignups, [{ eventId: row.id, email: "ana@example.org" }]);
  }
  await put(interopTimeVotes, [{ slot: "tue", voterKey: "voter-one-1" }, { slot: "thu", voterKey: "voter-two-2" }]);
  await set(INTEROP_APPLIED_SETTING, "tue");
  await set(INTEROP_LEADER_SETTING, JSON.stringify({ slot: "thu", since: now - 3 * DAY }));
}

beforeEach(async () => {
  // Ten minutes on for each test, so the once-a-minute upkeep is due again.
  now += 600_000;
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now });
  h.sendEmail.mockReset().mockResolvedValue({ id: "1" });
  resetStandIn();
});
afterEach(async () => {
  await untilQuiet();
  vi.useRealTimers();
});

describe("a list never waits", () => {
  const lists: Array<[string, () => Promise<unknown[]>]> = [
    ["events.list", () => visitor().list()],
    ["events.getBySeason", () => visitor().getBySeason({ season: "Season 2" })],
    ["events.adminList", () => admin().adminList()],
  ];

  it.each(lists)("%s answers after one trip to the database, with the upkeep still going", async (_name, list) => {
    await putSeason();
    const { value, rounds } = await countRounds(list);
    expect(value.length).toBeGreaterThan(0);
    expect(rounds).toBe(1);
    await untilQuiet();
    // The upkeep did its work beside it: the catalogue's dates are in.
    expect((await standInDb().select().from(events)).filter((e) => e.type === "open")).toHaveLength(12);
  });

  it("starts the upkeep once a minute, however many people open the page", async () => {
    await putSeason();
    await syncCatalogEvents();
    const upkeeps = async () => {
      const { questions } = await countRounds(async () => {
        await Promise.all([visitor().list(), visitor().getBySeason({ season: "Season 2" }), admin().adminList()]);
        await untilQuiet();
      });
      return questions.filter((q) => /^select .* from `events` where .* like /.test(q)).length;
    };
    expect(await upkeeps()).toBe(1);
    vi.setSystemTime(now + 59_000);
    expect(await upkeeps()).toBe(0);
    vi.setSystemTime(now + 60_000);
    expect(await upkeeps()).toBe(1);
  });

  it("waits only for the seed, on a database with no events, and seeds it once", async () => {
    const [mine, theirs] = await Promise.all([visitor().list({ includeCompleted: true }), visitor().list({ includeCompleted: true })]);
    expect(mine.map((e) => e.title)).toContain("Week 1: Selection Day");
    expect(theirs).toHaveLength(mine.length);
    await untilQuiet();
    expect((await standInDb().select().from(events)).filter((e) => e.season === "Season 2")).toHaveLength(13);
    expect(await visitor().getBySeason({ season: "A season nobody planned" })).toEqual([]);
  });
});

describe("a question the database never answers", () => {
  const ended = () => ({ title: "Ended", type: "special", startTime: new Date(now - 7_200_000), endTime: new Date(now - 3_600_000), status: "upcoming" });
  const stored = async (title: string) => (await standInDb().select().from(events)).filter((e) => e.title === title).map((e) => e.status);
  const openAccess = async () => (await standInDb().select().from(events)).filter((e) => e.type === "open").length;

  it.each([
    ["the catalogue", /^select .* from `events` where .* like /],
    ["the sweep", /^update `events` set `status`/],
    ["a vote", /from `interopTimeVotes`/],
  ])("in %s holds up one upkeep, and a later one does its work", async (_where, question) => {
    await putSeason();
    const answerAtLast = holdNextAnswer(question);
    await visitor().list();
    await untilQuiet();
    for (let minute = 0; minute < 3; minute += 1) {
      await vi.advanceTimersByTimeAsync(60_000);
      await untilQuiet();
    }
    await put(events, [ended()]);
    await visitor().list();
    await untilQuiet();
    expect(await stored("Ended")).toEqual(["completed"]);
    expect(await openAccess()).toBe(12);
    answerAtLast();
  });

  it("in the catalogue sync: the next run goes ahead after half a minute, and the late one adds nothing", async () => {
    await putSeason();
    const answerAtLast = holdNextAnswer(/^select .* from `events` where .* like /);
    const stuck = expect(syncCatalogEvents()).rejects.toThrow(/gave up/);
    await untilQuiet();
    const next = syncCatalogEvents();
    await vi.advanceTimersByTimeAsync(30_000);
    await stuck;
    expect((await next).inserted).toBe(12);
    answerAtLast(); // it read a table with no dates in it
    await untilQuiet();
    expect(await openAccess()).toBe(12);
  });

  it("in the seed: the list stops waiting, and a later one fills the table", async () => {
    const answerAtLast = holdNextAnswer(/^select count\(\*\) from `events`/);
    const waiting = expect(visitor().list()).rejects.toThrow(/gave up/);
    await untilQuiet();
    await vi.advanceTimersByTimeAsync(30_000);
    await waiting;
    expect(await visitor().getBySeason({ season: "Season 2" })).toHaveLength(13);
    answerAtLast(); // it counted no sessions
    await untilQuiet();
    expect(await visitor().getBySeason({ season: "Season 2" })).toHaveLength(13);
  });
});

describe("what a list says before the upkeep has written it", () => {
  const at = (hours: number) => new Date(now + hours * 3_600_000);

  it("a session the clock has moved past is over, and one that has begun is live", async () => {
    await put(events, [
      { title: "Ended", type: "special", startTime: at(-3), endTime: at(-1), status: "upcoming" },
      { title: "Ended while live", type: "special", startTime: at(-3), endTime: at(-1), status: "live" },
      { title: "No end time", type: "special", startTime: at(-1), endTime: null, status: "upcoming" },
      { title: "On now", type: "special", startTime: at(-1), endTime: at(1), status: "upcoming" },
      { title: "Tomorrow", type: "special", startTime: at(24), endTime: at(25), status: "upcoming" },
    ]);
    expect((await visitor().list()).map((e) => [e.title, e.status])).toEqual([["On now", "live"], ["Tomorrow", "upcoming"]]);
    expect(Object.fromEntries((await admin().adminList()).map((e) => [e.title, e.status]))).toMatchObject({
      Ended: "completed", "Ended while live": "completed", "No end time": "completed", "On now": "live", Tomorrow: "upcoming",
    });
  });

  it("the event's own page and the Season Schedule say the same", async () => {
    await put(events, [
      { id: 1, title: "Week 4", type: "episode", season: "Season 2", episodeNumber: 4, startTime: at(-3), endTime: at(-1), status: "upcoming" },
      { id: 2, title: "Week 5", type: "episode", season: "Season 2", episodeNumber: 5, startTime: at(-1), endTime: at(1), status: "upcoming" },
      { id: 3, title: "Week 6", type: "episode", season: "Season 2", episodeNumber: 6, startTime: at(200), endTime: at(202), status: "upcoming" },
    ]);
    expect((await season().state()).sessions.map((s) => s.status)).toEqual(["completed", "live", "upcoming"]);
    const pages = await Promise.all([1, 2, 3].map((id) => visitor().getById({ id })));
    expect(pages.map((e) => e.status)).toEqual(["completed", "live", "upcoming"]);
  });

  it("the Circle's own page names no weeks while it is on a break", async () => {
    await putCircle();
    expect((await circle().schedule()).sessions).toHaveLength(2);
    await untilQuiet();
    await set(INTEROP_PAUSED_SETTING, "1");
    expect(await circle().schedule()).toMatchObject({ paused: true, sessions: [], members: 0 });
  });

  it("a paused series shows none of its sessions, even one just added", async () => {
    await putSeason();
    await put(events, [
      { title: "ReGen Civics Open Access Session", type: "open", season: "Open", startTime: at(48), endTime: at(50), status: "upcoming" },
      { title: "Circle", type: "special", season: INTEROP_CIRCLE_SEASON, startTime: at(72), endTime: at(73), status: "upcoming" },
      { title: "Somebody else's call", type: "special", startTime: at(96), endTime: at(97), status: "upcoming" },
    ]);
    await set(LIVE_PAUSE_SETTING.season2, JSON.stringify({ pausedAt: "2026-10-01T00:00:00.000Z", cancelledIds: [] }));
    await set(LIVE_PAUSE_SETTING.open_access, JSON.stringify({ pausedAt: "2026-10-01T00:00:00.000Z", cancelledIds: [] }));
    await set(INTEROP_PAUSED_SETTING, "1");
    expect((await visitor().list()).map((e) => e.title)).toEqual(["Somebody else's call"]);
    await untilQuiet();
    expect((await visitor().list()).map((e) => e.title)).toEqual(["Somebody else's call"]);
  });
});

describe("a vote that moves a session shows on the next load", () => {
  it("the Circle: a hand that gives Thursday the lead again", async () => {
    await putCircle();
    // The letters about the move take their time.
    let posted = (_: unknown) => {};
    h.sendEmail.mockImplementation(() => new Promise((resolve) => { posted = resolve; }));
    let heardBack = false;
    const vote = circle().setSlots({ slots: ["thu"], voterKey: "voter-three-3" }).then(() => { heardBack = true; });
    await untilQuiet();
    expect(h.sendEmail).toHaveBeenCalledTimes(1);
    expect(heardBack).toBe(false);
    await vi.advanceTimersByTimeAsync(8_000);
    await vote;
    const moved = starts(await visitor().getBySeason({ season: INTEROP_CIRCLE_SEASON }), INTEROP_CIRCLE_SEASON);
    expect(moved.slice(0, 2)).toEqual(["2026-10-30T01:00:00.000Z", "2026-11-06T02:00:00.000Z"]); // Thursdays, 6pm Pacific
    posted({ id: "1" });
  });

  it.each([
    ["taking a hand down", () => circle().withdraw({ voterKey: "voter-one-1" })],
    ["an empty set of picks", () => circle().setSlots({ slots: [], voterKey: "voter-one-1" })],
    ["a single pick from an older page", () => circle().vote({ slot: "thu", voterKey: "voter-one-1" })],
  ])("the Circle: %s", async (_what, vote) => {
    await putCircle();
    await vote();
    const moved = starts(await visitor().getBySeason({ season: INTEROP_CIRCLE_SEASON }), INTEROP_CIRCLE_SEASON);
    expect(moved.slice(0, 2)).toEqual(["2026-10-30T01:00:00.000Z", "2026-11-06T02:00:00.000Z"]);
  });

  it("the Circle: a hand that changes nothing yet starts the new leader's day, and no sync", async () => {
    await putCircle();
    await set(INTEROP_LEADER_SETTING, JSON.stringify({ slot: "tue", since: now - 3 * DAY }));
    const { questions } = await countRounds(() => circle().setSlots({ slots: ["thu"], voterKey: "voter-three-3" }));
    expect(questions.some((q) => /GET_LOCK/.test(q))).toBe(false);
    const [leader] = await standInDb().select().from(siteSettings).where(eq(siteSettings.key, INTEROP_LEADER_SETTING));
    expect(JSON.parse(leader!.value)).toEqual({ slot: "thu", since: now });
  });

  it("a Season: the first hand after Wednesday has held the lead for a day", async () => {
    await putSeason();
    await put(seasonScheduleVotes, ["wed", "wed,sat"].map((slots) => ({ season: "Season 2", voterKey: `for-${slots}`, slots, projectName: `Farm for ${slots}` })));
    await set("season_schedule:season-2:applied", JSON.stringify({ key: "sat", hourPT: 11 }));
    await set("season_schedule:season-2:decided", "2026-10-02T00:00:00.000Z");
    await set("season_schedule:season-2:leader", JSON.stringify({ slot: "wed", since: now - 3 * DAY }));
    await season().setSlots({ voterKey: "season-voter-1", slots: ["wed"], projectName: "Hill Farm" });
    const { sessions, scheduled } = await season().state();
    expect(scheduled.key).toBe("wed");
    const ahead = sessions.filter((s) => s.status === "upcoming").map((s) => s.startTime.toISOString());
    expect(ahead.slice(0, 2)).toEqual(["2026-10-28T17:00:00.000Z", "2026-11-04T18:00:00.000Z"]); // Wednesdays, 10am Pacific
    expect(starts(await visitor().list(), "Season 2")).toEqual(ahead);
  });

  it("a Season between dates, or already on the picked time: no sync", async () => {
    await putSeason();
    await standInDb().update(events).set({ status: "cancelled" }).where(eq(events.status, "upcoming"));
    const between = await countRounds(() => season().setSlots({ voterKey: "season-voter-1", slots: ["wed"], projectName: "Hill Farm" }));
    expect(between.questions.some((q) => /GET_LOCK/.test(q))).toBe(false);
    expect(await standInDb().select().from(seasonScheduleVotes)).toHaveLength(1);
  });

  it("a change made while a sync is going gets a run of its own that has read it", async () => {
    await putCircle();
    await put(interopTimeVotes, [{ slot: "thu", voterKey: "voter-three-3" }]);
    let posted = (_: unknown) => {};
    h.sendEmail.mockImplementationOnce(() => new Promise((resolve) => { posted = resolve; }));
    const toThursday = syncInteropCircle({ force: true });
    await untilQuiet(); // it has read the votes, moved the weeks, and is writing to people
    const pin = interopSessionsRouter.createCaller(ctx("admin")).adminPin({ slot: "wed" });
    await untilQuiet();
    posted({ id: "1" });
    expect(await toThursday).toMatchObject({ slot: "thu", moved: 2 });
    expect((await pin).result).toMatchObject({ slot: "wed" });
    const rows = await visitor().getBySeason({ season: INTEROP_CIRCLE_SEASON });
    expect(starts(rows, INTEROP_CIRCLE_SEASON).slice(0, 2)).toEqual(["2026-10-28T23:00:00.000Z", "2026-11-05T00:00:00.000Z"]); // Wednesdays, 4pm Pacific
  });
});

describe("a Season's change made while its sync is going", () => {
  it("gets a run of its own that has read it", async () => {
    await putSeason();
    await set("season_schedule:season-2:applied", JSON.stringify({ key: "sat", hourPT: 11 }));
    await set("season_schedule:season-2:decided", "2026-10-02T00:00:00.000Z");
    await set("season_schedule:season-2:pinned", "wed");
    const answerAtLast = holdNextAnswer(/^update `events` set/);
    const toWednesday = syncSeasonSchedules({ force: true });
    await untilQuiet(); // it has read the pin, and is moving the weeks
    await set("season_schedule:season-2:pinned", "sat");
    const backToSaturday = syncSeasonSchedules({ force: true });
    await untilQuiet();
    answerAtLast();
    expect(await toWednesday).toMatchObject([{ slot: { key: "wed" } }]);
    expect(await backToSaturday).toMatchObject([{ slot: { key: "sat" } }]);
    const week8 = (await standInDb().select().from(events)).find((e) => e.episodeNumber === 8)!;
    expect(week8.startTime).toEqual(sessionStartUtc(SEASON2_EPISODE_DATES[7]!));
  });
});

describe("an admin's change shows on the next load", () => {
  it("a session added to a paused series is cancelled before the admin hears back", async () => {
    await putSeason();
    await set(LIVE_PAUSE_SETTING.open_access, JSON.stringify({ pausedAt: "2026-10-01T00:00:00.000Z", cancelledIds: [] }));
    const { id } = await admin().create({
      title: "ReGen Civics Open Access Session", type: "open", season: "Open", startTime: new Date(now + 5 * DAY).toISOString(),
    });
    const [row] = await standInDb().select().from(events).where(eq(events.id, id));
    expect(row!.status).toBe("cancelled");
  });

  it("a row handed back to the schedule is on the catalogue's words and the vote's time", async () => {
    await putSeason();
    await syncCatalogEvents();
    await set("season_schedule:season-2:applied", JSON.stringify({ key: "sat", hourPT: 11 }));
    await set("season_schedule:season-2:decided", "2026-10-02T00:00:00.000Z");
    const week8 = async () => (await admin().adminList()).find((e) => e.episodeNumber === 8)!;
    const { id, title } = await week8();
    await admin().update({ id, title: "By hand", startTime: "2026-11-13T20:00:00.000Z" });
    expect(await week8()).toMatchObject({ title: "By hand", manualOverride: 1, startTime: new Date("2026-11-13T20:00:00Z") });
    await admin().update({ id, manualOverride: false });
    expect(await week8()).toMatchObject({ title, manualOverride: 0, startTime: sessionStartUtc(SEASON2_EPISODE_DATES[7]!) });
  });

  it("a catalogue date an admin deletes is back at once, not a minute later", async () => {
    await putSeason();
    await syncCatalogEvents();
    const january = (await admin().adminList()).find((e) => e.startTime.toISOString().startsWith("2027-01-07"))!;
    await admin().delete({ id: january.id });
    expect((await admin().adminList()).filter((e) => e.startTime.getTime() === january.startTime.getTime())).toHaveLength(1);
  });

  it("a pause and the end of it", async () => {
    await putSeason();
    await syncCatalogEvents();
    await standInDb().insert(eventAutoReminders).values({ eventId: 5, enabled: 1, audienceMode: "season2_approved", offsetsJson: [60] });
    const ahead = async () => starts(await visitor().list(), "Season 2").length;
    expect(await ahead()).toBe(9);
    await admin().adminSetLivePause({ series: "season2", paused: true });
    expect(await ahead()).toBe(0);
    await admin().adminSetLivePause({ series: "season2", paused: false });
    expect(await ahead()).toBe(9);
  });
});
