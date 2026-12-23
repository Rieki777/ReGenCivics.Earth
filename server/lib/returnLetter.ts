/**
 * Send the letter people were promised while the live sessions were on pause:
 * "We will email you when the next dates are set." The words are
 * shared/returnLetter.ts. This is who gets it, when, and how often.
 *
 * It goes when an admin presses Send on Admin > Events, and at no other time.
 * The press is saved, and the site sends from then on by itself: the hourly
 * limit (50 letters by default) or a deploy can stop a run half way, and the
 * five-minute timer picks up whoever is left, for a day at most.
 *
 * Once to each person:
 *   - One server at a time (jobLock.ts), asked again before every letter.
 *   - Who has had it is read from email_logs inside the lock, by the return's
 *     own id, so the next pause gets a letter of its own.
 *   - A letter logged as queued by a run that died may have gone out. That
 *     person is not written to again, and the card names them.
 *
 * Pausing the sessions again stops it before the next letter.
 *
 * It runs under the lock that moves the sessions, so no vote changes a date
 * between two letters of one run.
 */
import { TRPCError } from "@trpc/server";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { applications, emailLogs, eventSignups, users } from "../../drizzle/schema";
import { getDb } from "../db";
import { datesSignupAudience, emailsBlockingTopic } from "../db/newsletter";
import { APP_BASE_URL, sendEmail } from "../_core/email";
import { logger } from "../_core/logger";
import { alwaysIncludedRecipients } from "../jobs/eventReminders";
import { ALWAYS_INCLUDED_STOP_PATH } from "@shared/eventAutoReminders";
import {
  INTEROP_RETURN_LETTER_SETTING,
  INTEROP_RETURN_SETTING,
  INTEROP_SLOTS_SETTING,
  interopSlot,
  parseOfferedSlots,
} from "@shared/interopCircle";
import type { ListFooter } from "@shared/letterHtml";
import {
  RETURN_REASONS,
  RETURN_SERIES,
  circleReturnLetter,
  seasonReturnLetter,
  type ReturnLetter,
  type ReturnReason,
  type ReturnSeries,
} from "@shared/returnLetter";
import { parseReturnLetterState, parseSeasonReturn, type ReturnLetterState } from "@shared/seasonReturn";
import { ACTIVE_SEASON, SEASON_SCHEDULES, seasonSettingKey } from "@shared/seasonSchedule";
import { managePreferencesUrl } from "./emailPrefs";
import { circleMembers, isCirclePaused, resolveCircleState, unsubscribeLink, upcomingCircleRows } from "./interopCircle";
import { withJobLock } from "./jobLock";
import { isSeriesPaused } from "./livePause";
import { sendPacedEmails } from "./pacedEmail";
import { resolveSeasonState, seasonEpisodeRows } from "./seasonSchedule";
import { getSiteSettings, saveSetting, type Db } from "./siteSettings";

const log = logger("return-letter");

const TEMPLATE = "live_sessions_back";
const KEEP_TRYING_MS = 24 * 3_600_000;
/** A provider that refused an address this often will refuse it again. */
const GIVE_UP_AFTER = 3;
/** A letter still queued after this long belongs to a run that died. */
const STUCK_AFTER_MS = 2 * 60_000;

type Person = { email: string; name: string | null; reason: ReturnReason };

/** Why there is no letter to send yet. */
export type NoLetter = "paused" | "not_back" | "no_dates";

type Loaded =
  | { ready: false; why: NoLetter }
  | {
    ready: true; returnId: number; letter: ReturnLetter; people: Person[];
    /** Written to only if the admin says so. */
    maybe: Person[];
    unconfirmed: number;
  };

const SERIES: Record<ReturnSeries, {
  lock: string;
  stateKey: string;
  paused: () => Promise<boolean>;
  load: (database: Db, now: Date) => Promise<Loaded>;
}> = {
  season2: { lock: "season-schedules", stateKey: seasonSettingKey(ACTIVE_SEASON, "return_letter"), paused: () => isSeriesPaused("season2"), load: loadSeason },
  interop_circle: { lock: "interop-circle", stateKey: INTEROP_RETURN_LETTER_SETTING, paused: isCirclePaused, load: loadCircle },
};

/** One entry per address; whoever comes first gives the reason. */
function oncePerPerson(people: Person[]): Person[] {
  const byEmail = new Map<string, Person>();
  for (const p of people) {
    const email = p.email.trim();
    const key = email.toLowerCase();
    if (!key.includes("@")) continue;
    const known = byEmail.get(key);
    if (!known) byEmail.set(key, { ...p, email });
    else if (!known.name && p.name) known.name = p.name;
  }
  return [...byEmail.values()];
}

async function loadSeason(database: Db, now: Date): Promise<Loaded> {
  const published = SEASON_SCHEDULES[ACTIVE_SEASON];
  const [state, rows, paused] = await Promise.all([
    resolveSeasonState(database, published, now),
    seasonEpisodeRows(database, published.season),
    isSeriesPaused("season2"),
  ]);
  if (paused) return { ready: false, why: "paused" };
  if (!state.back) return { ready: false, why: "not_back" };
  const ahead = rows
    .filter((r) => r.status === "upcoming" && new Date(r.startTime) > now)
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  if (!ahead.length) return { ready: false, why: "no_dates" };

  // The people the reminders go to, taken apart so each letter says why it
  // came, plus those who asked on the schedule page while there were no dates.
  const [projects, reminders, always, asked, blocked] = await Promise.all([
    database
      .select({ email: users.email, name: users.name })
      .from(applications)
      .innerJoin(users, eq(users.id, applications.userId))
      .where(inArray(applications.status, ["approved", "active"])),
    database
      .select({ email: eventSignups.email, name: eventSignups.name })
      .from(eventSignups)
      .where(and(
        inArray(eventSignups.eventId, ahead.map((r) => r.id)),
        eq(eventSignups.signupType, "reminder"),
        isNull(eventSignups.cancelledAt),
      )),
    alwaysIncludedRecipients("season2"),
    datesSignupAudience(),
    emailsBlockingTopic("season2"),
  ]);
  const group = (reason: ReturnReason, found: { email: string | null; name?: string | null }[]): Person[] =>
    found.flatMap((p) => (p.email ? [{ email: p.email, name: p.name ?? null, reason }] : []));
  const people = oncePerPerson([
    ...group("project", projects),
    ...group("reminder", reminders),
    ...group("asked", asked.people),
    ...group("always", always),
  ]).filter((p) => !blocked.has(p.email.toLowerCase()));
  const known = new Set(people.map((p) => p.email.toLowerCase()));
  const maybe = oncePerPerson(group("maybe", asked.maybe)).filter((p) => !known.has(p.email.toLowerCase()));

  const letter = seasonReturnLetter({
    seasonName: published.name,
    slotLabel: state.scheduled.label,
    sessions: ahead.map((r) => ({ title: r.title, week: r.week, start: new Date(r.startTime) })),
    voteOpen: !state.setByHand,
  });
  return { ready: true, returnId: state.back.id, letter, people, maybe, unconfirmed: asked.unconfirmed };
}

async function loadCircle(database: Db, now: Date): Promise<Loaded> {
  const [state, rows, settings] = await Promise.all([
    resolveCircleState(database, now),
    upcomingCircleRows(database, now),
    getSiteSettings([INTEROP_RETURN_SETTING, INTEROP_SLOTS_SETTING]),
  ]);
  if (state.paused) return { ready: false, why: "paused" };
  const back = parseSeasonReturn(settings.get(INTEROP_RETURN_SETTING));
  if (!back) return { ready: false, why: "not_back" };
  const ahead = rows.filter((r) => r.status === "upcoming");
  if (!ahead.length) return { ready: false, why: "no_dates" };
  const members = await circleMembers(database, now);
  const letter = circleReturnLetter({
    slotLabel: interopSlot(state.slot, parseOfferedSlots(settings.get(INTEROP_SLOTS_SETTING))).label,
    sessions: ahead.map((r) => ({ title: r.title, week: null, start: new Date(r.startTime) })),
  });
  const people = oncePerPerson(members.map((m) => ({ ...m, reason: "circle" as const })));
  return { ready: true, returnId: back.id, letter, people, maybe: [], unconfirmed: 0 };
}

async function footerFor(person: Person): Promise<ListFooter> {
  const reason = RETURN_REASONS[person.reason].letter;
  if (person.reason === "circle") return { reason, linkLabel: "Leave the Circle", url: await unsubscribeLink(person.email) };
  // Our team added these by hand, so a preferences link would do nothing for them (ADR-55).
  if (person.reason === "always") return { reason, linkLabel: "Tell us to stop them", url: `${APP_BASE_URL}${ALWAYS_INCLUDED_STOP_PATH}` };
  return { reason, linkLabel: "Stop these emails", url: await managePreferencesUrl(person.email, { mute: "season2" }) };
}

// ─── Who has had it ──────────────────────────────────────────────────────────

type Fate =
  /** Accepted by the mail provider. What became of it after that is not a reason to write twice. */
  | "sent"
  /** On its way, or lost with the server that was sending it. */
  | "queued"
  | "stuck"
  | "failed";

async function fates(database: Db, series: ReturnSeries, returnId: number, now: Date): Promise<Map<string, Fate>> {
  const rows = await database
    .select({ email: emailLogs.recipientEmail, status: emailLogs.status, at: emailLogs.sentAt })
    .from(emailLogs)
    .where(and(eq(emailLogs.template, TEMPLATE), eq(emailLogs.inquiryType, series), eq(emailLogs.inquiryId, returnId)));
  const out = new Map<string, Fate>();
  const refusals = new Map<string, number>();
  for (const row of rows) {
    const email = row.email.trim().toLowerCase();
    if (["sent", "delivered", "bounced", "complained"].includes(row.status)) out.set(email, "sent");
    else if (out.get(email) === "sent") continue;
    else if (row.status === "queued") out.set(email, now.getTime() - new Date(row.at).getTime() > STUCK_AFTER_MS ? "stuck" : "queued");
    else if (row.status === "failed" && !out.has(email)) {
      refusals.set(email, (refusals.get(email) ?? 0) + 1);
      if (refusals.get(email)! >= GIVE_UP_AFTER) out.set(email, "failed");
    }
  }
  return out;
}

// ─── The Admin card ──────────────────────────────────────────────────────────

async function readState(series: ReturnSeries): Promise<ReturnLetterState | null> {
  return parseReturnLetterState((await getSiteSettings([SERIES[series].stateKey])).get(SERIES[series].stateKey));
}

/** The letter, who it goes to, and how far it has got. */
export async function returnLetterCard(series: ReturnSeries, now: Date = new Date()) {
  const database = await getDb();
  if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The database did not answer." });
  const loaded = await SERIES[series].load(database, now);
  if (!loaded.ready) return { ready: false as const, why: loaded.why };
  const [state, had] = await Promise.all([readState(series), fates(database, series, loaded.returnId, now)]);
  const withFate = (p: Person) => ({ ...p, fate: had.get(p.email.toLowerCase()) ?? null });
  const people = loaded.people.map(withFate);
  const maybe = loaded.maybe.map(withFate);
  const thisReturn = state?.returnId === loaded.returnId ? state : null;
  const by = (fate: Fate) => [...people, ...maybe].filter((p) => p.fate === fate);
  return {
    ready: true as const,
    returnId: loaded.returnId,
    subject: loaded.letter.subject,
    // As a project reads it. The links in its last line lead to the page they
    // open, with nobody's name on it.
    html: loaded.letter.html({
      name: "(their name)",
      footer: {
        reason: RETURN_REASONS[series === "season2" ? "project" : "circle"].letter,
        linkLabel: series === "season2" ? "Stop these emails" : "Leave the Circle",
        url: `${APP_BASE_URL}${series === "season2" ? "/email-preferences" : "/interop-sessions"}`,
      },
    }),
    people,
    /** Newsletter members who may have asked, before the site kept a list of who did. */
    maybe,
    /** Whether the letter that was sent off goes to them too. */
    maybeIncluded: thisReturn?.maybe ?? false,
    unconfirmed: loaded.unconfirmed,
    sent: by("sent").length,
    /** Still to be written to, without the ones who may have asked. */
    left: people.filter((p) => p.fate === null).length,
    maybeLeft: maybe.filter((p) => p.fate === null).length,
    stuck: by("stuck").map((p) => p.email),
    failed: by("failed").map((p) => p.email),
    pressedAt: thisReturn?.pressedAt ?? null,
    /** Pressed, and the site is still working through the list. */
    sending: thisReturn != null && thisReturn.closedAt == null,
  };
}

/**
 * An admin pressed Send. `returnId` is the letter they were looking at: if the
 * sessions were paused or brought back again since, nothing goes out.
 * `maybe` is the tick beside the people who may have asked.
 */
export async function pressSend(
  series: ReturnSeries,
  { returnId, maybe, adminId }: { returnId: number; maybe: boolean; adminId: number | null },
  now: Date = new Date(),
): Promise<void> {
  const database = await getDb();
  if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The database did not answer. Nothing was sent." });
  const loaded = await SERIES[series].load(database, now);
  if (!loaded.ready || loaded.returnId !== returnId) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "The dates have changed since this letter was drawn up. Look at it again, then send." });
  }
  const state: ReturnLetterState = { returnId, pressedAt: now.toISOString(), by: adminId, closedAt: null, maybe };
  await saveSetting(database, SERIES[series].stateKey, JSON.stringify(state));
  log.info("letter sent off by an admin", { series, returnId, adminId, maybe });
}

// ─── The sending ─────────────────────────────────────────────────────────────

export type LetterRun = { sent: number; left: number } | { notRun: string };

/** Write to everyone who has not had the letter, if an admin has sent it off and it is not finished. */
export async function runReturnLetter(series: ReturnSeries, opts: { delayMs?: number } = {}): Promise<LetterRun> {
  const { lock: name, stateKey, paused, load } = SERIES[series];
  // The sync that shares this lock is done in seconds, unless it is writing to everyone itself.
  const run = await withJobLock(name, async (lock): Promise<LetterRun> => {
    const database = await getDb();
    if (!database) return { notRun: "unavailable" };
    const now = new Date();
    const [state, loaded] = await Promise.all([readState(series), load(database, now)]);
    if (!state || state.closedAt) return { notRun: "not sent off" };
    const close = () => saveSetting(database, stateKey, JSON.stringify({ ...state, closedAt: new Date().toISOString() }));
    if (!loaded.ready || loaded.returnId !== state.returnId) {
      // Paused again, or back once more: ending a pause always makes a new
      // return, with a letter of its own, so this one is over.
      await close();
      return { notRun: "no longer the letter that was sent off" };
    }

    // Every "queued" row is from a run that died: only one can hold the lock.
    const toWrite = async () => {
      const had = await fates(database, series, loaded.returnId, now);
      const list = state.maybe ? [...loaded.people, ...loaded.maybe] : loaded.people;
      return list.filter((p) => !had.has(p.email.toLowerCase()));
    };

    const waiting = await toWrite();
    if (now.getTime() - Date.parse(state.pressedAt) > KEEP_TRYING_MS) {
      await close();
      log.warn("gave up on the rest after a day", { series, left: waiting.length });
      return { sent: 0, left: waiting.length };
    }
    const byEmail = new Map(waiting.map((p) => [p.email, p]));
    const result = await sendPacedEmails({
      recipients: [...byEmail.keys()],
      maxAttempts: 2,
      delayMs: opts.delayMs,
      sendOne: async (email) => {
        if (!(await lock.stillHeld()) || (await paused())) return { id: null, status: "held" };
        const person = byEmail.get(email)!;
        return sendEmail({
          to: email,
          recipientName: person.name ?? undefined,
          subject: loaded.letter.subject,
          html: loaded.letter.html({ name: person.name, footer: await footerFor(person) }),
          template: TEMPLATE,
          inquiryType: series,
          inquiryId: loaded.returnId,
          skipBrandedWrap: true,
        });
      },
    });
    const left = (await toWrite()).length;
    if (!left) await close();
    const sent = result.outcomes.filter((o) => o.status === "sent").length;
    log.info("letter run", { series, sent, left });
    return { sent, left };
  }, { waitSeconds: 10 });
  return run.ran ? run.value : { notRun: run.reason };
}

/** For the five-minute timer: finish any letter an admin has sent off. */
export async function finishReturnLetters(): Promise<void> {
  const settings = await getSiteSettings(RETURN_SERIES.map((s) => SERIES[s].stateKey));
  for (const series of RETURN_SERIES) {
    const state = parseReturnLetterState(settings.get(SERIES[series].stateKey));
    if (state && !state.closedAt) await runReturnLetter(series);
  }
}
