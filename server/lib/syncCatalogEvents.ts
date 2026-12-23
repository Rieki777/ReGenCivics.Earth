/**
 * Keep the events table aligned with the shared catalog.
 *
 * Two jobs:
 *   1. The recurring skeleton. Open Access sessions land on new moons at 11:00
 *      Pacific, Season 2 runs thirteen Saturdays. Seed used to run only on an
 *      empty table and never wrote the monthly series, so a leftover 1:00 PM
 *      Eastern stamp could sit forever.
 *   2. The Season 2 titles and descriptions, from shared/season2Curriculum.ts.
 *      Until 2026-09-07 the curriculum lived in four places that had drifted:
 *      /seasons, /season2 + the ICS feed, the seed list, and these rows. Weeks
 *      3 through 13 said three different things at once. Now the curriculum is
 *      defined once and this is what carries it into the database, which is
 *      what /schedule, /events/:id and the calendar feeds all read.
 *
 *      Season 2 *times* are not this file's job any more. They follow the
 *      Season Schedule vote (server/lib/seasonSchedule.ts, ADR-64), and
 *      resetting them to Saturday here would undo every move it makes.
 *
 * `manualOverride` is the escape hatch. events.update sets it, and a row
 * carrying it is skipped entirely: an admin who moves an episode or rewrites a
 * description is not reverted on the next run. /schedule
 * warns that episode times may shift after week 1, so this matters in practice.
 *
 * Idempotent. Runs beside the event lists (server/lib/eventsUpkeep.ts) and
 * after an admin's change. All the rows are read together and compared here:
 * one question per date made this 25 questions in a row.
 */
import { and, asc, eq, inArray, like, sql } from "drizzle-orm";
import { events } from "../../drizzle/schema";
import { getDb } from "../db";
import {
  catalogOpenAccessRows,
  OPEN_ACCESS_TITLE,
  SEASON2_EPISODE_DATES,
} from "@shared/sessionClock";
import { SEASON2_CURRICULUM, episodeTitle } from "@shared/season2Curriculum";
import { openAccessDescription } from "@shared/openAccess";
import { applyLivePause } from "./livePause";
import { withLimit, type Turn } from "./timeLimit";

function sameInstant(a: Date | string | null | undefined, b: Date): boolean {
  if (!a) return false;
  return new Date(a).getTime() === b.getTime();
}

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/**
 * Every Open Access session, oldest row first, so where two share a date it is
 * always the same one that is kept in line. `day` is "YYYY-MM-DD" the way the
 * database sees it: the catalogue is matched on it, so if it ever came back as
 * anything else, every run would add every date again
 * (server/syncCatalogEvents.db.test.ts).
 */
export async function openAccessSessions(database: Db) {
  return database
    .select({
      id: events.id,
      title: events.title,
      description: events.description,
      startTime: events.startTime,
      timezone: events.timezone,
      manualOverride: events.manualOverride,
      day: sql<string>`DATE(${events.startTime})`,
    })
    .from(events)
    .where(and(eq(events.type, "open"), like(events.title, "%Open Access%")))
    .orderBy(asc(events.id));
}

type Result = { updated: number; inserted: number };

/** A run takes a few seconds even from far away. After this, the next one goes ahead without it. */
const RUN_MS = 30_000;
let last: Promise<unknown> = Promise.resolve();

/**
 * One run at a time on this server: two side by side would both add a missing
 * date. Rejects when a run fails or the database has not answered in time.
 */
export function syncCatalogEvents(): Promise<Result> {
  const run = last.then(() => withLimit(RUN_MS, syncOnce));
  last = run.catch(() => undefined);
  return run;
}

async function syncOnce(turn: Turn): Promise<Result> {
  const database = await getDb();
  if (!database) return { updated: 0, inserted: 0 };

  let updated = 0;
  let inserted = 0;

  const [openAccess, episodes] = await Promise.all([
    openAccessSessions(database),
    database
      .select({
        id: events.id,
        week: events.episodeNumber,
        title: events.title,
        description: events.description,
        manualOverride: events.manualOverride,
      })
      .from(events)
      .where(and(
        eq(events.season, "Season 2"),
        eq(events.type, "episode"),
        inArray(events.episodeNumber, SEASON2_CURRICULUM.map((e) => e.week)),
      ))
      .orderBy(asc(events.id)),
  ]);

  for (const row of catalogOpenAccessRows()) {
    if (turn.over) break; // these rows are old by now, and a later run has them
    // Per-date, so a session with a topic set carries it into the invite. A
    // topic change therefore lands as a row update, which bumps updatedAt,
    // which bumps the ICS SEQUENCE, which is what makes subscribers re-read it.
    const description = openAccessDescription(row.date);
    const current = openAccess.find((r) => r.day === row.date || r.day === row.publishedDate);
    if (!current) {
      await database.insert(events).values({
        title: OPEN_ACCESS_TITLE,
        description,
        type: "open",
        startTime: row.startTime,
        endTime: row.endTime,
        timezone: row.timezone,
        season: "Open",
        status: "upcoming",
      });
      inserted += 1;
      continue;
    }

    if (current.manualOverride) continue;

    const drifted =
      !sameInstant(current.startTime, row.startTime) ||
      current.timezone !== row.timezone ||
      current.title !== OPEN_ACCESS_TITLE ||
      current.description !== description;

    if (drifted) {
      await database
        .update(events)
        .set({
          startTime: row.startTime,
          endTime: row.endTime,
          timezone: row.timezone,
          title: OPEN_ACCESS_TITLE,
          description,
        })
        .where(eq(events.id, current.id));
      updated += 1;
    }
  }

  for (let i = 0; i < SEASON2_EPISODE_DATES.length; i++) {
    if (turn.over) break;
    const episode = SEASON2_CURRICULUM[i];
    if (!episode) continue;
    const title = episodeTitle(episode);

    const current = episodes.find((r) => r.week === episode.week);
    if (!current) continue;
    if (current.manualOverride) continue;

    const drifted = current.title !== title || current.description !== episode.description;

    if (drifted) {
      await database
        .update(events)
        .set({ title, description: episode.description })
        .where(eq(events.id, current.id));
      updated += 1;
    }
  }

  // A paused series (Admin > Events, shared/livePause.ts) cancels whatever the
  // loops above just inserted or left upcoming.
  if (!turn.over) updated += await applyLivePause();

  return { updated, inserted };
}
