/**
 * An editor's words on United Planet's site (ADR-93): who may change them, the
 * copy every page reads, and the one way they are written.
 *
 * Pages never wait for the database. The server holds one copy of the edited
 * words in memory and draws from that, and a save puts its words in the copy
 * as soon as they are stored. The live site is more than one server, and a
 * save reaches only the one that took it, so each reads the table again in the
 * background: on a timer, and behind a page that finds its copy older than
 * FRESH_MS. A failed refresh leaves the last good copy. An editor's own app
 * asks the table itself (`newestForEditor` in routes/upWords.ts), so what they
 * just saved is there whichever server answers.
 */
import { and, desc, eq, max, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { isAdminRole } from "@shared/adminRole";
import { getUpWordField, hasPageMarks, upgradeWordKey, type UpUpgradePart } from "@shared/upWordFields";
import type { UpWords } from "@shared/upWords";
import { upUpgrades, upWordEditors, upWordVersions } from "../../drizzle/schema";
import { getDb } from "../db";
import { withDeadlockRetry } from "./deadlock-retry";
import { moneyClaimIn } from "./moneyClaims";
import type { UpDb, UpSessionUser } from "./upAccess";

type Tx = Parameters<Parameters<UpDb["transaction"]>[0]>[0];

export async function canEditWords(db: UpDb, user: UpSessionUser): Promise<boolean> {
  if (isAdminRole(user.role ?? null)) return true;
  const rows = await db.select({ userId: upWordEditors.userId }).from(upWordEditors).where(eq(upWordEditors.userId, user.id)).limit(1);
  return rows.length > 0;
}

export async function assertWordEditor(db: UpDb, user: UpSessionUser): Promise<void> {
  if (!(await canEditWords(db, user))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Only United Planet's editors can change its words." });
  }
}

/**
 * Curators' own forms ask this of everything they publish: words that promise
 * a return are saved by an admin or not at all, and nobody's may hold one of
 * the page's own marks.
 */
export function refuseUnfit(user: UpSessionUser, words: string): void {
  if (hasPageMarks(words)) throw new TRPCError({ code: "BAD_REQUEST", message: "Take out the double curly brackets: the page uses them itself." });
  if (isAdminRole(user.role ?? null)) return;
  const claim = moneyClaimIn(words);
  if (claim) {
    throw new TRPCError({ code: "FORBIDDEN", message: `This reads as a promise about money: "${claim}". Rye checks sentences like this first, so an admin has to save it.` });
  }
}

// ── The copy pages read ─────────────────────────────────────────────────────

const FRESH_MS = 10_000;
/** How often each server reads the table with nobody asking, so the first visitor after a quiet hour isn't shown old words. */
const REREAD_MS = 30_000;
/** After a start, how long a page may wait for the first copy before it goes out with the words in the code. */
const FIRST_WAIT_MS = 300;

/** The newest version of each piece this server has seen, from its own saves and from the database. */
const newestSeen = new Map<string, { version: number; words: string | null }>();
/** What pages read, made from newestSeen whenever that changes. */
let showing: UpWords = {};
/** When the database was last read. 0 until the first time. */
let readAt = 0;
let loading: Promise<void> | null = null;
let loadingSince = 0;
/** Counts reads, so one given up on can't clear the one that followed it. */
let reads = 0;
/** A read that hasn't answered by now never will, so the next page may start another. */
const GIVE_UP_MS = 30_000;
/** When a first load failed: pages don't wait again, and the database isn't asked by every one of them. */
let failedAt = 0;

/**
 * Puts versions in the copy. An older one never replaces a newer, whichever
 * arrives first: a refresh that began before a save ends after it, and two
 * saves can finish out of order.
 */
export function holdVersions(rows: readonly { key: string; version: number; words: string | null }[]): void {
  let changed = false;
  for (const { key, version, words } of rows) {
    // An Upgrade's words are in its own row, and a key the code no longer has shows nowhere.
    if (!getUpWordField(key) || (newestSeen.get(key)?.version ?? 0) >= version) continue;
    newestSeen.set(key, { version, words });
    changed = true;
  }
  if (changed) showing = Object.fromEntries([...newestSeen].flatMap(([key, v]) => (v.words === null ? [] : [[key, v.words]])));
}

export type WordVersion = { id: number; key: string; version: number; words: string | null; editedBy: number | null; at: Date };
export const wordVersionColumns = {
  id: upWordVersions.id,
  key: upWordVersions.wordKey,
  version: upWordVersions.version,
  words: upWordVersions.words,
  editedBy: upWordVersions.editedBy,
  at: upWordVersions.createdAt,
};

/** The newest version of every piece anyone has changed. */
export async function newestVersions(db: UpDb): Promise<WordVersion[]> {
  // Named apart from the table's own columns, which the join would confuse them with.
  const newest = db
    .select({ newestKey: sql<string>`${upWordVersions.wordKey}`.as("newestKey"), newestVersion: max(upWordVersions.version).as("newestVersion") })
    .from(upWordVersions)
    .groupBy(upWordVersions.wordKey)
    .as("newest");
  return db
    .select(wordVersionColumns)
    .from(upWordVersions)
    .innerJoin(newest, and(eq(newest.newestKey, upWordVersions.wordKey), eq(newest.newestVersion, upWordVersions.version)));
}

/** The words showing now, straight from the database, for the rare page that arrived without them. */
export async function readUpWords(db: UpDb): Promise<UpWords> {
  holdVersions(await newestVersions(db));
  readAt = Date.now();
  return showing;
}

function refresh(): Promise<void> {
  if (loading && Date.now() - loadingSince < GIVE_UP_MS) return loading;
  loadingSince = Date.now();
  const read = ++reads;
  loading = (async () => {
    try {
      const db = await getDb();
      if (!db) return;
      await readUpWords(db);
      failedAt = 0;
    } catch (err) {
      failedAt = Date.now();
      console.error("[up] the edited words didn't load", err);
    } finally {
      if (read === reads) loading = null;
    }
  })();
  return loading;
}

/**
 * Reads the words as the server starts, so no page waits for them, and keeps
 * reading, for the saves other servers take. Only reads, so every server may
 * run it (ADR-91 is for timers that send, post or credit).
 */
export function startUpWords(): NodeJS.Timeout {
  void refresh();
  return setInterval(() => void refresh(), REREAD_MS).unref();
}

/**
 * The words for a page being served now. Null only when the first copy hasn't
 * arrived since the server started: the page then shows the words in the code
 * and the app asks for the edited ones itself.
 */
export async function upWordsForPage(): Promise<UpWords | null> {
  const rested = Date.now() - failedAt > FRESH_MS;
  if (!readAt && rested) {
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([refresh(), new Promise<void>((done) => (timer = setTimeout(done, FIRST_WAIT_MS)))]);
    clearTimeout(timer);
  } else if (readAt && rested && Date.now() - readAt > FRESH_MS) {
    void refresh();
  }
  return readAt ? showing : null;
}

/** For tests: forget the copy, as a server that has just started. */
export function forgetUpWords(): void {
  newestSeen.clear();
  showing = {};
  readAt = 0;
  loading = null;
  failedAt = 0;
}

// ── The one way words are written ───────────────────────────────────────────

export type LatestWords = { version: number; words: string | null; editedBy: number | null; createdAt: Date };

async function latestVersion(tx: Tx, key: string): Promise<LatestWords | null> {
  const [row] = await tx
    .select({ version: upWordVersions.version, words: upWordVersions.words, editedBy: upWordVersions.editedBy, createdAt: upWordVersions.createdAt })
    .from(upWordVersions)
    .where(eq(upWordVersions.wordKey, key))
    .orderBy(desc(upWordVersions.version))
    .limit(1)
    .for("update");
  return row ?? null;
}

export type SaveResult =
  | { ok: true; words: string | null }
  /** Someone else changed them first. Nothing was saved. */
  | { ok: false; now: { words: string | null; editedBy: number | null; at: Date | null } };

/** New words, or how to find them once this piece is locked: an earlier version may be erased up to that moment. */
export type NextWords<T extends string | null> = T | ((tx: Tx) => Promise<T>);

/** An earlier version's words, or undefined when it isn't there or has been erased. Call it with the piece locked. */
export async function wordsOfVersion(tx: Tx, key: string, version: number): Promise<string | null | undefined> {
  const [row] = await tx.select({ words: upWordVersions.words }).from(upWordVersions).where(and(eq(upWordVersions.wordKey, key), eq(upWordVersions.version, version))).limit(1).for("update");
  return row && row.words !== "" ? row.words : undefined;
}

/**
 * Saves one piece of the site as a new version. `was` is what the editor had
 * in front of them, and if that isn't what is showing now, nothing is saved.
 * Null `next` puts the words in the code back.
 */
export async function saveSiteWords(db: UpDb, args: { key: string; draft: string | null; next: NextWords<string | null>; was: string | null; by: number }): Promise<SaveResult> {
  const { key, draft, was, by } = args;
  let version = 0;
  const result = await withDeadlockRetry(`up words ${key}`, () =>
    db.transaction(async (tx): Promise<SaveResult> => {
      const latest = await latestVersion(tx, key);
      const onSite = latest?.words ?? draft;
      if (onSite !== was) return { ok: false, now: { words: onSite, editedBy: latest?.editedBy ?? null, at: latest?.createdAt ?? null } };
      const next = typeof args.next === "function" ? await args.next(tx) : args.next;
      // Saving our own draft unchanged is a choice (it makes the words United
      // Planet's), so only a save that repeats the last one is nothing new.
      version = latest?.version ?? 0;
      if ((latest?.words ?? null) !== next) await tx.insert(upWordVersions).values({ wordKey: key, version: ++version, words: next, editedBy: by });
      return { ok: true, words: next };
    }),
  );
  if (result.ok) holdVersions([{ key, version, words: result.words }]);
  return result;
}

/**
 * Writes an Upgrade's new words into its history. The words it had before
 * anyone edited it are kept as version 1. Called inside the transaction that
 * changes the Upgrade's row, which must already be locked.
 */
export async function recordUpgradeWords(tx: Tx, args: { id: number; part: UpUpgradePart; before: string; after: string; by: number }): Promise<void> {
  const { id, part, before, after, by } = args;
  if (before === after) return;
  const key = upgradeWordKey(id, part);
  const latest = await latestVersion(tx, key);
  let version = latest?.version ?? 0;
  if (latest?.words !== before) await tx.insert(upWordVersions).values({ wordKey: key, version: ++version, words: before, editedBy: null });
  await tx.insert(upWordVersions).values({ wordKey: key, version: ++version, words: after, editedBy: by });
}

/**
 * Takes an old version's words away for good, for example when someone named
 * in a story withdraws their yes. The row stays, saying who and when, with
 * empty words: no save can store those, so nothing can put them back. The
 * version on the site is never touched, so it has to be changed first.
 */
export async function eraseVersion(db: UpDb, key: string, version: number): Promise<"erased" | "showing" | "missing"> {
  return db.transaction(async (tx) => {
    const latest = await latestVersion(tx, key);
    if (!latest || version > latest.version) return "missing";
    if (version === latest.version) return "showing";
    const [done] = await tx.update(upWordVersions).set({ words: "" }).where(and(eq(upWordVersions.wordKey, key), eq(upWordVersions.version, version)));
    return done.affectedRows > 0 ? "erased" : "missing";
  });
}

/** Saves an Upgrade's title or story: its own row, and a version, together or not at all. */
export async function saveUpgradeWords(db: UpDb, args: { id: number; part: UpUpgradePart; next: NextWords<string>; was: string; by: number }): Promise<SaveResult> {
  const { id, part, was, by } = args;
  return withDeadlockRetry(`up words upgrade ${id}`, () =>
    db.transaction(async (tx): Promise<SaveResult> => {
      const [row] = await tx
        .select({ title: upUpgrades.title, story: upUpgrades.story, status: upUpgrades.status })
        .from(upUpgrades)
        .where(eq(upUpgrades.id, id))
        .limit(1)
        .for("update");
      if (!row || row.status === "retired") throw new TRPCError({ code: "NOT_FOUND", message: "That Upgrade isn't on the site." });
      const latest = await latestVersion(tx, upgradeWordKey(id, part));
      if (row[part] !== was) {
        const known = latest?.words === row[part];
        return { ok: false, now: { words: row[part], editedBy: known ? latest!.editedBy : null, at: known ? latest!.createdAt : null } };
      }
      const next = typeof args.next === "function" ? await args.next(tx) : args.next;
      await recordUpgradeWords(tx, { id, part, before: row[part], after: next, by });
      if (row[part] !== next) await tx.update(upUpgrades).set(part === "title" ? { title: next, updatedBy: by } : { story: next, updatedBy: by }).where(eq(upUpgrades.id, id));
      return { ok: true, words: next };
    }),
  );
}
