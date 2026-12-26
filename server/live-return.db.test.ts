/**
 * What only a real MySQL can show about bringing sessions back: a return is
 * saved whole or not at all, and with two servers running everyone still gets
 * exactly one letter, also when the one that was sending dies.
 *
 * "Two servers" are two copies of the app's modules, each with its own
 * connections, as Railway runs them. The rest is server/live-return.test.ts.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, like } from "drizzle-orm";
import mysql from "mysql2/promise";
import {
  applications, emailLogs, eventAutoReminderSends, eventAutoReminders, events, siteSettings, users,
} from "../drizzle/schema";
import type { SeasonScheduleConfig } from "@shared/seasonSchedule";

const h = vi.hoisted(() => ({
  /** Every letter the provider took, from either server. */
  taken: [] as string[],
  afterEach: null as null | ((n: number) => Promise<void>),
  failAt: 0,
  claims: 0,
  season: null as unknown,
}));

// The provider is ours; the log it leaves is the app's own, in the database.
vi.mock("./_core/email", async (original) => ({
  ...(await original<object>()),
  sendEmail: async (m: { to: string; subject: string; template: string; inquiryType: string; inquiryId: number }) => {
    const { writeEmailAttempt } = await import("./emailTracking");
    const log = { recipients: [{ email: m.to }], subject: m.subject, template: m.template, inquiryType: m.inquiryType, inquiryId: m.inquiryId };
    const emailLogIds = await writeEmailAttempt({ ...log, status: "queued" });
    h.taken.push(m.to.toLowerCase());
    await writeEmailAttempt({ ...log, emailLogIds, status: "sent", resendEmailId: `re_test_${h.taken.length}` });
    await h.afterEach?.(h.taken.length);
    return { id: `re_test_${h.taken.length}`, status: "sent" };
  },
}));
// Season 2 is on other tests' rows, so the letter's Season is ours. The lock,
// the settings and the log are real.
vi.mock("./lib/livePause", async (original) => ({ ...(await original<object>()), isSeriesPaused: async () => false }));
vi.mock("./lib/seasonSchedule", async (original) => {
  const real = await original<typeof import("./lib/seasonSchedule")>();
  return {
    ...real,
    claimOverdueReminders: async (...args: Parameters<typeof real.claimOverdueReminders>) => {
      if (h.failAt && ++h.claims === h.failAt) throw new Error("the database went away");
      return real.claimOverdueReminders(...args);
    },
    resolveSeasonState: async (...args: Parameters<typeof real.resolveSeasonState>) =>
      h.season ? { back: { id: RETURN_ID, weeks: {} }, told: [], scheduled: { label: "Wednesdays at 10am Pacific" }, setByHand: false } : real.resolveSeasonState(...args),
    syncSeasonNow: async (...args: Parameters<typeof real.syncSeasonNow>) => (h.season ? null : real.syncSeasonNow(...args)),
    seasonEpisodeRows: async (...args: Parameters<typeof real.seasonEpisodeRows>) => (h.season ? h.season : real.seasonEpisodeRows(...args)),
  };
});

const skipIfNoDb = !process.env.DATABASE_URL;
const STAMP = Date.now();
const RETURN_ID = Math.floor(STAMP / 1000);
const LETTER_KEYS = ["season_schedule:season-2:return_letter", "season_schedule:season-2:told"];
const emails = Array.from({ length: 12 }, (_, i) => `return-${STAMP}-${i}@example.com`);
const mine = (sent: string[]) => sent.filter((e) => e.startsWith(`return-${STAMP}`)).sort();

const db = async () => (await (await import("./db")).getDb())!;

describe.skipIf(skipIfNoDb)("one letter each, with two servers running", () => {
  type Server = typeof import("./lib/returnLetter");
  const servers: Server[] = [];

  beforeAll(async () => {
    const database = await db();
    for (const [i, email] of emails.entries()) {
      await database.insert(users).values({ openId: `return-${STAMP}-${i}`, name: `Return ${i}`, email, loginMethod: "email" });
      const [user] = await database.select({ id: users.id }).from(users).where(eq(users.email, email));
      await database.insert(applications).values({
        userId: user!.id, status: "approved", projectName: `Return ${STAMP} ${i}`, projectType: "early_stage", location: "Test Valley", vision: "A village.",
        landStatus: "owned", teamSize: 3, teamDescription: "Three", regenerativePractices: "Swales", governanceApproach: "Consent",
        communityEngagement: "Work days", timeCommitment: "Weekly", fundingNeeds: "Tools",
      });
    }
    h.season = [{ id: 1, week: 7, title: "Week 7: Test", startTime: new Date(STAMP + 9 * 86_400_000), endTime: null, status: "upcoming", manualOverride: 0 }];
    servers.push(await import("./lib/returnLetter"));
    vi.resetModules();
    servers.push(await import("./lib/returnLetter"));
    expect(servers[0]).not.toBe(servers[1]);
  }, 60_000);

  afterAll(async () => {
    h.season = null;
    h.afterEach = null;
    const database = await db();
    const ids = (await database.select({ id: users.id }).from(users).where(inArray(users.email, emails))).map((u) => u.id);
    if (ids.length) await database.delete(applications).where(inArray(applications.userId, ids));
    await database.delete(users).where(inArray(users.email, emails));
    await database.delete(emailLogs).where(and(eq(emailLogs.template, "live_sessions_back"), eq(emailLogs.inquiryId, RETURN_ID)));
    await database.delete(siteSettings).where(inArray(siteSettings.key, LETTER_KEYS));
  });

  beforeEach(async () => {
    h.taken.length = 0;
    h.afterEach = null;
    const database = await db();
    await database.delete(emailLogs).where(and(eq(emailLogs.template, "live_sessions_back"), eq(emailLogs.inquiryId, RETURN_ID)));
    await database.delete(siteSettings).where(inArray(siteSettings.key, LETTER_KEYS));
  });

  it("both told to send at the same moment, twice over", async () => {
    const card = await servers[0]!.returnLetterCard("season2");
    if (!card.ready) throw new Error(card.why);
    await servers[0]!.pressSend("season2", { returnId: RETURN_ID, facts: card.facts, maybe: false, adminId: null });
    await Promise.all([0, 1, 0, 1].map((i) => servers[i]!.runReturnLetter("season2", { delayMs: 0 })));
    // Whoever found the lock taken looks again, as the five-minute timer does.
    await Promise.all(servers.map((s) => s.finishReturnLetters()));
    expect(mine(h.taken)).toEqual([...emails].sort());
    // The card counts everyone in the database, and another test file can add
    // an accepted project while this one runs: its "left" read 1 once, with
    // every letter here sent (2026-12-26). So only these twelve are counted.
    const after = await servers[1]!.returnLetterCard("season2");
    if (!after.ready) throw new Error(after.why);
    expect(after.sending).toBe(false);
    const fates = after.people.filter((p) => emails.includes(p.email)).map((p) => p.fate);
    expect(fates).toEqual(emails.map(() => "sent"));
  }, 60_000);

  it("the one that is sending loses its connection half way: it stops, and the other finishes", async () => {
    const card = await servers[0]!.returnLetterCard("season2");
    if (!card.ready) throw new Error(card.why);
    await servers[0]!.pressSend("season2", { returnId: RETURN_ID, facts: card.facts, maybe: false, adminId: null });
    h.afterEach = async (n) => {
      if (n !== 4) return;
      // As when a server is killed or a proxy cuts it off: MySQL frees the lock at once.
      const other = await mysql.createConnection({ uri: process.env.DATABASE_URL! });
      const [rows] = await other.query<mysql.RowDataPacket[]>("SELECT IS_USED_LOCK('regen-job:season-schedules') AS holder");
      await other.query(`KILL ${Number(rows[0]!.holder)}`);
      for (let free = 0; !free; ) {
        const [now] = await other.query<mysql.RowDataPacket[]>("SELECT IS_FREE_LOCK('regen-job:season-schedules') AS free");
        free = Number(now[0]!.free);
      }
      await other.end();
    };
    const first = await servers[0]!.runReturnLetter("season2", { delayMs: 0 });
    expect(h.taken).toHaveLength(4);
    expect(first).toMatchObject({ sent: 4 });
    await servers[1]!.finishReturnLetters();
    expect(mine(h.taken)).toEqual([...emails].sort());
  }, 60_000);
});

describe.skipIf(skipIfNoDb)("all or nothing", () => {
  const SEASON = "Return Test";
  const PREFIX = "season_schedule:return-test:%";
  const config: SeasonScheduleConfig = {
    season: SEASON, name: "Return Test", weeks: ["2026-11-07", "2026-11-14", "2026-11-21"], opening: { key: "sat", hourPT: 11 },
    offered: [{ key: "sat", hourPT: 11 }], followsFrom: new Date("2026-10-01T00:00:00Z"), minutes: 120, revealNamesAt: 7, selectionVideos: false,
  };
  const now = new Date("2027-01-15T18:00:00Z");
  const plan = { slot: { key: "sat" as const, hourPT: 11 }, byHand: false, weeks: [{ week: 1, day: "2027-01-30" }, { week: 2, day: "2027-02-06" }, { week: 3, day: "2027-02-13" }] };

  async function cleanup() {
    const database = await db();
    const ids = (await database.select({ id: events.id }).from(events).where(eq(events.season, SEASON))).map((r) => r.id);
    if (ids.length) {
      await database.delete(eventAutoReminderSends).where(inArray(eventAutoReminderSends.eventId, ids));
      await database.delete(eventAutoReminders).where(inArray(eventAutoReminders.eventId, ids));
      await database.delete(events).where(inArray(events.id, ids));
    }
    await database.delete(siteSettings).where(like(siteSettings.key, PREFIX));
  }
  const everything = async () => {
    const database = await db();
    const rows = await database.select().from(events).where(eq(events.season, SEASON));
    const ids = rows.map((r) => r.id);
    return {
      rows,
      reminders: await database.select().from(eventAutoReminders).where(inArray(eventAutoReminders.eventId, ids)),
      sends: await database.select().from(eventAutoReminderSends).where(inArray(eventAutoReminderSends.eventId, ids)),
      settings: await database.select().from(siteSettings).where(like(siteSettings.key, PREFIX)),
    };
  };

  beforeAll(async () => {
    await cleanup();
    const database = await db();
    for (const [i, day] of config.weeks.entries()) {
      await database.insert(events).values({ title: `Week ${i + 1}: Test`, type: "episode", season: SEASON, episodeNumber: i + 1, startTime: new Date(`${day}T19:00:00Z`), status: "cancelled" });
    }
    const [first] = await database.select({ id: events.id }).from(events).where(and(eq(events.season, SEASON), eq(events.episodeNumber, 1)));
    await database.insert(eventAutoReminders).values({ eventId: first!.id, enabled: 0, audienceMode: "season2_approved", offsetsJson: [1440] });
    await database.insert(eventAutoReminderSends).values({ eventId: first!.id, offsetMinutes: 1440, recipientCount: 3 });
  });
  afterAll(cleanup);

  it("the database fails on the last week: no date, no reminder and no setting has changed", async () => {
    const { bringSeasonBack } = await import("./lib/seasonReturn");
    const before = await everything();
    h.claims = 0;
    h.failAt = 3;
    await expect(bringSeasonBack(config, plan, now)).rejects.toThrow("the database went away");
    h.failAt = 0;
    const leader = (all: Awaited<ReturnType<typeof everything>>) => ({ ...all, settings: all.settings.filter((s) => !s.key.endsWith(":leader")) });
    expect(leader(await everything())).toEqual(leader(before));

    // Then it answers again, and the same press saves all of it.
    await bringSeasonBack(config, plan, now);
    const after = await everything();
    expect(after.rows.map((r) => [r.status, r.startTime.toISOString()])).toEqual([
      ["upcoming", "2027-01-30T19:00:00.000Z"], ["upcoming", "2027-02-06T19:00:00.000Z"], ["upcoming", "2027-02-13T19:00:00.000Z"],
    ]);
    expect(after.reminders.map((r) => r.enabled)).toEqual([1, 1, 1]);
    expect(after.sends).toEqual([]);
  });

  it("two admins press at once: one saves, the other hears that it is done", async () => {
    await cleanup();
    const database = await db();
    for (const [i, day] of config.weeks.entries()) {
      await database.insert(events).values({ title: `Week ${i + 1}: Test`, type: "episode", season: SEASON, episodeNumber: i + 1, startTime: new Date(`${day}T19:00:00Z`), status: "cancelled" });
    }
    const one = await import("./lib/seasonReturn");
    vi.resetModules();
    const two = await import("./lib/seasonReturn");
    const results = await Promise.allSettled([one.bringSeasonBack(config, plan, now), two.bringSeasonBack(config, plan, now)]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(String((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason)).toMatch(/already has sessions on the calendar/);
  }, 30_000);
});
