/**
 * Bringing Season 2 back after its pause, and the letter that says so, through
 * the real admin procedures on the stand-in database. Two servers, and all or
 * nothing, need a real MySQL: server/live-return.db.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ sendEmail: vi.fn() }));
vi.mock("mysql2/promise", async () => ({ default: (await import("./test-stand-in-db")).standInMysql }));
vi.mock("./_core/email", async (original) => ({ ...(await original<object>()), sendEmail: h.sendEmail }));
vi.mock("./_core/googlecal", () => ({ removeSeriesFromGoogleCalendar: async () => undefined, pushEventToGoogleCalendar: async () => undefined }));

import { eq } from "drizzle-orm";
import { resetStandIn, standInDb, untilQuiet } from "./test-stand-in-db";
import {
  applications, emailLogs, eventAutoReminderDeliveries, eventAutoReminderSends, eventAutoReminders, eventSignups, events,
  newsletterSubscribers, seasonScheduleVotes, sessionDatesSignups, siteSettings, users,
} from "../drizzle/schema";
import { INTEROP_CIRCLE_SEASON, INTEROP_PAUSED_SETTING } from "@shared/interopCircle";
import { LIVE_PAUSE_SETTING } from "@shared/livePause";
import { SEASON2_CURRICULUM, episodeTitle } from "@shared/season2Curriculum";
import { returnDates } from "@shared/seasonReturn";
import type { SeasonSlotTime } from "@shared/seasonSchedule";
import { ENV } from "./_core/env";
import { eventsRouter } from "./routes/events";
import { interopSessionsRouter } from "./routes/interopSessions";
import { liveReturnRouter } from "./routes/liveReturn";
import { seasonScheduleRouter } from "./routes/seasonSchedule";
import { finishReturnLetters, runReturnLetter } from "./lib/returnLetter";
import { syncSeasonSchedules } from "./lib/seasonSchedule";
import { syncInteropCircle } from "./lib/interopCircle";
import { applyLivePause } from "./lib/livePause";
import { ALWAYS_INCLUDE_REMINDER_RECIPIENTS } from "./lib/reminderAlwaysInclude";

(ENV as { cookieSecret: string }).cookieSecret ||= "test-live-return-secret-32-chars!!";

const HOUR = 3_600_000;
/** Gets every session reminder, whatever else happens. */
const ALWAYS = ALWAYS_INCLUDE_REMINDER_RECIPIENTS[0]!.email;
const START = Date.parse("2027-01-15T18:00:00Z"); // a Friday
let now = START;
const goTo = (iso: string) => { now = Date.parse(iso); vi.setSystemTime(now); };

let ip = 0;
const ctx = (role?: string) => ({
  user: role ? { id: 1, role, email: "ada@example.org", name: "Ada" } : null, authMethod: null,
  req: { protocol: "https", ip: `10.95.0.${(ip += 1)}`, headers: {}, socket: {} }, res: {},
}) as never;
const admin = () => liveReturnRouter.createCaller(ctx("admin"));
const schedule = (role?: string) => seasonScheduleRouter.createCaller(ctx(role));

const db = standInDb;
const put = (table: unknown, rows: unknown[]) => db().insert(table as typeof events).values(rows as never);
const set = (key: string, value: string) => db().insert(siteSettings).values({ key, value }).onDuplicateKeyUpdate({ set: { value } });
const setting = async (key: string) => (await db().select().from(siteSettings).where(eq(siteSettings.key, key)))[0]?.value ?? null;
const weekRow = async (week: number) => (await db().select().from(events).where(eq(events.episodeNumber, week)))[0]!;
const dates = async () => Object.fromEntries((await db().select().from(events).where(eq(events.season, "Season 2")))
  .filter((e) => e.status === "upcoming").map((e) => [e.episodeNumber!, e.startTime.toISOString()]));
const letters = () => h.sendEmail.mock.calls.map(([m]) => ({ to: [m.to].flat()[0] as string, subject: m.subject as string, html: m.html as string, template: m.template as string }));

const RAN = ["2026-09-26T18:00:00Z", "2026-10-07T17:00:00Z", "2026-10-14T17:00:00Z", "2026-10-21T17:00:00Z", "2026-10-28T17:00:00Z", "2026-11-04T18:00:00Z"];
const REST = [7, 8, 9, 10, 11, 12, 13];
const WED: SeasonSlotTime = { key: "wed", hourPT: 10 };

/** Season 2 as production has it: six weeks ran, the pause cancelled the rest, and the vote picked Wednesdays. */
async function putPausedSeason(): Promise<void> {
  await put(events, SEASON2_CURRICULUM.map((episode, i) => {
    const start = i < 6 ? Date.parse(RAN[i]!) : Date.UTC(2026, 10, 11 + (i - 6) * 7, 18);
    return {
      id: 100 + episode.week, title: episodeTitle(episode), description: episode.description, type: "episode", season: "Season 2",
      episodeNumber: episode.week, timezone: "PST", startTime: new Date(start), endTime: new Date(start + 2 * HOUR),
      status: i < 6 ? "completed" : "cancelled", manualOverride: i >= 6 ? 1 : 0, reminderSent: i === 6 ? 1 : 0,
      reminderScheduledFor: i === 7 ? new Date("2026-11-17T18:00:00Z") : null, reminderCustomSubject: i === 7 ? "Old news" : null,
    };
  }));
  await put(eventAutoReminders, REST.map((w) => ({ eventId: 100 + w, enabled: 0, audienceMode: "season2_approved", offsetsJson: w === 9 ? [1440] : [10080, 1440, 60, 33] })));
  // Week 7's "in 7 days" went out in November, five days before the pause.
  await put(eventAutoReminderSends, [{ eventId: 107, offsetMinutes: 10080, recipientCount: 1, status: "complete" }]);
  await put(eventAutoReminderDeliveries, [{ eventId: 107, offsetMinutes: 10080, email: "maya@example.org" }]);
  await set(LIVE_PAUSE_SETTING.season2, JSON.stringify({ pausedAt: "2026-11-09T20:00:00Z", cancelledIds: REST.map((w) => 100 + w), remindersOn: REST.map((w) => 100 + w) }));
  await set("season_schedule:season-2:applied", JSON.stringify(WED));
  await set("season_schedule:season-2:decided", "2026-10-02T00:00:00.000Z");
  await set("season_schedule:season-2:leader", JSON.stringify({ slot: "wed", since: Date.parse("2026-10-03T18:00:00Z") }));
  await put(seasonScheduleVotes, [{ season: "Season 2", voterKey: "voter-hill-1", slots: "wed", projectName: "Hill Farm" }]);
}

const sub = (email: string, over: Record<string, unknown> = {}) => ({
  email, source: "other", isActive: 1, prefSeasonal: 1, prefOpenAccess: 1, prefSeason2: 1, prefEvents: 1, notifyRecordings: 1,
  createdAt: new Date("2026-12-24T18:00:00Z"), updatedAt: new Date("2026-12-24T18:05:00Z"), ...over,
});
const pending = (email: string) => sub(email, { isActive: 0, updatedAt: new Date("2026-12-24T18:00:00Z") });

/** Two accepted projects, one waiting for our answer, and people who asked for the dates. */
async function putPeople(): Promise<void> {
  await put(users, [
    { id: 11, email: "Maya@example.org", name: "Maya" }, { id: 12, email: "kai@example.org", name: "Kai" }, { id: 13, email: "later@example.org", name: "Later" },
    { id: 14, email: "muted@example.org", name: "Muted" },
  ]);
  await put(applications, [
    { id: 1, userId: 11, status: "approved" }, { id: 2, userId: 12, status: "active" }, { id: 3, userId: 13, status: "submitted" },
    { id: 4, userId: 12, status: "approved" }, { id: 5, userId: 14, status: "approved" },
  ]);
  await put(newsletterSubscribers, [
    sub("asked@example.org"), sub("maya@example.org"), sub("newsletter-only@example.org"), sub("muted@example.org", { prefSeason2: 0 }),
    sub("left@example.org", { isActive: 0 }), pending("unconfirmed@example.org"), pending("kai@example.org"),
  ]);
  await put(sessionDatesSignups, ["asked@example.org", "maya@example.org", "left@example.org", "unconfirmed@example.org"].map((email) => ({ email, source: "quiet_schedule" })));
  await put(eventSignups, [
    { eventId: 108, email: "friend@example.org", name: "Friend", signupType: "reminder" },
    { eventId: 108, email: "gone@example.org", name: "Gone", signupType: "reminder", cancelledAt: new Date("2026-11-01T00:00:00Z") },
  ]);
}

const planFor = (slot: SeasonSlotTime, first: string, byHand = false, skipped: string[] = []) => ({
  slot, byHand,
  weeks: returnDates(first, slot, REST, new Set(skipped)).flatMap((d) => (d.week == null ? [] : [{ week: d.week, day: d.day }])),
});
const bringBack = (slot = WED, first = "2027-01-27", byHand = false, skipped: string[] = []) => admin().adminBringBack(planFor(slot, first, byHand, skipped));
const letterCard = async (series: "season2" | "interop_circle" = "season2") => {
  const card = await admin().adminLetter({ series });
  if (!card.ready) throw new Error(`no letter: ${card.why}`);
  return card;
};
const realTimeout = globalThis.setTimeout;
/** Let the site write to everyone, a second apart, until it has stopped. Signing each stop link is real work, so this waits for it. */
async function letItSend(work: Promise<unknown> = Promise.resolve()): Promise<void> {
  let quiet = 0;
  for (let last = -1; quiet < 12; ) {
    await new Promise((resolve) => void realTimeout(resolve, 4));
    await untilQuiet();
    await vi.advanceTimersByTimeAsync(1_200);
    quiet = h.sendEmail.mock.calls.length === last ? quiet + 1 : 0;
    last = h.sendEmail.mock.calls.length;
  }
  await work;
  await untilQuiet();
}
/** Press Send, and see it through. */
async function pressAndSend(series: "season2" | "interop_circle" = "season2", maybe = false): Promise<void> {
  const { returnId, facts } = await letterCard(series);
  await admin().adminSendLetter({ series, returnId, facts, maybe });
  await letItSend();
}

let nextLog = 1;
beforeEach(async () => {
  now = START;
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now });
  // What the real one leaves behind for each letter the provider takes.
  h.sendEmail.mockReset().mockImplementation(async (m) => {
    await put(emailLogs, [{ recipientEmail: [m.to].flat()[0], subject: m.subject, template: m.template, inquiryType: m.inquiryType, inquiryId: m.inquiryId, status: "sent", sentAt: new Date() }]);
    return { id: `re_${nextLog++}`, status: "sent" };
  });
  vi.spyOn(console, "log").mockImplementation(() => {});
  resetStandIn();
  await putPausedSeason();
});
afterEach(async () => {
  await untilQuiet();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("bringing the sessions back", () => {
  it("offers the seven weeks that have not met, at the vote's time", async () => {
    await put(events, [{ title: "Open Access", type: "open", season: "Open", status: "upcoming", startTime: new Date("2027-02-03T18:30:00Z"), endTime: new Date("2027-02-03T20:00:00Z") }]);
    const state = await admin().adminState();
    expect(state).toMatchObject({ canReturn: true, paused: true, votedBy: "vote", voted: { label: "Wednesdays at 10am Pacific" }, others: [{ title: "Open Access" }] });
    expect(state.weeks.map((w) => w.week)).toEqual(REST);
    expect(state.weeks[0]!.title).toBe(episodeTitle(SEASON2_CURRICULUM[6]!));
  });

  it("one press dates every week, turns every reminder on, ends the pause, and emails nobody", async () => {
    await bringBack(WED, "2027-01-27", false, ["2027-02-10"]);
    expect(await dates()).toEqual({
      7: "2027-01-27T18:00:00.000Z", 8: "2027-02-03T18:00:00.000Z", 9: "2027-02-17T18:00:00.000Z", 10: "2027-02-24T18:00:00.000Z",
      11: "2027-03-03T18:00:00.000Z", 12: "2027-03-10T18:00:00.000Z", 13: "2027-03-17T17:00:00.000Z",
    });
    expect((await weekRow(13)).timezone).toBe("PDT");
    expect((await weekRow(13)).endTime?.toISOString()).toBe("2027-03-17T19:00:00.000Z");
    const reminders = await db().select().from(eventAutoReminders);
    expect(reminders.map((r) => r.enabled)).toEqual(REST.map(() => 1));
    // The offsets an admin chose for a week are theirs.
    expect(reminders.find((r) => r.eventId === 109)!.offsetsJson).toEqual([1440]);
    expect(await setting(LIVE_PAUSE_SETTING.season2)).toBe("");
    expect((await admin().adminState()).canReturn).toBe(false);
    // The timers that run every five minutes have nothing to say about it either.
    await syncSeasonSchedules({ force: true });
    await finishReturnLetters();
    expect(await dates()).toMatchObject({ 7: "2027-01-27T18:00:00.000Z" });
    expect(h.sendEmail).not.toHaveBeenCalled();
  });

  it("clears what the old date left behind, so Week 7 gets its reminders again", async () => {
    await putPeople();
    await bringBack();
    expect(await db().select().from(eventAutoReminderSends)).toEqual([]);
    expect(await db().select().from(eventAutoReminderDeliveries)).toEqual([]);
    expect(await weekRow(7)).toMatchObject({ reminderSent: 0 });
    expect(await weekRow(8)).toMatchObject({ reminderScheduledFor: null, reminderCustomSubject: null });
    goTo("2027-01-20T18:05:00Z");
    const { runAutoEventReminders } = await import("./jobs/eventReminders");
    await runAutoEventReminders(new Date(now));
    expect(letters().map((l) => l.to.toLowerCase())).toContain("maya@example.org");
    expect(letters().every((l) => l.template === "event_reminder")).toBe(true);
  });

  it("marks reminders already due at a near date as handled, so none arrives saying 7 days", async () => {
    await bringBack(WED, "2027-01-20");
    expect((await db().select().from(eventAutoReminderSends)).map((s) => [s.eventId, s.offsetMinutes])).toEqual([[107, 10080]]);
  });

  it("changes nothing when the vote's time moved on while the admin was looking", async () => {
    const before = await db().select().from(events);
    await expect(bringBack({ key: "sat", hourPT: 11 }, "2027-01-30")).rejects.toThrow("The vote's time is now Wednesdays at 10am Pacific. Look at the dates again, then save.");
    expect(await db().select().from(events)).toEqual(before);
    expect(await setting(LIVE_PAUSE_SETTING.season2)).toContain("cancelledIds");
  });

  it("does it once: a second press finds the sessions on the calendar", async () => {
    await bringBack();
    await expect(bringBack()).rejects.toThrow("Season Two already has sessions on the calendar.");
  });

  it("works between dates too, with no pause to end", async () => {
    await set(LIVE_PAUSE_SETTING.season2, "");
    expect(await admin().adminState()).toMatchObject({ canReturn: true, paused: false });
    await bringBack();
    expect(Object.keys(await dates())).toHaveLength(7);
  });

  it("a page load that applies the pause right after does not cancel them again", async () => {
    await bringBack();
    await applyLivePause(new Date(now));
    expect(Object.keys(await dates())).toHaveLength(7);
  });

  it("resuming with the old dates gone is refused, since nobody would be reminded of anything", async () => {
    await expect(eventsRouter.createCaller(ctx("admin")).adminSetLivePause({ series: "season2", paused: false }))
      .rejects.toThrow("The old dates have passed. Pick new ones under Bring the sessions back.");
    expect(await setting(LIVE_PAUSE_SETTING.season2)).toContain("cancelledIds");
  });

  it("is an admin's to do", async () => {
    await expect(liveReturnRouter.createCaller(ctx("user")).adminBringBack(planFor(WED, "2027-01-27"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(liveReturnRouter.createCaller(ctx()).adminLetter({ series: "season2" })).rejects.toBeTruthy();
  });
});

const saturdayLeadsFor = (hours: number) => Promise.all([
  put(seasonScheduleVotes, [{ season: "Season 2", voterKey: "voter-a-1234", slots: "sat", projectName: "A" }, { season: "Season 2", voterKey: "voter-b-1234", slots: "sat", projectName: "B" }]),
  set("season_schedule:season-2:leader", JSON.stringify({ slot: "sat", since: now - hours * HOUR })),
]);

describe("the vote after that", () => {
  it("moves the weeks from their new dates, edit marks from before the pause and all", async () => {
    await bringBack();
    await saturdayLeadsFor(25);
    await syncSeasonSchedules({ force: true });
    expect(await dates()).toMatchObject({ 7: "2027-01-30T19:00:00.000Z", 8: "2027-02-06T19:00:00.000Z", 13: "2027-03-13T19:00:00.000Z" });
    const page = await schedule().state();
    expect(page).toMatchObject({ scheduled: { key: "sat" }, setByHand: false, newDates: { 7: { day: "2027-01-27" } } });
    // And back again: they still count from the dates the admin chose.
    await db().delete(seasonScheduleVotes).where(eq(seasonScheduleVotes.slots, "sat"));
    await set("season_schedule:season-2:leader", JSON.stringify({ slot: "wed", since: now - 25 * HOUR }));
    await syncSeasonSchedules({ force: true });
    expect(await dates()).toMatchObject({ 7: "2027-01-27T18:00:00.000Z", 13: "2027-03-10T18:00:00.000Z" });
  });

  it("leaves a week an admin moves by hand after the return where they put it", async () => {
    await bringBack();
    await db().update(events).set({ startTime: new Date("2027-02-04T20:00:00Z"), manualOverride: 1 }).where(eq(events.id, 108));
    await saturdayLeadsFor(25);
    await syncSeasonSchedules({ force: true });
    expect(await dates()).toMatchObject({ 7: "2027-01-30T19:00:00.000Z", 8: "2027-02-04T20:00:00.000Z", 9: "2027-02-13T19:00:00.000Z" });
    expect((await schedule("admin").adminState()).sessions.filter((s) => s.staysPut).map((s) => s.week)).toEqual([8]);
  });

  it("writes to nobody about a move until the letter has gone, and to everyone after", async () => {
    await putPeople();
    await bringBack();
    await saturdayLeadsFor(25);
    await syncSeasonSchedules({ force: true });
    expect(h.sendEmail).not.toHaveBeenCalled();
    // The letter carries the dates as they stand when it goes.
    await pressAndSend();
    expect(letters()[0]!.html).toContain("Saturday, January 30 at 11:00 AM PST");
    h.sendEmail.mockClear();
    await db().delete(seasonScheduleVotes).where(eq(seasonScheduleVotes.slots, "sat"));
    await set("season_schedule:season-2:leader", JSON.stringify({ slot: "wed", since: now - 25 * HOUR }));
    await syncSeasonSchedules({ force: true });
    expect(letters().length).toBeGreaterThan(0);
    expect(letters().every((l) => l.subject === "Season Two now meets Wednesdays at 10am Pacific")).toBe(true);
  });

  describe("with a time the admin set by hand", () => {
    const SUN: SeasonSlotTime = { key: "sun", hourPT: 9 };
    const vote = () => schedule().setSlots({ voterKey: "voter-hill-1", slots: ["sat"], projectName: "Hill Farm" });
    beforeEach(() => bringBack(SUN, "2027-01-31", true));

    it("moves nothing, asks nobody for a vote, and says so", async () => {
      await saturdayLeadsFor(48);
      await syncSeasonSchedules({ force: true });
      expect(await dates()).toMatchObject({ 7: "2027-01-31T17:00:00.000Z", 13: "2027-03-14T16:00:00.000Z" });
      expect(await schedule().state()).toMatchObject({ setByHand: true, scheduled: { label: "Sundays at 9am Pacific" } });
      await expect(vote()).rejects.toThrow("The organizers set the time for these weeks, so there is no vote on it right now. The picks you saved before are kept.");
      const { activeSeasonVoteOpen } = await import("./lib/seasonSchedule");
      expect(await activeSeasonVoteOpen()).toBe(false);
    });

    it("Follow the vote hands it back", async () => {
      await saturdayLeadsFor(48);
      await schedule("admin").adminPin({ slot: null });
      expect(await dates()).toMatchObject({ 7: "2027-02-06T19:00:00.000Z" });
      expect(await schedule().state()).toMatchObject({ setByHand: false });
      await expect(vote()).resolves.toEqual({ ok: true });
    });
  });
});

describe("the letter", () => {
  beforeEach(putPeople);
  const everybody = ["asked@example.org", ALWAYS, "friend@example.org", "kai@example.org", "maya@example.org"].sort();
  const reached = () => letters().map((l) => l.to.toLowerCase()).sort();

  it("there is none during the pause, and none before the sessions are back", async () => {
    expect(await admin().adminLetter({ series: "season2" })).toEqual({ ready: false, why: "paused" });
    await set(LIVE_PAUSE_SETTING.season2, "");
    expect(await admin().adminLetter({ series: "season2" })).toEqual({ ready: false, why: "not_back" });
  });

  it("shows who gets it and why, before anything is sent", async () => {
    await bringBack();
    const card = await letterCard();
    expect(card.people.map((p) => [p.email.toLowerCase(), p.reason]).sort()).toEqual([
      ["asked@example.org", "asked"], [ALWAYS, "always"], ["friend@example.org", "reminder"],
      // Kai typed their address into the newsletter form and never confirmed it. That is not a no.
      ["kai@example.org", "project"], ["maya@example.org", "project"],
    ].sort());
    // On the newsletter since the page began to ask, from a page nobody noted.
    expect(card.maybe.map((p) => p.email)).toEqual(["newsletter-only@example.org"]);
    expect(card).toMatchObject({ unconfirmed: 1, maybeIncluded: false, maybeLeft: 1, sent: 0, left: 5, pressedAt: null, sending: false, replacing: null });
    expect(card.letter.subject).toBe("Season Two is back: Wednesdays at 10am Pacific");
    expect(card.letter.html).toContain("Wednesday, January 27 at 10:00 AM PST");
    expect(card.letter.html).not.toContain("token=");
    expect(h.sendEmail).not.toHaveBeenCalled();
  });

  it("goes to each person once on a press, however often it is pressed or the timer looks", async () => {
    await bringBack();
    await runReturnLetter("season2", { delayMs: 0 });
    expect(h.sendEmail).not.toHaveBeenCalled(); // nobody has pressed Send
    await pressAndSend();
    expect(reached()).toEqual(everybody);
    expect(await letterCard()).toMatchObject({ sent: 5, left: 0, sending: false });
    await pressAndSend();
    await finishReturnLetters();
    expect(reached()).toEqual(everybody);
    const maya = letters().find((l) => l.to === "Maya@example.org")!;
    expect(maya.html).toContain("Hi Maya,");
    expect(maya.html).toContain("Your project is in the Season.");
    expect(maya.html).toMatch(/email-preferences\?token=[^"]+mute=season2/);
  });

  it("goes to the people who may have asked only on the admin's tick, and says why to them", async () => {
    await bringBack();
    await pressAndSend();
    expect(reached()).toEqual(everybody);
    // Ticked afterwards: only the ones who have not had it.
    h.sendEmail.mockClear();
    await pressAndSend("season2", true);
    expect(reached()).toEqual(["newsletter-only@example.org"]);
    expect(letters()[0]!.html).toContain("You joined our newsletter.");
    expect(await letterCard()).toMatchObject({ sent: 6, left: 0, maybeLeft: 0, maybeIncluded: true });
  });

  it("without the table yet, the people who asked are among those who may have", async () => {
    await db().delete(sessionDatesSignups);
    await db().update(newsletterSubscribers).set({ createdAt: new Date("2026-12-01T00:00:00Z") }).where(eq(newsletterSubscribers.email, "newsletter-only@example.org"));
    await bringBack();
    const card = await letterCard();
    expect(card.people.map((p) => p.email)).not.toContain("asked@example.org");
    // Joined before the page asked anybody anything: not one of them.
    expect(card.maybe.map((p) => p.email)).toEqual(["asked@example.org"]);
  });

  it("whoever leaves the newsletter does not get it, whatever put them on the list", async () => {
    await bringBack();
    const { unsubscribeAllCommunity } = await import("./lib/emailPrefs");
    for (const email of ["asked@example.org", "maya@example.org", "newsletter-only@example.org"]) await unsubscribeAllCommunity(email);
    const card = await letterCard();
    expect([...card.people, ...card.maybe].map((p) => p.email.toLowerCase()).sort()).toEqual([ALWAYS, "friend@example.org", "kai@example.org"].sort());
    await pressAndSend("season2", true);
    expect(reached()).toEqual([ALWAYS, "friend@example.org", "kai@example.org"].sort());
  });

  it("finishes by itself after the hourly limit or a deploy cut it short", async () => {
    await bringBack();
    const real = h.sendEmail.getMockImplementation()!;
    h.sendEmail.mockImplementation(async (m) => (letters().length > 2 ? { id: null, status: "rate_limited" } : real(m)));
    await pressAndSend();
    expect(await letterCard()).toMatchObject({ sent: 2, left: 3, sending: true });
    h.sendEmail.mockImplementation(real);
    await letItSend(finishReturnLetters());
    const got = (await db().select().from(emailLogs)).map((l) => l.recipientEmail.toLowerCase()).sort();
    expect(got).toEqual(everybody);
    expect(await letterCard()).toMatchObject({ sent: 5, left: 0, sending: false });
  });

  it("stops trying after a day, and leaves the rest to another press", async () => {
    await bringBack();
    h.sendEmail.mockResolvedValue({ id: null, status: "held" });
    await pressAndSend();
    goTo("2027-01-16T19:00:00Z");
    h.sendEmail.mockClear();
    await finishReturnLetters();
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(await letterCard()).toMatchObject({ sent: 0, left: 5, sending: false });
  });

  it("does not write again to someone whose letter was on its way when a server stopped, and names them", async () => {
    await bringBack();
    const { returnId } = await letterCard();
    const log = (recipientEmail: string, status: string) => ({ recipientEmail, subject: "s", template: "live_sessions_back", inquiryType: "season2", inquiryId: returnId, status, sentAt: new Date(now - 10 * 60_000) });
    await put(emailLogs, [log("kai@example.org", "queued"), log("friend@example.org", "complained"), ...Array.from({ length: 3 }, () => log("asked@example.org", "failed"))]);
    await pressAndSend();
    expect(reached()).toEqual([ALWAYS, "maya@example.org"].sort());
    expect(await letterCard()).toMatchObject({ stuck: ["kai@example.org"], failed: ["asked@example.org"], left: 0, sending: false });
  });

  it("is not sent if the vote moved the dates while the admin was reading, and then says what it read", async () => {
    await bringBack();
    const { returnId, facts } = await letterCard();
    await saturdayLeadsFor(25);
    await syncSeasonSchedules({ force: true });
    await expect(admin().adminSendLetter({ series: "season2", returnId, facts })).rejects.toThrow("The dates have changed since this letter was drawn up. Look at it again, then send.");
    expect(h.sendEmail).not.toHaveBeenCalled();
    await pressAndSend();
    expect(letters()).toHaveLength(5);
    expect(letters().every((l) => l.html.includes("Saturday, January 30 at 11:00 AM PST"))).toBe(true);
  });

  it("no vote moves the sessions until the last letter is out, so everyone reads the same dates", async () => {
    await bringBack();
    const real = h.sendEmail.getMockImplementation()!;
    h.sendEmail.mockImplementation(async (m) => (letters().length > 2 ? { id: null, status: "rate_limited" } : real(m)));
    await pressAndSend();
    await saturdayLeadsFor(25);
    await syncSeasonSchedules({ force: true });
    expect(await dates()).toMatchObject({ 7: "2027-01-27T18:00:00.000Z" });
    h.sendEmail.mockReset().mockImplementation(real);
    await letItSend(finishReturnLetters());
    expect(letters().every((l) => l.html.includes("Wednesday, January 27 at 10:00 AM PST"))).toBe(true);
    // Then it moves, and they all hear.
    h.sendEmail.mockClear();
    await syncSeasonSchedules({ force: true });
    expect(await dates()).toMatchObject({ 7: "2027-01-30T19:00:00.000Z" });
    expect(reached()).toEqual(everybody);
  });

  it("a session moved by hand while it goes out ends it, and the card offers the rest the new dates", async () => {
    await bringBack();
    const real = h.sendEmail.getMockImplementation()!;
    h.sendEmail.mockImplementation(async (m) => (letters().length > 2 ? { id: null, status: "rate_limited" } : real(m)));
    await pressAndSend();
    await db().update(events).set({ startTime: new Date("2027-01-28T20:00:00Z"), manualOverride: 1 }).where(eq(events.id, 107));
    h.sendEmail.mockReset().mockImplementation(real);
    await letItSend(finishReturnLetters());
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(await letterCard()).toMatchObject({ sent: 2, left: 3, sending: false });
    await pressAndSend();
    expect(letters()).toHaveLength(3);
    expect(letters()[0]!.html).toContain("Thursday, January 28 at 12:00 PM PST");
  });

  it("everyone who had it hears when the vote moves the Season, except whoever stopped Season letters since", async () => {
    await bringBack();
    await pressAndSend();
    h.sendEmail.mockClear();
    const { muteTopic } = await import("./lib/emailPrefs");
    await muteTopic("friend@example.org", "season2");
    await saturdayLeadsFor(25);
    await syncSeasonSchedules({ force: true });
    // The one who asked on the schedule page was told the time could move, and heard nothing when it did.
    expect(reached()).toEqual([ALWAYS, "asked@example.org", "kai@example.org", "maya@example.org"].sort());
    expect(letters()[0]!.subject).toBe("Season Two now meets Saturdays at 11am Pacific");
  });

  it("says when the first reminder leaves, whether or not the letter has gone", async () => {
    await bringBack();
    expect((await letterCard()).reminders).toEqual({ next: new Date("2027-01-20T18:00:00.000Z"), started: false });
    goTo("2027-01-20T18:05:00Z");
    const { runAutoEventReminders } = await import("./jobs/eventReminders");
    await runAutoEventReminders(new Date(now));
    expect((await letterCard()).reminders).toEqual({ next: new Date("2027-01-26T18:00:00.000Z"), started: true });
  });

  it("is not sent if the sessions were paused again before the press reached us", async () => {
    await bringBack();
    const { returnId, facts } = await letterCard();
    await eventsRouter.createCaller(ctx("admin")).adminSetLivePause({ series: "season2", paused: true });
    await expect(admin().adminSendLetter({ series: "season2", returnId, facts })).rejects.toThrow("The dates have changed since this letter was drawn up.");
    expect(h.sendEmail).not.toHaveBeenCalled();
  });

  it("stops before the next letter when an admin pauses the sessions again", async () => {
    await bringBack();
    const real = h.sendEmail.getMockImplementation()!;
    h.sendEmail.mockImplementation(async (m) => {
      if (letters().length === 2) await set(LIVE_PAUSE_SETTING.season2, JSON.stringify({ pausedAt: new Date(now).toISOString(), cancelledIds: [] }));
      return real(m);
    });
    await pressAndSend();
    await letItSend(finishReturnLetters());
    expect(letters()).toHaveLength(2);
    // And it is over: the timer has nothing left to look at.
    expect(JSON.parse((await setting("season_schedule:season-2:return_letter"))!)).toMatchObject({ closedAt: expect.any(String) });
  });

  it("the next return has a letter of its own, which tells whoever had the last one that it replaces it", async () => {
    await bringBack();
    await pressAndSend();
    h.sendEmail.mockClear();
    await eventsRouter.createCaller(ctx("admin")).adminSetLivePause({ series: "season2", paused: true });
    goTo("2027-01-29T18:00:00Z");
    // Someone new since, who has nothing to replace.
    await put(newsletterSubscribers, [sub("new@example.org")]);
    await put(sessionDatesSignups, [{ email: "new@example.org", source: "quiet_schedule" }]);
    await bringBack(WED, "2027-02-10");
    const card = await letterCard();
    expect(card).toMatchObject({ sent: 0, left: 6, pressedAt: null });
    expect(card.people.filter((p) => p.earlier).map((p) => p.email.toLowerCase()).sort()).toEqual(everybody);
    expect(card.replacing!.subject).toBe("New dates for Season Two: Wednesdays at 10am Pacific");
    expect(card.replacing!.html).toContain("These dates replace the ones in our letter of January 15.");

    await pressAndSend();
    expect(reached()).toEqual([...everybody, "new@example.org"].sort());
    for (const l of letters()) {
      const isNew = l.to === "new@example.org";
      expect(l.subject).toBe(isNew ? "Season Two is back: Wednesdays at 10am Pacific" : "New dates for Season Two: Wednesdays at 10am Pacific");
      expect(l.html.includes("These dates replace the ones in our letter of January 15.")).toBe(!isNew);
      expect(l.html).toContain("Wednesday, February 10 at 10:00 AM PST");
    }
  });

  it("pausing by mistake and resuming at once does not read as if nobody had been told", async () => {
    await bringBack();
    await pressAndSend();
    const events2 = eventsRouter.createCaller(ctx("admin"));
    await events2.adminSetLivePause({ series: "season2", paused: true });
    goTo("2027-01-15T18:02:00Z");
    await events2.adminSetLivePause({ series: "season2", paused: false });
    const card = await letterCard();
    expect(card.people.every((p) => p.earlier != null)).toBe(true);
    expect(card.replacing!.letterOf).toBeInstanceOf(Date);
  });
});

describe("the Circle", () => {
  const circleAdmin = () => interopSessionsRouter.createCaller(ctx("admin"));
  beforeEach(async () => {
    // Its last week was in November. Every row since is gone or never was.
    await put(events, [{ id: 300, title: "Interoperability Circle", type: "special", season: INTEROP_CIRCLE_SEASON, status: "completed", startTime: new Date("2026-11-04T18:00:00Z"), endTime: new Date("2026-11-04T19:30:00Z") }]);
    await put(eventSignups, [{ eventId: 300, email: "bo@example.org", name: "Bo", signupType: "reminder" }, { eventId: 300, email: "left@example.org", name: "Left", signupType: "reminder", cancelledAt: new Date("2026-12-01T00:00:00Z") }]);
    await set(INTEROP_PAUSED_SETTING, "1");
  });

  it("comes back without a word, and then writes to everyone still signed up, once", async () => {
    expect(await admin().adminLetter({ series: "interop_circle" })).toEqual({ ready: false, why: "paused" });
    await circleAdmin().adminSetPaused({ paused: false });
    await syncInteropCircle({ force: true });
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect((await letterCard("interop_circle")).people).toEqual([{ email: "bo@example.org", name: "Bo", reason: "circle", fate: null, earlier: null }]);
    await pressAndSend("interop_circle");
    await runReturnLetter("interop_circle", { delayMs: 0 });
    expect(letters()).toHaveLength(1);
    expect(letters()[0]!.html).toMatch(/interop-sessions\?leave=/);
    expect(letters()[0]!.subject).toMatch(/^The Interoperability Circle is back: /);
  });
});
