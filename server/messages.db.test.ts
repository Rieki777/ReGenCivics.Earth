/**
 * Direct messages on a real database. Runs only with a local DATABASE_URL
 * (server/test-db-guard.ts), so CI's integration job runs it.
 *
 * What went wrong before: the new row's number was read off the whole insert
 * answer instead of its first part, so it was NaN. Starting a conversation
 * failed, and a sent message was saved and then answered with an error, which
 * left the words in the box and invited a second press (found 2026-12-23 by
 * the member walk, scripts/member-walk). With that mended, members could write
 * to each other for the first time, and the review of the same day found the
 * rest of what is held here.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "./db";
import { conversationParticipants, conversations, directMessages, forumBans, forumReports, forumUserMutes, notifications, userProfiles, users, vouches } from "../drizzle/schema";
import { CANT_WRITE_MSG } from "@shared/const";
import { handleDirectMessage } from "./lib/forum-notify";
import { forumRouter, moderationRouter } from "./routes/forum";
import { gratitudeRouter } from "./routes/gratitude";
import { messagesRouter, NEW_CONVERSATIONS_AN_HOUR } from "./routes/messages";
import { NOT_TAKING_MESSAGES } from "./lib/mayWrite";
import { playerProfilesRouter } from "./routes/players";
import { userProfilesRouter } from "./routes/auth";

const skipIfNoDb = !process.env.DATABASE_URL;
const STAMP = `messages-fixture-${Date.now()}`;
type Person = typeof users.$inferSelect;

describe.skipIf(skipIfNoDb)("direct messages on a real database", () => {
  const people: Person[] = [];
  const context = (user: Person) => ({
    user, authMethod: "legacy" as const,
    req: { protocol: "https", ip: "10.92.0.2", headers: {} } as never, res: {} as never,
  });
  const as = (user: Person) => messagesRouter.createCaller(context(user));
  const database = async () => (await getDb())!;
  /** Somebody new, so that one test's conversations never count in another's. */
  const somebody = async (name: string, more: Partial<typeof users.$inferInsert> = {}) => {
    const db = await database();
    const [made] = await db.insert(users).values({ openId: `${STAMP}-${name}-${people.length}`, name, ...more });
    const [person] = await db.select().from(users).where(eq(users.id, made.insertId));
    people.push(person!);
    return person!;
  };
  const together = async (one: Person, two: Person) => (await as(one).conversations.getOrCreate({ userId: two.id })).conversationId;
  const inbox = async (who: Person, conversationId: number) => (await as(who).conversations.list()).find((c) => c.id === conversationId);

  let ana: Person, ben: Person;
  beforeAll(async () => {
    ana = await somebody("Ana");
    ben = await somebody("Ben");
  });
  afterEach(() => { vi.unstubAllEnvs(); });
  afterAll(async () => {
    const db = await getDb();
    if (!db || !people.length) return;
    const ids = people.map((p) => p.id);
    const rooms = (await db.select({ id: conversationParticipants.conversationId }).from(conversationParticipants).where(inArray(conversationParticipants.userId, ids))).map((r) => r.id);
    if (rooms.length) {
      await db.delete(directMessages).where(inArray(directMessages.conversationId, rooms));
      await db.delete(conversationParticipants).where(inArray(conversationParticipants.conversationId, rooms));
      await db.delete(conversations).where(inArray(conversations.id, rooms));
    }
    await db.delete(notifications).where(inArray(notifications.userId, ids));
    await db.delete(forumUserMutes).where(inArray(forumUserMutes.userId, ids));
    await db.delete(forumBans).where(inArray(forumBans.userId, ids));
    await db.delete(forumReports).where(inArray(forumReports.reporterId, ids));
    await db.delete(vouches).where(inArray(vouches.voucherId, ids));
    await db.delete(userProfiles).where(inArray(userProfiles.userId, ids));
    await db.delete(users).where(inArray(users.id, ids));
  });

  it("starts a conversation, finds the same one the next time, and opens it empty", async () => {
    const conversationId = await together(ana, ben);
    expect(conversationId).toBeGreaterThan(0);
    expect(await together(ben, ana)).toBe(conversationId);
    expect((await as(ana).messages.list({ conversationId })).messages).toEqual([]);
  });

  it("is in nobody else's inbox until something is written", async () => {
    const [cy, dee] = [await somebody("Cy"), await somebody("Dee")];
    const conversationId = await together(cy, dee);
    expect(await inbox(cy, conversationId)).toMatchObject({ otherUser: { name: "Dee" }, lastMessage: null });
    expect(await inbox(dee, conversationId)).toBeUndefined();
    await as(cy).messages.send({ conversationId, content: "Hello Dee" });
    expect(await inbox(dee, conversationId)).toMatchObject({ otherUser: { name: "Cy" }, lastMessage: { content: "Hello Dee" }, unreadCount: 1 });
  });

  it("gives back every message exactly as it was typed", async () => {
    const conversationId = await together(ana, ben);
    const typed = ["Q&A on Saturday?", "love this <3", "Lena Brandt <lena@meadow.example>", "meet at <the old barn> at 9", "<b>", "&lt; is how you write <", "it's \"late\"", "one\ntwo", "https://seeds.example/watch?v=abc&t=120"];
    for (const content of typed) expect((await as(ana).messages.send({ conversationId, content })).content).toBe(content);
    const page = await as(ben).messages.list({ conversationId, limit: 100 });
    expect(page.messages.map((m) => m.content).reverse()).toEqual(typed);
    expect((await inbox(ben, conversationId))?.lastMessage?.content).toBe(typed.at(-1));
  });

  it("finds words the way people read them", async () => {
    const [eve, finn] = [await somebody("Eve"), await somebody("Finn")];
    const conversationId = await together(eve, finn);
    for (const content of ["Q&A on Saturday", "love this <3", "100% compost", "1000 beans"]) await as(eve).messages.send({ conversationId, content });
    const found = async (query: string) => (await as(finn).messages.search({ query })).map((r) => r.snippet);
    expect(await found("Q&A")).toEqual(["Q&A on Saturday"]);
    expect(await found("<3")).toEqual(["love this <3"]);
    expect(await found("100%")).toEqual(["100% compost"]);
    expect(await found("amp")).toEqual([]);
    expect(await as(ana).messages.search({ query: "compost" })).toEqual([]);
  });

  it("keeps a deleted message's words on the server", async () => {
    const [gil, hana] = [await somebody("Gil"), await somebody("Hana")];
    const conversationId = await together(gil, hana);
    const { id } = await as(gil).messages.send({ conversationId, content: "sent by mistake" });
    await as(gil).messages.delete({ messageId: id });
    const seen = await as(hana).messages.list({ conversationId });
    expect(seen.messages).toHaveLength(1);
    expect(seen.messages[0]!.deletedAt).toBeInstanceOf(Date);
    expect(JSON.stringify(seen)).not.toContain("mistake");
  });

  it("gives two people one conversation when they open each other at the same moment", async () => {
    for (let i = 0; i < 5; i++) {
      const [one, two] = [await somebody("One"), await somebody("Two")];
      const [first, second, again] = await Promise.all([together(one, two), together(two, one), together(one, two)]);
      expect([second, again]).toEqual([first, first]);
    }
  });

  // An account made with a link in an email has no name of its own.
  it("says who somebody is by the name they chose, or their handle", async () => {
    const lee = await somebody("Lee");
    const willow = await somebody("willow", { name: null, handle: `willow-${Date.now()}` });
    const nameless = await somebody("nameless", { name: null });
    const withWillow = await together(lee, willow);
    expect((await inbox(lee, withWillow))?.otherUser.name).toBe(`@${willow.handle}`);
    expect((await as(lee).conversations.getOrCreate({ userId: nameless.id })).otherUser.name).toBe("A member");
    await userProfilesRouter.createCaller(context(willow)).updateProfile({ displayName: "Willow & Oak" });
    await as(willow).messages.send({ conversationId: withWillow, content: "hello from the hazels" });
    expect((await as(lee).conversations.getOrCreate({ userId: willow.id })).otherUser.name).toBe("Willow & Oak");
    expect((await inbox(lee, withWillow))?.otherUser.name).toBe("Willow & Oak");
    expect((await as(lee).messages.list({ conversationId: withWillow })).messages[0]!.senderName).toBe("Willow & Oak");
    expect((await as(lee).messages.search({ query: "hazels" }))[0]!.senderName).toBe("Willow & Oak");
    const found = await userProfilesRouter.createCaller({ ...context(lee), user: null } as never).list({ search: "Willow & Oak" });
    expect(found.members.find((m) => m.userId === willow.id)).toMatchObject({ displayName: "Willow & Oak" });
    // Everybody can ask for this list, so it has what the directory shows.
    expect(Object.keys(found.members[0]!).sort()).toEqual(["avatarUrl", "displayName", "questInterests", "userId"]);
  });

  it("starts none with a member who doesn't exist", async () => {
    await expect(as(ana).conversations.getOrCreate({ userId: 2_000_000_000 })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("counts what is unread, and nothing once it has been read", async () => {
    const [iris, jon] = [await somebody("Iris"), await somebody("Jon")];
    const conversationId = await together(iris, jon);
    await as(iris).messages.send({ conversationId, content: "one" });
    await as(iris).messages.send({ conversationId, content: "two" });
    expect(await as(jon).unreadCount()).toEqual({ count: 2 });
    expect(await as(iris).unreadCount()).toEqual({ count: 0 });
    await as(jon).conversations.markRead({ conversationId });
    expect(await as(jon).unreadCount()).toEqual({ count: 0 });
    expect((await inbox(jon, conversationId))?.unreadCount).toBe(0);
  });

  it("counts a message that comes right after somebody looked", async () => {
    const [ida, jo] = [await somebody("Ida"), await somebody("Jo")];
    const conversationId = await together(ida, jo);
    await as(ida).messages.send({ conversationId, content: "one" });
    // The database keeps whole seconds, and took the look for later than this.
    await new Promise((r) => setTimeout(r, 1600));
    await as(jo).conversations.markRead({ conversationId });
    await as(ida).messages.send({ conversationId, content: "the meeting moved to 8" });
    expect(await as(jo).unreadCount()).toEqual({ count: 1 });
  });

  it("puts one entry under the bell, with who and never what, until it is read", async () => {
    const [kai, lena] = [await somebody("Kai"), await somebody("Lena")];
    const conversationId = await together(kai, lena);
    const tell = async () => {
      // The bell stays silent in tests (insertNotification); this one is about the bell.
      vi.stubEnv("VITEST", "");
      vi.stubEnv("NODE_ENV", "development");
      await handleDirectMessage({ conversationId, senderId: kai.id, recipientId: lena.id });
      vi.unstubAllEnvs();
    };
    const bell = async () => (await database()).select().from(notifications).where(eq(notifications.userId, lena.id));
    await as(kai).messages.send({ conversationId, content: "the barn code is 4411" });
    await tell();
    await as(kai).messages.send({ conversationId, content: "did you get it?" });
    await tell();
    const entries = await bell();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ title: "Kai wrote to you", body: null, link: `/messages?conversation=${conversationId}`, type: "system", actorId: kai.id });
    // Ticked off under the bell, and the conversation never opened: the next one is news again.
    await (await database()).update(notifications).set({ isRead: 1 }).where(eq(notifications.userId, lena.id));
    await as(kai).messages.send({ conversationId, content: "I am at the door" });
    await tell();
    expect((await bell()).map((entry) => entry.isRead)).toEqual([0]);
    expect(await as(lena).conversations.markRead({ conversationId })).toMatchObject({ bellCleared: true });
    await tell();
    expect(await bell()).toEqual([]);
  });

  it("lets somebody who is muted neither start nor write, and says so kindly", async () => {
    const db = await database();
    const [max, nora] = [await somebody("Max"), await somebody("Nora")];
    const mute = (scope: "both" | "feed") => db.insert(forumUserMutes).values({ userId: nora.id, mutedUserId: max.id, scope }).onDuplicateKeyUpdate({ set: { scope } });
    await mute("both");
    await expect(together(max, nora)).rejects.toMatchObject({ code: "FORBIDDEN", message: NOT_TAKING_MESSAGES });
    await mute("feed");
    const conversationId = await together(max, nora);
    await as(max).messages.send({ conversationId, content: "hello" });
    await mute("both");
    await expect(as(max).messages.send({ conversationId, content: "hello?" })).rejects.toMatchObject({ code: "FORBIDDEN", message: NOT_TAKING_MESSAGES });
    expect((await inbox(nora, conversationId))?.otherUser.muted).toBe(true);
    expect((await inbox(max, conversationId))?.otherUser.muted).toBe(false);
    // Nor by another door: gratitude carries words, and a vouch puts them on her profile.
    await db.update(users).set({ handle: `nora-${nora.id}` }).where(eq(users.id, nora.id));
    const refused = { code: "FORBIDDEN", message: NOT_TAKING_MESSAGES };
    await expect(gratitudeRouter.createCaller(context(max)).send({ recipientHandle: `nora-${nora.id}`, message: "You can't get rid of me" })).rejects.toMatchObject(refused);
    await expect(playerProfilesRouter.createCaller(context(max)).vouchPlayer({ playerId: nora.id, note: "Me again" })).rejects.toMatchObject(refused);
  });

  it("stops a banned member at every place where they write to others", async () => {
    const db = await database();
    const [otto, pia] = [await somebody("Otto"), await somebody("Pia")];
    const conversationId = await together(otto, pia);
    await db.insert(forumBans).values({ userId: otto.id, bannedBy: pia.id, reason: "test" });
    const forum = forumRouter.createCaller(context(otto));
    const stopped = { code: "FORBIDDEN", message: CANT_WRITE_MSG };
    await expect(together(otto, ana)).rejects.toMatchObject(stopped);
    await expect(as(otto).messages.send({ conversationId, content: "hello" })).rejects.toMatchObject(stopped);
    await expect(forum.createPost({ categoryId: 1, title: "Hello there", content: "Ten letters or more" })).rejects.toMatchObject(stopped);
    await expect(forum.updatePost({ id: 1, title: "Hello there", content: "Something else" })).rejects.toMatchObject(stopped);
    await expect(forum.createReply({ postId: 1, content: "hello" })).rejects.toMatchObject(stopped);
    await expect(forum.toggleLike({ postId: 1 })).rejects.toMatchObject(stopped);
    await expect(forum.incrementTriedThis({ replyId: 1 })).rejects.toMatchObject(stopped);
    await expect(forum.reactions.toggle({ postId: 1, emoji: "🌱" })).rejects.toMatchObject(stopped);
    await expect(gratitudeRouter.createCaller(context(otto)).send({ recipientHandle: "nobody-here", message: "Thank you" })).rejects.toMatchObject(stopped);
    // Reading stays, and so does writing once a ban has run out.
    expect(await as(otto).messages.list({ conversationId })).toMatchObject({ messages: [] });
    await db.update(forumBans).set({ expiresAt: new Date(Date.now() - 60_000) }).where(eq(forumBans.userId, otto.id));
    await as(otto).messages.send({ conversationId, content: "sorry" });
  });

  it("lets a moderator ban a member, and only the owner an admin", async () => {
    const [mod, admin, owner, rolf] = [await somebody("Mod", { role: "admin" }), await somebody("Admin", { role: "admin" }), await somebody("Owner", { role: "superadmin" }), await somebody("Rolf")];
    const bans = (who: Person) => moderationRouter.createCaller(context(who));
    await bans(mod).banUser({ userId: rolf.id });
    for (const boss of [admin, owner]) await expect(bans(mod).banUser({ userId: boss.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await bans(owner).banUser({ userId: admin.id });
  });

  it("opens ten new conversations in an hour, and still finds the ones there are", async () => {
    const [quin, first] = [await somebody("Quin"), await somebody("R0")];
    const conversationId = await together(quin, first);
    for (let i = 1; i < NEW_CONVERSATIONS_AN_HOUR; i++) await together(quin, await somebody(`R${i}`));
    const oneMore = await somebody("Sam");
    await expect(together(quin, oneMore)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(await together(quin, first)).toBe(conversationId);
    // Being written to costs nothing.
    expect(await together(oneMore, quin)).toBeGreaterThan(0);
  });

  it("takes a report about the other person, without the messages", async () => {
    const db = await database();
    const [tom, uma] = [await somebody("Tom"), await somebody("Uma")];
    const conversationId = await together(tom, uma);
    await as(tom).messages.send({ conversationId, content: "something unkind" });
    await moderationRouter.createCaller(context(uma)).submitReport({ conversationId, reason: "harassment", details: "He won't stop.", severity: "hard" });
    const [report] = await db.select().from(forumReports).where(and(eq(forumReports.reporterId, uma.id), eq(forumReports.reason, "harassment")));
    expect(report!.details).toBe(`About Tom (user ID ${tom.id}), in private messages. He won't stop.`);
    await expect(moderationRouter.createCaller(context(ana)).submitReport({ conversationId, reason: "spam" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
