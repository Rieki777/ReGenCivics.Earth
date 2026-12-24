/**
 * Send the letter people were promised while the live sessions were on pause:
 * "We will email you when the next dates are set." The words are
 * shared/returnLetter.ts. This is who gets it, when, and how often.
 *
 * It goes when an admin presses Send on Admin > Events, and at no other time.
 * The press is saved, and the site sends from then on by itself: the hourly
 * limit, a deploy or a mail service that is down can stop a run half way, and
 * the five-minute timer picks up whoever is left, for a day at most.
 *
 * Once to each person:
 *   - One server at a time (jobLock.ts), asked again before every letter.
 *   - Who has had it is read from email_logs inside the lock (returnLetterLog.ts),
 *     by the return's own id. The next return has a letter of its own, and tells
 *     those who had an earlier one that its dates replace theirs.
 *   - A letter that may have gone out, because its answer never came or its
 *     server stopped, is sent again under the same key (letterKey). The provider
 *     sends one letter for each key a day, which is as long as this keeps trying.
 *
 * The Stop button, or pausing the sessions again, ends it before the next
 * letter. After a stop the return is the same one, so another press reaches
 * only the people who have not had it.
 *
 * Everyone reads what the admin read: the press carries the dates they were
 * looking at and is refused if those have changed. They are kept with it, and
 * every letter is made from them. No vote moves a session until the last one
 * is out (letterGoingOut), and one moved by hand meanwhile ends the letter
 * before the next person.
 */
import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { eventAutoReminders, eventSignups } from "../../drizzle/schema";
import { getDb } from "../db";
import { datesSignupAudience, emailsBlockingTopic } from "../db/newsletter";
import { APP_BASE_URL, sendEmail } from "../_core/email";
import { logger } from "../_core/logger";
import { alwaysIncludedRecipients, season2Projects } from "../jobs/eventReminders";
import { ALWAYS_INCLUDED_STOP_PATH, parseOffsetMinutes } from "@shared/eventAutoReminders";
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
import { LETTER_TRIES_MS, letterGoingOut, parseLetterFacts, parseReturnLetterState, parseSeasonReturn, type LetterFacts, type ReturnLetterState } from "@shared/seasonReturn";
import { ACTIVE_SEASON, SEASON_SCHEDULES, seasonSettingKey } from "@shared/seasonSchedule";
import { managePreferencesUrl } from "./emailPrefs";
import { circleMembers, isCirclePaused, resolveCircleState, syncInteropCircle, unsubscribeLink, upcomingCircleRows } from "./interopCircle";
import { withJobLock } from "./jobLock";
import { isSeriesPaused } from "./livePause";
import { sendPacedEmails } from "./pacedEmail";
import { RETURN_LETTER_TEMPLATE, anyoneReminded, letterHistory, type LetterFate } from "./returnLetterLog";
import { resolveSeasonState, seasonEpisodeRows, syncSeasonNow } from "./seasonSchedule";
import { getSiteSettings, lockSetting, saveSetting, type Db } from "./siteSettings";

const log = logger("return-letter");

type Person = { email: string; name: string | null; reason: ReturnReason };

/** Why there is no letter to send yet. */
export type NoLetter = "paused" | "not_back" | "no_dates";

type Loaded =
  | { ready: false; why: NoLetter }
  | {
    ready: true; returnId: number;
    /** What the letter says now. */
    facts: LetterFacts;
    people: Person[];
    /** Written to only if the admin says so. */
    maybe: Person[];
    unconfirmed: number;
    /** When the next session reminder leaves, whether or not the letter has gone, and whether one already has. */
    reminders: { next: Date | null; started: boolean };
  };

const SERIES: Record<ReturnSeries, {
  lock: string;
  stateKey: string;
  paused: () => Promise<boolean>;
  /** The sessions as they stand. */
  rows: (database: Db, now: Date) => Promise<{ title: string; startTime: Date; status: string }[]>;
  /** Put the sessions on the time the vote gives now. */
  sync: () => Promise<unknown>;
  letter: (facts: LetterFacts) => ReturnLetter;
  load: (database: Db, now: Date) => Promise<Loaded>;
}> = {
  season2: { lock: "season-schedules", stateKey: seasonSettingKey(ACTIVE_SEASON, "return_letter"), paused: () => isSeriesPaused("season2"), rows: (database) => seasonEpisodeRows(database, SEASON_SCHEDULES[ACTIVE_SEASON].season), sync: () => syncSeasonNow(SEASON_SCHEDULES[ACTIVE_SEASON]), letter: (facts) => seasonReturnLetter(SEASON_SCHEDULES[ACTIVE_SEASON].name, facts), load: loadSeason },
  interop_circle: { lock: "interop-circle", stateKey: INTEROP_RETURN_LETTER_SETTING, paused: isCirclePaused, rows: upcomingCircleRows, sync: () => syncInteropCircle({ force: true }), letter: circleReturnLetter, load: loadCircle },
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
  const ids = ahead.map((r) => r.id);
  const [projects, signups, always, asked, blocked, reminders] = await Promise.all([
    season2Projects(database),
    database
      .select({ email: eventSignups.email, name: eventSignups.name })
      .from(eventSignups)
      .where(and(
        inArray(eventSignups.eventId, ids),
        eq(eventSignups.signupType, "reminder"),
        isNull(eventSignups.cancelledAt),
      )),
    alwaysIncludedRecipients("season2"),
    datesSignupAudience(),
    emailsBlockingTopic("season2"),
    nextReminder(database, ahead.map((r) => ({ id: r.id, start: new Date(r.startTime) })), now),
  ]);
  const group = (reason: ReturnReason, found: { email: string | null; name?: string | null }[]): Person[] =>
    found.flatMap((p) => (p.email ? [{ email: p.email, name: p.name ?? null, reason }] : []));
  const people = oncePerPerson([
    ...group("project", projects),
    ...group("reminder", signups),
    ...group("asked", asked.people),
    ...group("always", always),
  ]).filter((p) => !blocked.has(p.email.toLowerCase()));
  const known = new Set(people.map((p) => p.email.toLowerCase()));
  const maybe = oncePerPerson(group("maybe", asked.maybe)).filter((p) => !known.has(p.email.toLowerCase()));

  const facts: LetterFacts = {
    slotLabel: state.scheduled.label,
    voteOpen: !state.setByHand,
    sessions: ahead.map((r) => ({ title: r.title, week: r.week, start: new Date(r.startTime).toISOString() })),
  };
  return { ready: true, returnId: state.back.id, facts, people, maybe, unconfirmed: asked.unconfirmed, reminders };
}

/** Reminders keep their own time. The card says when the next leaves, so the letter can be sent before it. */
async function nextReminder(database: Db, sessions: { id: number; start: Date }[], now: Date): Promise<{ next: Date | null; started: boolean }> {
  const ids = sessions.map((s) => s.id);
  const [configs, started] = await Promise.all([
    database
      .select({ eventId: eventAutoReminders.eventId, offsets: eventAutoReminders.offsetsJson })
      .from(eventAutoReminders)
      .where(and(inArray(eventAutoReminders.eventId, ids), eq(eventAutoReminders.enabled, 1))),
    anyoneReminded(database, ids),
  ]);
  const due = configs.flatMap((c) => {
    const start = sessions.find((s) => s.id === c.eventId)!.start.getTime();
    return parseOffsetMinutes(c.offsets).map((minutes) => start - minutes * 60_000);
  }).filter((at) => at > now.getTime());
  return { next: due.length ? new Date(Math.min(...due)) : null, started };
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
  // Its reminders are event mail, so this holds to the same choices.
  const [members, blocked] = await Promise.all([circleMembers(database, now), emailsBlockingTopic("events")]);
  const facts: LetterFacts = {
    slotLabel: interopSlot(state.slot, parseOfferedSlots(settings.get(INTEROP_SLOTS_SETTING))).label,
    voteOpen: state.pinned == null,
    sessions: ahead.map((r) => ({ title: r.title, week: null, start: new Date(r.startTime).toISOString() })),
  };
  const people = oncePerPerson(members.map((m) => ({ ...m, reason: "circle" as const }))).filter((p) => !blocked.has(p.email.toLowerCase()));
  const reminders = await nextReminder(database, ahead.map((r) => ({ id: r.id, start: new Date(r.startTime) })), now);
  return { ready: true, returnId: back.id, facts, people, maybe: [], unconfirmed: 0, reminders };
}

async function footerFor(person: Person): Promise<ListFooter> {
  const reason = RETURN_REASONS[person.reason].letter;
  if (person.reason === "circle") return { reason, linkLabel: "Leave the Circle", url: await unsubscribeLink(person.email) };
  // Our team added these by hand, so a preferences link would do nothing for them (ADR-55).
  if (person.reason === "always") return { reason, linkLabel: "Tell us to stop them", url: `${APP_BASE_URL}${ALWAYS_INCLUDED_STOP_PATH}` };
  return { reason, linkLabel: "Stop these emails", url: await managePreferencesUrl(person.email, { mute: "season2" }) };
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
  const [state, had] = await Promise.all([readState(series), letterHistory(database, series, loaded.returnId)]);
  const withFate = (p: Person) => {
    const email = p.email.toLowerCase();
    return { ...p, fate: had.fates.get(email) ?? null, earlier: had.earlier.get(email) ?? null };
  };
  const people = loaded.people.map(withFate);
  const maybe = loaded.maybe.map(withFate);
  const thisReturn = state?.returnId === loaded.returnId ? state : null;
  const by = (fate: LetterFate) => [...people, ...maybe].filter((p) => p.fate === fate);
  const letter = SERIES[series].letter(loaded.facts);
  // As a project reads it. The links in its last line lead to the page they
  // open, with nobody's name on it.
  const asRead = (replaces: Date | null) => ({
    subject: letter.subject(replaces),
    html: letter.html({
      name: "(their name)",
      replaces,
      footer: {
        reason: RETURN_REASONS[series === "season2" ? "project" : "circle"].letter,
        linkLabel: series === "season2" ? "Stop these emails" : "Leave the Circle",
        url: `${APP_BASE_URL}${series === "season2" ? "/email-preferences" : "/interop-sessions"}`,
      },
    }),
  });
  const lastLetter = [...people, ...maybe].reduce<Date | null>((last, p) => (p.earlier && (!last || p.earlier > last) ? p.earlier : last), null);
  return {
    ready: true as const,
    returnId: loaded.returnId,
    /** The dates in the letters below. The press sends them back, and goes through only while they are still true. */
    facts: loaded.facts,
    /** For someone who has had no letter yet. */
    letter: asRead(null),
    /** For someone who had one about earlier dates, or null when nobody has. */
    replacing: lastLetter && { ...asRead(lastLetter), letterOf: lastLetter },
    reminders: loaded.reminders,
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
    failed: by("failed").map((p) => p.email),
    pressedAt: thisReturn?.pressedAt ?? null,
    /** Pressed, and the site is still working through the list. */
    sending: thisReturn != null && thisReturn.closedAt == null,
  };
}

/** Both read back the same way first, so the order things were written in never counts as a change. */
const sameFacts = (a: LetterFacts, b: LetterFacts) => JSON.stringify(parseLetterFacts(a)) === JSON.stringify(parseLetterFacts(b));

/**
 * An admin pressed Send. `returnId` and `facts` are the letter they were
 * looking at: if anything in it has changed since, nothing goes out.
 * `maybe` is the tick beside the people who may have asked.
 */
export async function pressSend(
  series: ReturnSeries,
  { returnId, facts, maybe, adminId }: { returnId: number; facts: LetterFacts; maybe: boolean; adminId: number | null },
  now: Date = new Date(),
): Promise<void> {
  const database = await getDb();
  if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The database did not answer. Nothing was sent." });
  // A vote that has just settled on a new time moves the dates first. Without
  // this the subject named one day and the list another.
  if (!letterGoingOut(await readState(series), now)) await SERIES[series].sync();
  const loaded = await SERIES[series].load(database, now);
  if (!loaded.ready || loaded.returnId !== returnId || !sameFacts(loaded.facts, facts)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "The dates have changed since this letter was drawn up. Look at it again, then send." });
  }
  const state: ReturnLetterState = { returnId, pressedAt: now.toISOString(), by: adminId, closedAt: null, maybe, facts: loaded.facts };
  await saveSetting(database, SERIES[series].stateKey, JSON.stringify(state));
  log.info("letter sent off by an admin", { series, returnId, adminId, maybe });
}

/** End a press, unless another has taken its place. Without `pressedAt`, whichever is going. */
async function endPress(database: Db, series: ReturnSeries, pressedAt?: string): Promise<void> {
  const { stateKey } = SERIES[series];
  await database.transaction(async (tx) => {
    const state = parseReturnLetterState(await lockSetting(tx, stateKey));
    if (!state || state.closedAt || (pressedAt != null && state.pressedAt !== pressedAt)) return;
    await saveSetting(tx, stateKey, JSON.stringify({ ...state, closedAt: new Date().toISOString() }));
  });
}

/** An admin pressed Stop. The letter being written at that moment still goes. */
export async function stopLetter(series: ReturnSeries, adminId: number | null): Promise<void> {
  const database = await getDb();
  if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The database did not answer. The letter is still going out." });
  await endPress(database, series);
  log.info("letter stopped by an admin", { series, adminId });
}

// ─── The sending ─────────────────────────────────────────────────────────────

/** One for each person and return. The address is hashed: a key travels as a header and has a length limit. */
const letterKey = (series: ReturnSeries, returnId: number, email: string) =>
  `${RETURN_LETTER_TEMPLATE}/${series}/${returnId}/${createHash("sha256").update(email.trim().toLowerCase()).digest("hex")}`;

const NOT_NOW = { id: null, status: "held" };

export type LetterRun = { sent: number; left: number } | { notRun: string };

/** Write to everyone who has not had the letter, if an admin has sent it off and it is not finished. */
export async function runReturnLetter(series: ReturnSeries, opts: { delayMs?: number } = {}): Promise<LetterRun> {
  const { lock: name, paused, load } = SERIES[series];
  // The sync that shares this lock is done in seconds, unless it is writing to everyone itself.
  const run = await withJobLock(name, async (lock): Promise<LetterRun> => {
    const database = await getDb();
    if (!database) return { notRun: "unavailable" };
    const now = new Date();
    const [state, loaded] = await Promise.all([readState(series), load(database, now)]);
    if (!state || state.closedAt) return { notRun: "not sent off" };
    const close = () => endPress(database, series, state.pressedAt);
    // Stopped, or sent off again, on another phone say, with a different list.
    const stillThisPress = async () => {
      const current = await readState(series);
      return current?.pressedAt === state.pressedAt && current.closedAt == null;
    };
    // A session moved by hand ends it: the card offers the rest the letter as it now reads.
    const stillTrue = async () => {
      const upcoming = (await SERIES[series].rows(database, now)).filter((r) => r.status === "upcoming");
      return state.facts.sessions.every((s) => {
        const start = Date.parse(s.start);
        return start <= Date.now() || upcoming.some((r) => r.title === s.title && new Date(r.startTime).getTime() === start);
      });
    };
    // Paused again, or back once more: ending a pause always makes a new
    // return, with a letter of its own, so this one is over.
    if (!loaded.ready || loaded.returnId !== state.returnId || !(await stillTrue())) {
      await close();
      return { notRun: "no longer the letter that was sent off" };
    }
    const letter = SERIES[series].letter(state.facts);

    const toWrite = async () => {
      const { fates, earlier } = await letterHistory(database, series, loaded.returnId);
      const list = state.maybe ? [...loaded.people, ...loaded.maybe] : loaded.people;
      return list.flatMap((p) => {
        const email = p.email.toLowerCase();
        return fates.has(email) ? [] : [{ ...p, replaces: earlier.get(email) ?? null }];
      });
    };

    const waiting = await toWrite();
    if (now.getTime() - Date.parse(state.pressedAt) > LETTER_TRIES_MS) {
      await close();
      log.warn("gave up on the rest after a day", { series, left: waiting.length });
      return { sent: 0, left: waiting.length };
    }
    const byEmail = new Map(waiting.map((p) => [p.email, p]));
    let unanswered = 0;
    const result = await sendPacedEmails({
      recipients: [...byEmail.keys()],
      maxAttempts: 2,
      delayMs: opts.delayMs,
      sendOne: async (email) => {
        const [held, off, pressed, dated] = await Promise.all([lock.stillHeld(), paused(), stillThisPress(), stillTrue()]);
        if (!held || off || !pressed || !dated) return NOT_NOW;
        const person = byEmail.get(email)!;
        const result = await sendEmail({
          to: email,
          recipientName: person.name ?? undefined,
          subject: letter.subject(person.replaces),
          html: letter.html({ name: person.name, footer: await footerFor(person), replaces: person.replaces }),
          template: RETURN_LETTER_TEMPLATE,
          inquiryType: series,
          inquiryId: loaded.returnId,
          skipBrandedWrap: true,
          budget: "series",
          idempotencyKey: letterKey(series, loaded.returnId, email),
        });
        // The mail service is down, or did not answer. That says nothing about
        // this person, and twice in a row the rest wait for the timer. Each such
        // try used to count against the person, so an outage of ten minutes
        // meant that nobody got the letter.
        const noAnswer = result.status === "provider_error" && !result.addressRefused;
        unanswered = noAnswer ? unanswered + 1 : 0;
        return unanswered >= 2 ? NOT_NOW : result;
      },
    });
    const left = (await toWrite()).length;
    if (!left || !(await stillTrue())) await close();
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
