/**
 * An editor's words, where they meet the database: who may change what, every
 * version kept, nobody's words written over unseen, and the copy pages read.
 * Runs against the SCRATCH database, never production.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { and, asc, eq, inArray, like, or } from "drizzle-orm";
import { appRouter } from "./routers";
import { createContext } from "./_core/context";
import { getDb } from "./db";
import { upCouncilMembers, upCouncilRecommendations, upCouncils, upCouncilStanding, upCurators, upUpgrades, users, upWordEditors, upWordVersions } from "../drizzle/schema";
import { protectedProcedure } from "./_core/trpc";
import { getUpQuest } from "@shared/upGame";
import { pageWord } from "@shared/upPageWords";
import { UP_WORD_FIELDS } from "@shared/upWordFields";
import { upQuestTelling } from "@shared/upQuestFuture";
import { questLineKey, questOpeningKey, upgradeWordKey } from "@shared/upWords";
import { heldWords, moneyClaimIn } from "./lib/moneyClaims";
import { forgetUpWords, holdVersions, newestVersions, startUpWords, upWordsForPage } from "./lib/upWords";

const skipIfNoDb = !process.env.DATABASE_URL;
const [ADMIN, EDITOR, CURATOR, GAIAN] = [987_655_001, 987_655_002, 987_655_003, 987_655_004];
const PEOPLE = [ADMIN, EDITOR, CURATOR, GAIAN];
const SLUGS = ["test-words-live", "test-words-retired"];
// A Quest whose words nothing else in the tests touches.
const QUEST = "ocean-stewardship";
const LINE = questLineKey(QUEST);
const OPENING = questOpeningKey(QUEST);
const line = getUpQuest(QUEST)!.line;
/** A Council of the test's own, so a real one on the scratch database is never touched. */
const SCOPE = `${QUEST}:987655`;
let live = 0;
let retired = 0;

async function as(id: number | null) {
  const req = { cookies: {}, headers: {}, ip: "127.0.0.1" } as unknown as Request;
  const res = { cookie: vi.fn(), clearCookie: vi.fn() } as unknown as Response;
  const ctx = await createContext({ req, res } as unknown as Parameters<typeof createContext>[0]);
  (ctx as unknown as { user: unknown }).user = id === null ? null : { id, role: id === ADMIN ? "admin" : "user", name: "Test Gaian" };
  return appRouter.createCaller(ctx);
}

async function clearWords() {
  const db = (await getDb())!;
  await db.delete(upWordVersions).where(or(like(upWordVersions.wordKey, `quest.${QUEST}.%`), like(upWordVersions.wordKey, `upgrade.${live}.%`), like(upWordVersions.wordKey, `upgrade.${retired}.%`)));
  forgetUpWords();
}

async function cleanup() {
  const db = (await getDb())!;
  await clearWords();
  await db.delete(upUpgrades).where(inArray(upUpgrades.slug, SLUGS));
  await db.delete(upWordEditors).where(inArray(upWordEditors.userId, PEOPLE));
  await db.delete(upCurators).where(inArray(upCurators.userId, PEOPLE));
  const council = (await db.select({ id: upCouncils.id }).from(upCouncils).where(eq(upCouncils.scopeKey, SCOPE)))[0];
  if (council) await db.delete(upCouncilMembers).where(eq(upCouncilMembers.councilId, council.id));
  await db.delete(upCouncils).where(eq(upCouncils.scopeKey, SCOPE));
  await db.delete(upCouncilStanding).where(inArray(upCouncilStanding.userId, PEOPLE));
  await db.delete(upCouncilRecommendations).where(inArray(upCouncilRecommendations.recommendedBy, PEOPLE));
  await db.delete(users).where(inArray(users.id, PEOPLE));
}

const versions = async (key: string) =>
  (await getDb())!.select({ version: upWordVersions.version, words: upWordVersions.words, by: upWordVersions.editedBy }).from(upWordVersions).where(eq(upWordVersions.wordKey, key)).orderBy(asc(upWordVersions.version));

describe.skipIf(skipIfNoDb)("an editor's words", () => {
  beforeAll(async () => {
    await cleanup();
    const db = (await getDb())!;
    await db.insert(users).values(PEOPLE.map((id) => ({ id, openId: `test-words-${id}`, name: id === EDITOR ? "Nila Verma" : "Test Gaian", email: `words-${id}@example.test` })));
    await db.insert(upCurators).values({ userId: CURATOR, addedBy: ADMIN });
    await db.insert(upUpgrades).values([
      { slug: SLUGS[0], title: "A test future", story: "It came true for everyone.", questSlugs: [QUEST], status: "curated" },
      { slug: SLUGS[1], title: "A withdrawn future", story: "It was taken down.", questSlugs: [QUEST], status: "retired" },
    ]);
    const rows = await db.select({ id: upUpgrades.id, slug: upUpgrades.slug }).from(upUpgrades).where(inArray(upUpgrades.slug, SLUGS));
    live = rows.find((r) => r.slug === SLUGS[0])!.id;
    retired = rows.find((r) => r.slug === SLUGS[1])!.id;
    await (await as(ADMIN)).upWords.addEditor({ email: `WORDS-${EDITOR}@example.test` });
  });
  beforeEach(clearWords);
  afterAll(cleanup);

  it("are only for an editor or an admin to change, and a curator is neither", async () => {
    for (const who of [null, GAIAN, CURATOR]) {
      const up = (await as(who)).upWords;
      const refused = { code: who === null ? "UNAUTHORIZED" : "FORBIDDEN" };
      await expect(up.editing()).rejects.toMatchObject(refused);
      await expect(up.versions({ key: LINE })).rejects.toMatchObject(refused);
      await expect(up.save({ key: LINE, words: "Mine now.", was: line })).rejects.toMatchObject(refused);
      await expect(up.putBack({ key: LINE, version: 0, was: line })).rejects.toMatchObject(refused);
    }
    expect(await versions(LINE)).toEqual([]);
    expect(await (await as(ADMIN)).upWords.save({ key: LINE, words: "Seas full of life.", was: line })).toEqual({ ok: true, words: "Seas full of life." });
  });

  it("give an editor nothing else", async () => {
    const editor = await as(EDITOR);
    await expect(editor.upGame.curate.dashboard()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(editor.upCouncil.manage.summary()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(editor.upWords.addEditor({ email: `words-${GAIAN}@example.test` })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(editor.upWords.removeEditor({ userId: EDITOR })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect((await as(CURATOR)).upWords.addEditor({ email: `words-${CURATOR}@example.test` })).rejects.toMatchObject({ code: "FORBIDDEN" });
    // Nor anyone's address, nor who the other editors are.
    const seen = await editor.upWords.editing();
    expect(seen.editors).toEqual([]);
    expect(JSON.stringify(seen)).not.toContain("@example.test");
  });

  it("open none of the curators' tools to an editor, with real rows behind every one", async () => {
    const db = (await getDb())!;
    await db.insert(upCouncils).values({ scopeKey: SCOPE, questSlug: QUEST, bioregionId: 987_655 });
    const councilId = (await db.select({ id: upCouncils.id }).from(upCouncils).where(eq(upCouncils.scopeKey, SCOPE)))[0]!.id;
    await db.insert(upCouncilMembers).values([
      { councilId, userId: GAIAN, name: "Test Member", status: "accepted", invitedBy: ADMIN },
      { councilId, name: "Test Invited", status: "invited", invitedBy: ADMIN },
    ]);
    await db.insert(upCouncilStanding).values({ questSlug: QUEST, userId: GAIAN, name: "Test Gaian", line: "I look after a reef." });
    await db.insert(upCouncilRecommendations).values({ questSlug: QUEST, name: "Someone Good", why: "They look after a reef.", recommendedBy: GAIAN });
    const members = () => db.select({ id: upCouncilMembers.id, status: upCouncilMembers.status }).from(upCouncilMembers).where(eq(upCouncilMembers.councilId, councilId)).orderBy(asc(upCouncilMembers.id));
    const before = await members();
    const [memberId, invitedId] = [before[0]!.id, before[1]!.id];
    const standing = { id: (await db.select({ id: upCouncilStanding.id }).from(upCouncilStanding).where(eq(upCouncilStanding.userId, GAIAN)))[0]!.id };
    const recommendationId = (await db.select({ id: upCouncilRecommendations.id }).from(upCouncilRecommendations).where(eq(upCouncilRecommendations.recommendedBy, GAIAN)))[0]!.id;
    const story = { title: "An editor's own Upgrade", story: "It came true, and nobody checked it.", questSlugs: [QUEST] };
    const inputs: Record<string, unknown> = {
      "upGame.curate.dashboard": undefined,
      "upGame.curate.saveUpgrade": { id: live, ...story, status: "retired", sourceNote: null },
      "upGame.curate.formTeams": { upgradeId: live },
      "upGame.curate.createInvitation": { name: "A Friend", email: null, league: null, gamesPlayed: null, personalNote: null },
      "upGame.curate.approveInvitation": { id: 1 },
      "upGame.curate.withdrawInvitation": { id: 1 },
      "upGame.curate.addCurator": { email: `words-${EDITOR}@example.test` },
      "upGame.curate.removeCurator": { userId: CURATOR },
      "upCouncil.manage.summary": undefined,
      "upCouncil.manage.overview": { questSlug: QUEST },
      "upCouncil.manage.openBioregional": { questSlug: QUEST, bioregionId: 1 },
      "upCouncil.manage.invite": { questSlug: QUEST, bioregionId: null, name: "A Friend", kind: "member", councilRole: null, line: null, organisation: null, personalNote: null, standingId: null, recommendationId: null },
      "upCouncil.manage.renewInvitation": { memberId: invitedId },
      "upCouncil.manage.withdrawInvitation": { memberId: invitedId },
      "upCouncil.manage.endPlace": { memberId },
      "upCouncil.manage.reviewStanding": { standingId: standing.id, status: "listed", read: { name: "Test Gaian", line: "I look after a reef." } },
      "upCouncil.manage.setRecommendationAside": { recommendationId },
      "upCouncil.partners.list": undefined,
      "upCouncil.partners.save": { id: null, questSlug: QUEST, organisation: "A Company", intro: null, currency: "EUR", lines: [] },
      "upCouncil.partners.open": { id: 1 },
      "upCouncil.partners.close": { id: 1 },
      "upCouncil.games.add": { title: "A game", place: "Somewhere", startsOn: "2025-06-01" },
      "upCouncil.games.remove": { id: 1 },
      "upArchive.transcripts": undefined,
      "upArchive.addTranscript": { title: "A game", pastGameId: null, recordingUrl: null, transcript: "Nila: we remembered how to feed one another. ".repeat(3), leaveOut: "", consentConfirmed: true },
      "upArchive.readNext": { transcriptId: 1 },
      "upArchive.review": { transcriptId: 1 },
      "upArchive.approve": { candidateId: 1, ...story, clipUrl: null, showSpeaker: false, showQuote: false },
      "upArchive.setAside": { candidateId: 1 },
      "upArchive.setSource": { sourceId: 1, showSpeaker: true, showQuote: true, clipUrl: null },
      "upArchive.removeTranscript": { transcriptId: 1, withSources: true },
    };
    // Every tool that exists has a line above, so a new one can't go untested.
    const middlewares = (p: unknown) => (p as { _def: { middlewares: unknown[] } })._def.middlewares;
    const signIn = middlewares(protectedProcedure).at(-1);
    const tools = Object.entries(appRouter._def.procedures as unknown as Record<string, unknown>)
      .filter(([name, p]) => /^(upGame\.curate|upCouncil\.(manage|partners|games)|upArchive)\./.test(name) && middlewares(p).includes(signIn))
      .map(([name]) => name);
    expect(Object.keys(inputs).sort()).toEqual(tools.sort());

    const editor = (await as(EDITOR)) as unknown as Record<string, unknown>;
    for (const name of tools) {
      const call = name.split(".").reduce<unknown>((at, part) => (at as Record<string, unknown>)[part], editor) as (input: unknown) => Promise<unknown>;
      const refused = await call(inputs[name]).then(() => "allowed", (e: { code?: string }) => e.code);
      // An invitation answers a stranger as if it weren't there, so nobody learns who was invited.
      expect([name, refused]).toEqual([name, /\.(renew|withdraw)Invitation$/.test(name) && name.startsWith("upCouncil") ? "NOT_FOUND" : "FORBIDDEN"]);
    }
    // It is there: a curator can renew the same one.
    expect((await (await as(CURATOR)).upCouncil.manage.renewInvitation({ memberId: invitedId })).path).toContain("/council-invitation#");
    expect(await members()).toEqual(before);
    expect((await db.select({ status: upCouncilStanding.status }).from(upCouncilStanding).where(eq(upCouncilStanding.id, standing.id)))[0]!.status).toBe("waiting");
    expect((await db.select({ status: upUpgrades.status }).from(upUpgrades).where(eq(upUpgrades.id, live)))[0]!.status).toBe("curated");
    expect(await db.select({ id: upCurators.userId }).from(upCurators).where(inArray(upCurators.userId, PEOPLE))).toEqual([{ id: CURATOR }]);
  });

  it("can only be words the site has", async () => {
    const up = (await as(EDITOR)).upWords;
    for (const key of ["quest.ocean-stewardship.stage", "quest.nowhere.line", "partner.letter", `upgrade.${live}.status`, "upgrade.0.title"]) {
      await expect(up.save({ key, words: "Something else.", was: null })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    await expect(up.save({ key: LINE, words: "<b>Seas</b>", was: line })).rejects.toThrow(/plain words/);
    await expect(up.save({ key: LINE, words: "See https://example.org", was: line })).rejects.toThrow(/Links/);
    await expect(up.save({ key: LINE, words: "a".repeat(91), was: line })).rejects.toThrow(/too long/);
    expect(await versions(LINE)).toEqual([]);
  });

  it("keep every version, and put any of them back as a new one", async () => {
    const up = (await as(EDITOR)).upWords;
    await up.save({ key: LINE, words: "Seas, full again.", was: line });
    await up.save({ key: LINE, words: "Oceans alive.", was: "Seas, full again." });
    expect(await up.putBack({ key: LINE, version: 1, was: "Oceans alive." })).toEqual({ ok: true, words: "Seas, full again." });
    expect(await up.putBack({ key: LINE, version: 0, was: "Seas, full again." })).toEqual({ ok: true, words: null });
    expect(await versions(LINE)).toEqual([
      { version: 1, words: "Seas, full again.", by: EDITOR },
      { version: 2, words: "Oceans alive.", by: EDITOR },
      { version: 3, words: "Seas, full again.", by: EDITOR },
      { version: 4, words: null, by: EDITOR },
    ]);
    expect((await up.versions({ key: LINE }))[0]).toMatchObject({ version: 4, words: null, by: "Nila" });
    expect((await up.current()).words[LINE]).toBeUndefined();
    await expect(up.putBack({ key: LINE, version: 9, was: line })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("can make our draft United Planet's own, by saving it unchanged", async () => {
    const up = (await as(EDITOR)).upWords;
    const draft = upQuestTelling(QUEST)!;
    await up.save({ key: OPENING, words: draft, was: draft });
    expect((await up.current()).words[OPENING]).toBe(draft);
    // Saving the same words again is nothing new.
    await up.save({ key: OPENING, words: draft, was: draft });
    expect(await versions(OPENING)).toHaveLength(1);
  });

  it("are never written over unseen: the second of two editors is told whose words are there", async () => {
    await (await as(EDITOR)).upWords.save({ key: LINE, words: "Nila's seas.", was: line });
    const late = await (await as(ADMIN)).upWords.save({ key: LINE, words: "My seas.", was: line });
    expect(late).toMatchObject({ ok: false, now: { words: "Nila's seas.", by: "Nila" } });
    expect(await versions(LINE)).toHaveLength(1);
    // Having seen them, the second editor may still choose their own.
    expect(await (await as(ADMIN)).upWords.save({ key: LINE, words: "My seas.", was: "Nila's seas." })).toMatchObject({ ok: true });
  });

  it("let only one of two saves at the same moment through", async () => {
    const [a, b] = [await as(EDITOR), await as(ADMIN)];
    const both = await Promise.all([a.upWords.save({ key: LINE, words: "One sea.", was: line }), b.upWords.save({ key: LINE, words: "Another sea.", was: line })]);
    expect(both.map((r) => r.ok).sort()).toEqual([false, true]);
    expect(await versions(LINE)).toHaveLength(1);
  });

  it("change an Upgrade's row and its history together, and keep what it said first", async () => {
    const db = (await getDb())!;
    const up = (await as(EDITOR)).upWords;
    const key = upgradeWordKey(live, "title");
    expect(await up.save({ key, words: "A truer future", was: "A test future" })).toEqual({ ok: true, words: "A truer future" });
    expect((await db.select({ title: upUpgrades.title }).from(upUpgrades).where(eq(upUpgrades.id, live)))[0]!.title).toBe("A truer future");
    expect(await versions(key)).toEqual([
      { version: 1, words: "A test future", by: null },
      { version: 2, words: "A truer future", by: EDITOR },
    ]);
    expect(await up.save({ key, words: "Too late", was: "A test future" })).toMatchObject({ ok: false, now: { words: "A truer future", by: "Nila" } });
    expect(await up.putBack({ key, version: 1, was: "A truer future" })).toEqual({ ok: true, words: "A test future" });
    await expect(up.putBack({ key, version: 0, was: "A test future" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(up.save({ key: upgradeWordKey(retired, "title"), words: "Back again", was: "A withdrawn future" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("survive a curator who had the Upgrade open: only a clash is refused, and curators' words are kept too", async () => {
    const db = (await getDb())!;
    const now = async () => (await db.select({ title: upUpgrades.title, story: upUpgrades.story, note: upUpgrades.sourceNote }).from(upUpgrades).where(eq(upUpgrades.id, live)))[0]!;
    const before = await now();
    const form = { id: live, title: before.title, story: before.story, questSlugs: [QUEST], status: "curated" as const, sourceNote: "At a test game", was: { title: before.title, story: before.story } };
    await (await as(EDITOR)).upWords.save({ key: upgradeWordKey(live, "story"), words: "An editor told it better.", was: before.story });
    const curate = (await as(CURATOR)).upGame.curate;
    // The curator changed the note and the title only, so the editor's story stays.
    await curate.saveUpgrade({ ...form, title: "A curator's title" });
    expect(await now()).toEqual({ title: "A curator's title", story: "An editor told it better.", note: "At a test game" });
    expect((await versions(upgradeWordKey(live, "title"))).at(-1)).toMatchObject({ words: "A curator's title", by: CURATOR });
    // Changing the story they never saw the new words of is refused, whole.
    await expect(curate.saveUpgrade({ ...form, title: "A curator's title", story: "A curator's own story.", was: { title: "A curator's title", story: before.story } })).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await now()).story).toBe("An editor told it better.");
  });

  it("are an editor's own at once, though another server took the save, and everyone's soon after", async () => {
    const db = (await getDb())!;
    await upWordsForPage();
    // The other server's save: a row in the table that this one's copy hasn't seen.
    await db.insert(upWordVersions).values({ wordKey: LINE, version: 1, words: "Saved in Amsterdam.", editedBy: EDITOR });
    expect((await upWordsForPage())![LINE]).toBeUndefined();
    expect((await (await as(null)).upWords.current()).words[LINE]).toBeUndefined();
    // Nobody else is told anything, and asks the table nothing.
    expect(await (await as(GAIAN)).upWords.newestForEditor()).toBeNull();
    expect(await (await as(CURATOR)).upWords.newestForEditor()).toBeNull();
    await expect((await as(null)).upWords.newestForEditor()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect((await (await as(EDITOR)).upWords.newestForEditor())!.words[LINE]).toBe("Saved in Amsterdam.");
    // Reading it for the editor caught this server up as well.
    expect((await upWordsForPage())![LINE]).toBe("Saved in Amsterdam.");
  });

  it("reach a server nobody visits, on its own timer", async () => {
    const db = (await getDb())!;
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const timer = startUpWords();
    try {
      await vi.waitFor(async () => expect(await upWordsForPage()).not.toBeNull());
      await db.insert(upWordVersions).values({ wordKey: LINE, version: 1, words: "Saved in Amsterdam.", editedBy: EDITOR });
      expect((await upWordsForPage())![LINE]).toBeUndefined();
      await vi.advanceTimersByTimeAsync(30_000);
      await vi.waitFor(async () => expect((await upWordsForPage())![LINE]).toBe("Saved in Amsterdam."));
    } finally {
      clearInterval(timer);
      vi.useRealTimers();
    }
  });

  it("wait for an admin when they promise a return, who is asked once more", async () => {
    const promise = "Partners share its projected returns.";
    const editor = (await as(EDITOR)).upWords;
    const admin = (await as(ADMIN)).upWords;
    // Saying they are sure changes nothing for an editor.
    for (const sure of [false, true]) {
      expect(await editor.save({ key: LINE, words: promise, was: line, sure })).toEqual({ ok: false, claim: "projected returns", canSave: false });
    }
    expect(await admin.save({ key: LINE, words: promise, was: line })).toEqual({ ok: false, claim: "projected returns", canSave: true });
    expect(await versions(LINE)).toEqual([]);
    expect(await admin.save({ key: LINE, words: promise, was: line, sure: true })).toMatchObject({ ok: true });
    // An editor can take such words down, and can't bring them back.
    await editor.save({ key: LINE, words: "Seas we belong to.", was: promise });
    await expect(editor.putBack({ key: LINE, version: 1, was: "Seas we belong to." })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await admin.putBack({ key: LINE, version: 1, was: "Seas we belong to." })).toMatchObject({ ok: true });
  });

  it("about Stars, money and partners are an admin's alone, whatever they say", async () => {
    const KEY = "page.how.starsTitle";
    const db = (await getDb())!;
    await db.delete(upWordVersions).where(eq(upWordVersions.wordKey, KEY));
    const [admin, editor] = [await as(ADMIN), await as(EDITOR)];
    const refused = /Only an admin can change words about Stars/;
    await expect(editor.upWords.save({ key: KEY, words: "Our Stars", was: "Stars" })).rejects.toThrow(refused);
    expect(await admin.upWords.save({ key: KEY, words: "Our Stars", was: "Stars" })).toEqual({ ok: true, words: "Our Stars" });
    await expect(editor.upWords.putBack({ key: KEY, version: 0, was: "Our Stars" })).rejects.toThrow(refused);
    await expect(editor.upWords.versions({ key: KEY })).rejects.toThrow(refused);
    const keys = async (who: typeof admin) => (await who.upWords.editing()).recent.map((v) => v.key);
    expect([(await keys(admin)).includes(KEY), (await keys(editor)).includes(KEY)]).toEqual([true, false]);
    await db.delete(upWordVersions).where(eq(upWordVersions.wordKey, KEY));
    forgetUpWords();
  });

  it("can't bring Stars or money up in a page's other words, by saving or by putting back", async () => {
    const KEY = "page.home.share";
    const db = (await getDb())!;
    await db.delete(upWordVersions).where(eq(upWordVersions.wordKey, KEY));
    const [admin, editor] = [(await as(ADMIN)).upWords, (await as(EDITOR)).upWords];
    const first = pageWord(KEY);
    const said = "A game where Stars can be cashed in.";
    for (const sure of [false, true]) expect(await editor.save({ key: KEY, words: said, was: first, sure })).toEqual({ ok: false, claim: "Stars", subject: true, canSave: false });
    expect(await admin.save({ key: KEY, words: said, was: first })).toEqual({ ok: true, words: said });
    expect(await editor.save({ key: KEY, words: "A game for Earth.", was: said })).toMatchObject({ ok: true });
    await expect(editor.putBack({ key: KEY, version: 1, was: "A game for Earth." })).rejects.toThrow(/name Stars, money or citizenship, so an admin/);
    expect(await admin.putBack({ key: KEY, version: 1, was: "A game for Earth." })).toMatchObject({ ok: true });
    await db.delete(upWordVersions).where(eq(upWordVersions.wordKey, KEY));
    forgetUpWords();
  });

  it("keep a curator from publishing a promise of a return, and leave alone what an admin let through", async () => {
    const db = (await getDb())!;
    const [row] = await db.select({ title: upUpgrades.title, story: upUpgrades.story }).from(upUpgrades).where(eq(upUpgrades.id, live));
    const form = { id: live, title: row!.title, story: row!.story, questSlugs: [QUEST], status: "curated" as const, sourceNote: null };
    const promise = "It came true, and partners earned a 12% return each year.";
    const curate = (await as(CURATOR)).upGame.curate;
    await expect(curate.saveUpgrade({ ...form, story: promise })).rejects.toThrow(/promise about money/);
    await expect(curate.saveUpgrade({ ...form, id: undefined, story: promise })).rejects.toThrow(/promise about money/);
    await (await as(ADMIN)).upGame.curate.saveUpgrade({ ...form, story: promise });
    await curate.saveUpgrade({ ...form, story: promise, sourceNote: "At a test game" });
    expect((await db.select({ story: upUpgrades.story, note: upUpgrades.sourceNote }).from(upUpgrades).where(eq(upUpgrades.id, live)))[0]).toEqual({ story: promise, note: "At a test game" });
    // The note under a story is public too, and nobody's words may hold the page's own marks.
    await expect(curate.saveUpgrade({ ...form, story: promise, sourceNote: "A fund with projected returns" })).rejects.toThrow(/promise about money/);
    await expect(curate.saveUpgrade({ ...form, title: "Hello {{NONCE}}" })).rejects.toThrow(/curly brackets/);
    await expect((await as(ADMIN)).upGame.curate.saveUpgrade({ ...form, title: "Hello {{NONCE}}" })).rejects.toThrow(/curly brackets/);
    await curate.saveUpgrade(form);
  });

  it("can be erased from the history by an admin, once they are off the site", async () => {
    const db = (await getDb())!;
    const key = upgradeWordKey(live, "story");
    const [before] = await db.select({ story: upUpgrades.story }).from(upUpgrades).where(eq(upUpgrades.id, live));
    const [editor, admin] = [(await as(EDITOR)).upWords, (await as(ADMIN)).upWords];
    await editor.save({ key, words: "A story that names Someone Private.", was: before!.story });
    await expect(admin.erase({ key, version: 2 })).rejects.toThrow(/on the site now/);
    await editor.save({ key, words: before!.story, was: "A story that names Someone Private." });
    await expect(editor.erase({ key, version: 2 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await admin.erase({ key, version: 2 })).toEqual({ ok: true });
    expect(await versions(key)).toEqual([
      { version: 1, words: before!.story, by: null },
      { version: 2, words: "", by: EDITOR },
      { version: 3, words: before!.story, by: EDITOR },
    ]);
    for (const who of [editor, admin]) await expect(who.putBack({ key, version: 2, was: before!.story })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(JSON.stringify([await admin.editing(), await admin.versions({ key })])).not.toContain("Someone Private");
    await expect(admin.erase({ key, version: 9 })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("stay erased when someone puts them back at the same moment", async () => {
    const db = (await getDb())!;
    const up = (await as(EDITOR)).upWords;
    await up.save({ key: LINE, words: "Someone Private's sea.", was: line });
    await up.save({ key: LINE, words: "A sea.", was: "Someone Private's sea." });
    let erased = () => {};
    const written = new Promise<void>((done) => (erased = done));
    let finish = () => {};
    const held = new Promise<void>((done) => (finish = done));
    // An admin's erase, written and not yet committed.
    const erasing = db.transaction(async (tx) => {
      await tx.select().from(upWordVersions).where(eq(upWordVersions.wordKey, LINE)).for("update");
      await tx.update(upWordVersions).set({ words: "" }).where(and(eq(upWordVersions.wordKey, LINE), eq(upWordVersions.version, 1)));
      erased();
      await held;
    });
    await written;
    const back = up.putBack({ key: LINE, version: 1, was: "A sea." }).then(() => "put back", (e: { code?: string }) => e.code);
    await new Promise((done) => setTimeout(done, 300));
    finish();
    await erasing;
    expect(await back).toBe("NOT_FOUND");
    expect(JSON.stringify(await versions(LINE))).not.toContain("Someone Private");
  });

  it("go out of an editor's reach with a retired Upgrade, and stay within an admin's, to erase", async () => {
    const db = (await getDb())!;
    const key = upgradeWordKey(live, "title");
    const up = (await as(EDITOR)).upWords;
    const title = (await up.editing()).upgrades.find((u) => u.id === live)!.title;
    await up.save({ key, words: "A title about to go", was: title });
    await db.update(upUpgrades).set({ status: "retired" }).where(eq(upUpgrades.id, live));
    await expect(up.versions({ key })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(JSON.stringify(await up.editing())).not.toContain("A title about to go");
    const admin = (await as(ADMIN)).upWords;
    expect((await admin.editing()).upgrades.find((u) => u.id === live)).toMatchObject({ status: "retired" });
    expect((await admin.versions({ key }))[0]).toMatchObject({ words: "A title about to go" });
    expect(await admin.erase({ key, version: 1 })).toEqual({ ok: true });
    await expect(admin.save({ key, words: "Back by the side door", was: "A title about to go" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await db.update(upUpgrades).set({ status: "curated" }).where(eq(upUpgrades.id, live));
    await up.save({ key, words: title, was: "A title about to go" });
  });

  it("reach the next page at once, from a copy the server already holds", async () => {
    expect(await upWordsForPage()).toEqual(expect.not.objectContaining({ [LINE]: expect.anything() }));
    const up = (await as(EDITOR)).upWords;
    await up.save({ key: LINE, words: "Seas we belong to.", was: line });
    expect((await upWordsForPage())![LINE]).toBe("Seas we belong to.");
    // A refresh that read the table just before the next save can finish just after it.
    const readBefore = await newestVersions((await getDb())!);
    await up.save({ key: LINE, words: "Seas we came from.", was: "Seas we belong to." });
    holdVersions(readBefore);
    expect((await upWordsForPage())![LINE]).toBe("Seas we came from.");
    await up.save({ key: LINE, words: "Seas we belong to.", was: "Seas we came from." });
    // A server that has just started reads the same from the database.
    forgetUpWords();
    expect((await upWordsForPage())![LINE]).toBe("Seas we belong to.");
    // An Upgrade's words are in its own row, so they never travel twice.
    await up.save({ key: upgradeWordKey(live, "title"), words: "Titled again", was: (await up.editing()).upgrades.find((u) => u.id === live)!.title });
    forgetUpWords();
    expect(Object.keys((await upWordsForPage())!).filter((k) => k.startsWith("upgrade."))).toEqual([]);
  });
});

describe("the copy of the words that pages read", () => {
  beforeEach(forgetUpWords);
  afterAll(forgetUpWords);

  it("never lets an older version replace a newer one, whichever arrives first", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    holdVersions([{ key: LINE, version: 3, words: "The third." }]);
    // A refresh that began before that save ends after it.
    holdVersions([{ key: LINE, version: 2, words: "The second." }, { key: OPENING, version: 1, words: "An opening." }]);
    if (skipIfNoDb) {
      // Nothing has been read from a database, so the page asks for itself.
      expect(await upWordsForPage()).toBeNull();
      return;
    }
    expect(await upWordsForPage()).toMatchObject({ [LINE]: "The third.", [OPENING]: "An opening." });
    holdVersions([{ key: LINE, version: 4, words: null }]);
    holdVersions([{ key: LINE, version: 3, words: "The third." }]);
    expect((await upWordsForPage())![LINE]).toBeUndefined();
  });
});

describe("words that wait for an admin", () => {
  it("are read as the page shows them, with what the site fills in", () => {
    expect(moneyClaimIn("Members get {largest}% profit.")).toBeNull();
    expect(heldWords("page.how.teamsForm", "Members get {largest}% profit.", false)).toEqual({ claim: "7% profit" });
    expect(heldWords("page.how.teamsForm", "Members get {largest}% profit.", true)).toEqual({ claim: "7% profit" });
  });

  it("include an editor's words on a page about Stars, money or citizenship, and no story's", () => {
    for (const [words, claim] of [["Stars can be cashed in", "Stars"], ["Worth c\u200dash today", "cash"], ["A new currency for Earth", "currency"], ["Into the treasury", "treasury"], ["No money needed", "money"], ["A legal citizenship", "citizenship"]] as const) {
      expect([words, heldWords("page.home.share", words, false)]).toEqual([words, { claim, subject: true }]);
      expect([words, heldWords("page.home.share", words, true)]).toEqual([words, null]);
      for (const story of [LINE, OPENING, "league.air.leads", "upgrade.1.story"]) expect([story, heldWords(story, words, false)]).toEqual([story, null]);
    }
    expect(heldWords("game.egypt-eclipse.note", "A partner game, for the total eclipse of 2 August.", false)).toBeNull();
  });

  it("are none of the words an editor may change today", () => {
    const open = UP_WORD_FIELDS.filter((f) => f.draft && !f.admin);
    expect(open.filter((f) => heldWords(f.key, f.draft!, false)).map((f) => f.key)).toEqual([]);
  });
});

describe("words that promise a return", () => {
  it("are found by the rules the code is checked with, every time they are asked", () => {
    for (let i = 0; i < 3; i++) {
      expect(moneyClaimIn("It pays 8% annually to partners")).toBe("8% annually");
      expect(moneyClaimIn("Earn a cash yield")).toBe("cash yield");
    }
    // As a reader sees them, whatever was typed to get there.
    for (const [typed, found] of [["It pays partners 8%\nannually.", "8% annually"], ["projected re\u00ADtu\u200Drns", "projected returns"], ["land\u2011backed securities", "land-backed securities"], ["a 12% return each year", "12% return"], ["profits of 9 percent", "profits of 9 percent"], ["a guaranteed payout", "guaranteed payout"]]) {
      expect([typed, moneyClaimIn(typed!)]).toEqual([typed, found]);
    }
    for (const fine of ["Rivers returned to life.", "Food that returns to the soil.", "Wealth held in common, and growing richer with use.", "We invested our care in each other.", "9 in 10 rivers ran clean, and salmon return every spring.", "Emissions fell by half, in the interest of all life."]) {
      expect([fine, moneyClaimIn(fine)]).toEqual([fine, null]);
    }
  });

  it("are looked for in a time that grows with the words, however they are built", () => {
    // The first turns into 6,000 digits and dots once it is read the way a reader sees it.
    for (const worst of ["\u249B".repeat(2000), "1".repeat(2000), "1,".repeat(1000), "returns 1".repeat(222), "% returns ".repeat(200)]) {
      const began = performance.now();
      moneyClaimIn(worst);
      expect([worst.slice(0, 9), performance.now() - began < 150]).toEqual([worst.slice(0, 9), true]);
    }
  });

  it("are in none of the words the site has now", async () => {
    const { UP_WORD_FIELDS } = await import("@shared/upWordFields");
    const { UP_SAMPLE_UPGRADES } = await import("@shared/upGame");
    for (const f of UP_WORD_FIELDS) expect([f.key, moneyClaimIn(f.draft ?? "")]).toEqual([f.key, null]);
    for (const u of UP_SAMPLE_UPGRADES) expect([u.slug, moneyClaimIn(`${u.title}. ${u.story}`)]).toEqual([u.slug, null]);
  });
});
