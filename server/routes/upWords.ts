/**
 * An editor's words on United Planet's site (ADR-93).
 *
 * Public: the words that differ from the ones in the code. Editors (admins
 * plus up_word_editors): what can be changed, its versions, and saving. Admins
 * only: who the editors are.
 *
 * Rules this router keeps:
 * - An editor changes words and nothing else. Only a key in
 *   shared/upWordFields.ts, or a live Upgrade's title or story, is accepted.
 * - Every save adds a version, and nothing removes one. An admin can take an
 *   old version's words away, when they name someone who has withdrawn.
 * - A retired Upgrade's words, and its history, are out of an editor's reach.
 *   An admin still reaches the history, to erase someone who has withdrawn.
 * - A save says which words it replaces. If they have moved on, nothing is
 *   saved and the editor is told whose words are there.
 * - Words that read as a promise about money are saved by an admin or not at all.
 * - The words about Stars, money and partnership are an admin's alone (`admin`
 *   in shared/upPageWords.ts), whatever they say, and an editor can't bring
 *   those subjects up in a page's other words.
 */
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { desc, eq, inArray, ne, sql } from "drizzle-orm";
import { protectedProcedure, publicProcedure, rateLimited, router } from "../_core/trpc";
import { isAdminRole } from "@shared/adminRole";
import type { UpUpgradeStatus } from "@shared/upGame";
import { checkUpWords, getUpWordField, readUpgradeWordKey, UP_UPGRADE_FIELDS } from "@shared/upWordFields";
import { upUpgrades, upWordEditors, upWordVersions, users } from "../../drizzle/schema";
import { heldWords } from "../lib/moneyClaims";
import { asStringArray, firstName, requireDb, type UpDb } from "../lib/upAccess";
import {
  assertWordEditor,
  canEditWords,
  eraseVersion,
  newestVersions,
  readUpWords,
  saveSiteWords,
  saveUpgradeWords,
  upWordsForPage,
  wordsOfVersion,
  wordVersionColumns,
  type NextWords,
  type SaveResult,
  type WordVersion,
} from "../lib/upWords";

const keySchema = z.string().min(3).max(120).regex(/^[a-z][A-Za-z0-9.-]*$/);
/** Longer than any limit, so the check answers with a reason; still a bound. */
const wordsSchema = z.string().max(6000);
const saveRate = rateLimited({ windowMs: 60_000, max: 40 });

/** What a key may hold, or null when nobody may change it. */
function fieldFor(key: string) {
  const site = getUpWordField(key);
  if (site) return { site, rules: site };
  const upgrade = readUpgradeWordKey(key);
  return upgrade ? { upgrade, rules: UP_UPGRADE_FIELDS[upgrade.part] } : null;
}

/** An Upgrade an editor may see: retired ones are off the site, and so is what they said. Admins see them, to erase from. */
async function assertWithinReach(db: UpDb, key: string, isAdmin: boolean): Promise<void> {
  const upgrade = readUpgradeWordKey(key);
  if (!upgrade || isAdmin) return;
  const [row] = await db.select({ status: upUpgrades.status }).from(upUpgrades).where(eq(upUpgrades.id, upgrade.id)).limit(1);
  if (!row || row.status === "retired") throw new TRPCError({ code: "NOT_FOUND", message: "That Upgrade isn't on the site." });
}

const isAdminsOwn = (key: string) => Boolean(getUpWordField(key)?.admin);

function requireField(key: string, isAdmin: boolean) {
  const field = fieldFor(key);
  if (!field) throw new TRPCError({ code: "BAD_REQUEST", message: "Those words can't be changed here." });
  if (isAdminsOwn(key) && !isAdmin) throw new TRPCError({ code: "FORBIDDEN", message: "Only an admin can change words about Stars, money or partners." });
  return field;
}

async function namesOf(db: UpDb, ids: (number | null)[]): Promise<Map<number, string>> {
  const wanted = [...new Set(ids.filter((id): id is number => id !== null))];
  if (wanted.length === 0) return new Map();
  const rows = await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, wanted));
  return new Map(rows.map((r) => [r.id, firstName(r.name)]));
}

/**
 * Words that read as a promise about money wait for an admin, who is asked
 * once more and may then save them. The gate in CI can't see the database.
 * An editor's words on a page also wait when they name Stars, money or
 * citizenship.
 */
function hold(key: string, words: string, isAdmin: boolean, sure: boolean) {
  const held = isAdmin && sure ? null : heldWords(key, words, isAdmin);
  return held && { ok: false as const, ...held, canSave: isAdmin };
}

/** A save's answer, with a name for whoever got there first. */
async function answer(db: UpDb, result: SaveResult) {
  if (result.ok) return { ok: true as const, words: result.words };
  const { words, editedBy, at } = result.now;
  const by = editedBy ? (await namesOf(db, [editedBy])).get(editedBy) ?? null : null;
  return { ok: false as const, now: { words, by, at } };
}

type Finder = Extract<NextWords<string | null>, (...args: never[]) => unknown>;

async function save(db: UpDb, user: { id: number; isAdmin: boolean }, key: string, next: string | null | Finder, was: string | null): Promise<SaveResult> {
  const userId = user.id;
  const field = requireField(key, user.isAdmin);
  if (field.site) return saveSiteWords(db, { key, draft: field.site.draft, next, was, by: userId });
  const always = <T extends string | null>(words: T): string => {
    if (words === null) throw new TRPCError({ code: "BAD_REQUEST", message: "An Upgrade always has its words." });
    return words;
  };
  return saveUpgradeWords(db, { ...field.upgrade, next: typeof next === "function" ? async (tx) => always(await next(tx)) : always(next), was: always(was), by: userId });
}

export const upWordsRouter = router({
  /** The edited words a page needs. The app asks only when the page arrived without them. */
  current: publicProcedure.query(async () => ({ words: (await upWordsForPage()) ?? (await readUpWords(await requireDb())) })),

  /**
   * The same words from the table itself, for someone who may change them, or
   * null for anyone else. The page they came in was drawn from one server's
   * copy, and what they just saved may have gone to another.
   */
  newestForEditor: protectedProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    return (await canEditWords(db, ctx.user)) ? { words: await readUpWords(db) } : null;
  }),

  /** Everything an editor can change, as it stands now, and what changed lately. */
  editing: protectedProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    await assertWordEditor(db, ctx.user);
    const isAdmin = isAdminRole(ctx.user.role ?? null);
    const [current, recent, upgrades, editors] = await Promise.all([
      newestVersions(db),
      db.select(wordVersionColumns).from(upWordVersions).orderBy(desc(upWordVersions.id)).limit(60),
      db
        .select({ id: upUpgrades.id, slug: upUpgrades.slug, title: upUpgrades.title, story: upUpgrades.story, questSlugs: upUpgrades.questSlugs, status: upUpgrades.status })
        .from(upUpgrades)
        .where(isAdmin ? undefined : ne(upUpgrades.status, "retired"))
        .orderBy(upUpgrades.title),
      isAdmin
        ? db
            .select({ userId: upWordEditors.userId, name: users.name, email: users.email })
            .from(upWordEditors)
            .leftJoin(users, eq(users.id, upWordEditors.userId))
            .orderBy(upWordEditors.createdAt)
        : Promise.resolve([]),
    ]);
    const live = new Set(upgrades.map((u) => u.id));
    const seen = (v: WordVersion) => {
      const upgrade = readUpgradeWordKey(v.key);
      return upgrade ? live.has(upgrade.id) : Boolean(fieldFor(v.key)) && (isAdmin || !isAdminsOwn(v.key));
    };
    const names = await namesOf(db, [...current, ...recent].map((v) => v.editedBy));
    const shown = (v: WordVersion) => ({ id: v.id, key: v.key, version: v.version, words: v.words, by: v.editedBy ? names.get(v.editedBy) ?? null : null, at: v.at });
    return {
      isAdmin,
      current: current.filter(seen).map(shown),
      // The words an Upgrade had before its first edit are history, and nobody's change.
      recent: recent.filter((v) => v.editedBy !== null && seen(v)).slice(0, 30).map(shown),
      upgrades: upgrades.map((u) => ({ ...u, questSlugs: asStringArray(u.questSlugs), status: u.status as UpUpgradeStatus })),
      editors: editors.map((e) => ({ userId: e.userId, name: e.name ?? "", email: e.email ?? "" })),
    };
  }),

  /** Every version of one piece, newest first. */
  versions: protectedProcedure.input(z.object({ key: keySchema })).query(async ({ ctx, input }) => {
    const db = await requireDb();
    await assertWordEditor(db, ctx.user);
    const isAdmin = isAdminRole(ctx.user.role ?? null);
    requireField(input.key, isAdmin);
    await assertWithinReach(db, input.key, isAdmin);
    const rows = await db
      .select({ version: upWordVersions.version, words: upWordVersions.words, editedBy: upWordVersions.editedBy, at: upWordVersions.createdAt })
      .from(upWordVersions)
      .where(eq(upWordVersions.wordKey, input.key))
      .orderBy(desc(upWordVersions.version))
      .limit(1000);
    const names = await namesOf(db, rows.map((r) => r.editedBy));
    return rows.map((r) => ({ version: r.version, words: r.words, by: r.editedBy ? names.get(r.editedBy) ?? null : null, at: r.at }));
  }),

  save: protectedProcedure
    .use(saveRate)
    .input(z.object({ key: keySchema, words: wordsSchema, was: wordsSchema.nullable(), sure: z.boolean().default(false) }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertWordEditor(db, ctx.user);
      const isAdmin = isAdminRole(ctx.user.role ?? null);
      const checked = checkUpWords(requireField(input.key, isAdmin).rules, input.words);
      if (checked.problem !== undefined) throw new TRPCError({ code: "BAD_REQUEST", message: checked.problem });
      const held = hold(input.key, checked.words, isAdmin, input.sure);
      if (held) return held;
      return answer(db, await save(db, { id: ctx.user.id, isAdmin }, input.key, checked.words, input.was));
    }),

  /** Puts an earlier version back, as a new version. Version 0 is the words in the code. */
  putBack: protectedProcedure
    .use(saveRate)
    .input(z.object({ key: keySchema, version: z.number().int().min(0), was: wordsSchema.nullable() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertWordEditor(db, ctx.user);
      const isAdmin = isAdminRole(ctx.user.role ?? null);
      const field = requireField(input.key, isAdmin);
      const gone = () => new TRPCError({ code: "NOT_FOUND", message: "That version isn't there." });
      if (input.version === 0) {
        if (!field.site) throw gone();
        return answer(db, await save(db, { id: ctx.user.id, isAdmin }, input.key, null, input.was));
      }
      // Read inside the save, where the piece is locked, so words an admin is erasing can't slip back.
      const find: Finder = async (tx) => {
        const words = await wordsOfVersion(tx, input.key, input.version);
        if (words === undefined) throw gone();
        const held = words === null || isAdmin ? null : heldWords(input.key, words, isAdmin);
        if (held) {
          const why = held.subject ? "Those words name Stars, money or citizenship" : "Those words read as a promise about money. Rye checks sentences like this first";
          throw new TRPCError({ code: "FORBIDDEN", message: `${why}, so an admin has to put them back.` });
        }
        return words;
      };
      return answer(db, await save(db, { id: ctx.user.id, isAdmin }, input.key, find, input.was));
    }),

  /** An admin takes an old version's words away for good. */
  erase: protectedProcedure
    .use(saveRate)
    .input(z.object({ key: keySchema, version: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      if (!isAdminRole(ctx.user.role ?? null)) throw new TRPCError({ code: "FORBIDDEN", message: "Only admins can erase a version." });
      requireField(input.key, true);
      const done = await eraseVersion(await requireDb(), input.key, input.version);
      if (done === "showing") throw new TRPCError({ code: "BAD_REQUEST", message: "Those words are on the site now. Change them first, then erase this version." });
      if (done === "missing") throw new TRPCError({ code: "NOT_FOUND", message: "That version isn't there." });
      return { ok: true };
    }),

  /** Admins name the editors, by the email they sign in with. */
  addEditor: protectedProcedure
    .use(saveRate)
    .input(z.object({ email: z.string().trim().email().max(320) }))
    .mutation(async ({ ctx, input }) => {
      if (!isAdminRole(ctx.user.role ?? null)) throw new TRPCError({ code: "FORBIDDEN", message: "Only admins can name editors." });
      const db = await requireDb();
      const found = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.email}) = ${input.email.toLowerCase()}`)
        .limit(1);
      if (!found[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Nobody has signed in with that email yet. Ask them to sign in once, then add them." });
      await db.insert(upWordEditors).values({ userId: found[0].id, addedBy: ctx.user.id }).onDuplicateKeyUpdate({ set: { userId: sql`userId` } });
      return { ok: true };
    }),

  removeEditor: protectedProcedure.input(z.object({ userId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    if (!isAdminRole(ctx.user.role ?? null)) throw new TRPCError({ code: "FORBIDDEN", message: "Only admins can name editors." });
    const db = await requireDb();
    await db.delete(upWordEditors).where(eq(upWordEditors.userId, input.userId));
    return { ok: true };
  }),
});
