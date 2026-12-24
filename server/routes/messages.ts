// server/routes/messages.ts
import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { alias } from "drizzle-orm/mysql-core";
import { eq, and, desc, gt, inArray, like, lt, ne, sql, isNull, max } from "drizzle-orm";
import { getDb } from "../db";
import { conversations, conversationParticipants, directMessages, forumUserMutes, notifications, users } from "../../drizzle/schema";
import { pushToUser } from "../_core/sse";
import { logger } from "../_core/logger";
import { writingProcedure } from "../lib/mayWrite";
import { directMessageKeys, handleDirectMessage } from "../lib/forum-notify";
import { decodeBasicEntities, escapeHtml } from "@shared/htmlText";

const log = logger("messages");

/** What somebody reads when the person they write to has muted them. */
export const NOT_TAKING_MESSAGES = "This person isn't taking messages from you.";
/** How many conversations one account may open with new people in an hour. */
export const NEW_CONVERSATIONS_AN_HOUR = 10;
/** How long the bell waits, so it stays quiet for somebody who is reading along. */
const BELL_WAITS_MS = 5_000;

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Asking = Pick<Database, "select">;

/** Whether `ownerId` has muted `otherId` everywhere. A mute of notifications alone, or of the feed, still lets them write. */
async function hasMuted(db: Asking, ownerId: number, otherId: number): Promise<boolean> {
  const rows = await db
    .select({ id: forumUserMutes.id })
    .from(forumUserMutes)
    .where(and(eq(forumUserMutes.userId, ownerId), eq(forumUserMutes.mutedUserId, otherId), eq(forumUserMutes.scope, "both")))
    .limit(1);
  return rows.length > 0;
}

/** Messages somebody hasn't read: from others, not taken back, newer than their last look. Joined to their own row in the conversation. */
const unreadBy = (userId: number) => and(
  eq(conversationParticipants.userId, userId),
  ne(directMessages.senderId, userId),
  isNull(directMessages.deletedAt),
  sql`(${conversationParticipants.lastReadAt} IS NULL OR ${directMessages.createdAt} > ${conversationParticipants.lastReadAt})`,
);

export const messagesRouter = router({
  conversations: router({
    // List all conversations for the current user. Everything about all of them
    // in one round of questions: asked one conversation at a time, seven took
    // over five seconds for somebody far from the database.
    list: protectedProcedure.query(async ({ ctx }) => {
      const db2 = await getDb();
      if (!db2) return [];
      const userId = ctx.user.id;

      const mine = await db2
        .select({ rowId: conversationParticipants.id, conversationId: conversationParticipants.conversationId })
        .from(conversationParticipants)
        .where(eq(conversationParticipants.userId, userId));
      if (mine.length === 0) return [];
      const ids = mine.map((p) => p.conversationId);

      const newest = db2
        .select({ id: max(directMessages.id).as("newestId") })
        .from(directMessages)
        .where(and(inArray(directMessages.conversationId, ids), isNull(directMessages.deletedAt)))
        .groupBy(directMessages.conversationId)
        .as("newest");
      const [others, rooms, lastMessages, unread, muted] = await Promise.all([
        db2
          .select({ rowId: conversationParticipants.id, conversationId: conversationParticipants.conversationId, id: users.id, name: users.name })
          .from(conversationParticipants)
          .innerJoin(users, eq(users.id, conversationParticipants.userId))
          .where(and(inArray(conversationParticipants.conversationId, ids), ne(conversationParticipants.userId, userId))),
        db2.select({ id: conversations.id, updatedAt: conversations.updatedAt }).from(conversations).where(inArray(conversations.id, ids)),
        db2
          .select({
            conversationId: directMessages.conversationId,
            content: directMessages.content,
            senderId: directMessages.senderId,
            createdAt: directMessages.createdAt,
          })
          .from(directMessages)
          .innerJoin(newest, eq(newest.id, directMessages.id)),
        db2
          .select({ conversationId: directMessages.conversationId, count: sql<number>`count(*)` })
          .from(directMessages)
          .innerJoin(conversationParticipants, eq(conversationParticipants.conversationId, directMessages.conversationId))
          .where(unreadBy(userId))
          .groupBy(directMessages.conversationId),
        db2
          .select({ id: forumUserMutes.mutedUserId })
          .from(forumUserMutes)
          .where(and(eq(forumUserMutes.userId, userId), eq(forumUserMutes.scope, "both"))),
      ]);
      const otherIn = new Map(others.map((o) => [o.conversationId, o]));
      const roomOf = new Map(rooms.map((r) => [r.id, r]));
      const lastIn = new Map(lastMessages.map((m) => [m.conversationId, m]));
      const unreadIn = new Map(unread.map((u) => [u.conversationId, Number(u.count)]));
      const mutedIds = new Set(muted.map((m) => m.id));

      return mine
        .flatMap(({ rowId, conversationId }) => {
          const other = otherIn.get(conversationId);
          const room = roomOf.get(conversationId);
          if (!other || !room) return [];
          const last = lastIn.get(conversationId);
          // Whoever opens a conversation gets the first row in it. Until they
          // write, it is theirs alone: pressing Message puts nobody's name in
          // somebody else's inbox.
          if (!last && rowId > other.rowId) return [];
          return [{
            id: conversationId,
            otherUser: { id: other.id, name: other.name ?? "", avatarUrl: null as string | null, muted: mutedIds.has(other.id) },
            lastMessage: last ? { content: decodeBasicEntities(last.content), senderId: last.senderId, createdAt: last.createdAt } : null,
            unreadCount: unreadIn.get(conversationId) ?? 0,
            updatedAt: room.updatedAt,
          }];
        })
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
    }),

    // Find or create a conversation with another user
    getOrCreate: writingProcedure
      .input(z.object({ userId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const db2 = await getDb();
        if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database unavailable.' });
        const currentUserId = ctx.user.id;
        const targetUserId = input.userId;

        if (currentUserId === targetUserId) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Cannot create a conversation with yourself.',
          });
        }

        return db2.transaction(async (tx) => {
          // One pair at a time: whoever comes second waits here, and then finds
          // the first one's conversation. Without it, two people who opened
          // each other at the same moment were left with one each for good.
          const both = await tx
            .select({ id: users.id, name: users.name })
            .from(users)
            .where(inArray(users.id, [currentUserId, targetUserId]))
            .orderBy(users.id)
            .for("update");
          if (both.length < 2) throw new TRPCError({ code: "NOT_FOUND", message: "That member isn't here any more." });

          // With whom, so the page can say it before its list knows. The list
          // says whether they are muted.
          const otherUser = { id: targetUserId, name: both.find((u) => u.id === targetUserId)?.name ?? "", avatarUrl: null as string | null, muted: false };

          const them = alias(conversationParticipants, "them");
          const [found] = await tx
            .select({ id: conversations.id })
            .from(conversationParticipants)
            .innerJoin(them, and(eq(them.conversationId, conversationParticipants.conversationId), eq(them.userId, targetUserId)))
            .innerJoin(conversations, eq(conversations.id, conversationParticipants.conversationId))
            .where(eq(conversationParticipants.userId, currentUserId))
            .orderBy(desc(conversations.updatedAt), desc(conversations.id))
            .limit(1);
          if (found) return { conversationId: found.id, otherUser };

          if (await hasMuted(tx, targetUserId, currentUserId)) {
            throw new TRPCError({ code: "FORBIDDEN", message: NOT_TAKING_MESSAGES });
          }

          // The first row in a conversation is the one who opened it.
          const [opened] = await tx
            .select({ count: sql<number>`count(*)` })
            .from(conversationParticipants)
            .innerJoin(them, and(eq(them.conversationId, conversationParticipants.conversationId), gt(them.id, conversationParticipants.id)))
            .where(and(eq(conversationParticipants.userId, currentUserId), gt(conversationParticipants.joinedAt, new Date(Date.now() - 60 * 60 * 1000))));
          if (Number(opened?.count ?? 0) >= NEW_CONVERSATIONS_AN_HOUR) {
            throw new TRPCError({
              code: "TOO_MANY_REQUESTS",
              message: `You've started ${NEW_CONVERSATIONS_AN_HOUR} new conversations in the last hour. Please wait a little before you start another.`,
            });
          }

          const now = new Date();
          const [created] = await tx.insert(conversations).values({ createdAt: now, updatedAt: now });
          const conversationId = created.insertId;
          await tx.insert(conversationParticipants).values([
            { conversationId, userId: currentUserId, joinedAt: now },
            { conversationId, userId: targetUserId, joinedAt: now },
          ]);
          return { conversationId, otherUser };
        });
      }),

    // Mark messages in a conversation as read
    markRead: protectedProcedure
      .input(z.object({ conversationId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const db2 = await getDb();
        if (!db2) return { success: true, bellCleared: false };

        const [, [bell]] = await Promise.all([
          db2
            .update(conversationParticipants)
            .set({ lastReadAt: new Date() })
            .where(
              and(
                eq(conversationParticipants.userId, ctx.user.id),
                eq(conversationParticipants.conversationId, input.conversationId)
              )
            ),
          // The bell's "somebody wrote to you" has done its work.
          db2
            .delete(notifications)
            .where(and(eq(notifications.userId, ctx.user.id), like(notifications.dedupeKey, `${directMessageKeys(input.conversationId, ctx.user.id)}%`))),
        ]);

        return { success: true, bellCleared: bell.affectedRows > 0 };
      }),
  }),

  messages: router({
    // List messages in a conversation (cursor-based pagination)
    list: protectedProcedure
      .input(
        z.object({
          conversationId: z.number(),
          cursor: z.number().optional(),
          limit: z.number().min(1).max(100).optional(),
        })
      )
      .query(async ({ ctx, input }) => {
        const db2 = await getDb();
        if (!db2) return { messages: [], nextCursor: null };
        const { conversationId, cursor, limit = 30 } = input;

        // Verify participant
        const participation = await db2
          .select({ id: conversationParticipants.id })
          .from(conversationParticipants)
          .where(
            and(
              eq(conversationParticipants.userId, ctx.user.id),
              eq(conversationParticipants.conversationId, conversationId)
            )
          );

        if (participation.length === 0) {
          throw new TRPCError({
            code: 'FORBIDDEN',
            message: 'You are not a participant in this conversation.',
          });
        }

        // Keep deleted rows in the result so the UI can render a
        // "[Message deleted]" tombstone with the correct timestamp.
        const conditions = [
          eq(directMessages.conversationId, conversationId),
        ];

        if (cursor !== undefined) {
          conditions.push(lt(directMessages.id, cursor));
        }

        const rows = await db2
          .select({
            id: directMessages.id,
            conversationId: directMessages.conversationId,
            senderId: directMessages.senderId,
            senderName: users.name,
            content: directMessages.content,
            createdAt: directMessages.createdAt,
            deletedAt: directMessages.deletedAt,
          })
          .from(directMessages)
          .leftJoin(users, eq(users.id, directMessages.senderId))
          .where(and(...conditions))
          .orderBy(desc(directMessages.id))
          .limit(limit + 1);

        const hasMore = rows.length > limit;
        const pageRows = hasMore ? rows.slice(0, limit) : rows;

        const messages = pageRows.map((m) => ({
          ...m,
          senderName: m.senderName ?? '',
          // Taken back means gone: the words stay on the server.
          content: m.deletedAt ? '' : decodeBasicEntities(m.content),
        }));

        const nextCursor =
          hasMore && pageRows.length > 0 ? pageRows[pageRows.length - 1].id : null;

        return { messages, nextCursor };
      }),

    // Send a message in a conversation
    send: writingProcedure
      .input(
        z.object({
          conversationId: z.number(),
          content: z.string().min(1).max(5000),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const db2 = await getDb();
        if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database unavailable.' });
        const { conversationId, content } = input;
        const senderId = ctx.user.id;

        // Verify participant
        const inIt = await db2
          .select({ userId: conversationParticipants.userId })
          .from(conversationParticipants)
          .where(eq(conversationParticipants.conversationId, conversationId));
        if (!inIt.some((p) => p.userId === senderId)) {
          throw new TRPCError({
            code: 'FORBIDDEN',
            message: 'You are not a participant in this conversation.',
          });
        }
        const others = inIt.map((p) => p.userId).filter((id) => id !== senderId);
        for (const other of others) {
          if (await hasMuted(db2, other, senderId)) throw new TRPCError({ code: 'FORBIDDEN', message: NOT_TAKING_MESSAGES });
        }

        // Stored escaped, answered as it was typed. Cleaning it like a web page
        // turned "Q&A" into code and dropped anything in angle brackets.
        const now = new Date();
        const [inserted] = await db2.insert(directMessages).values({
          conversationId,
          senderId,
          content: escapeHtml(content),
          createdAt: now,
        });

        // It is saved, so whatever fails from here on is ours to look into:
        // an error now would invite them to send it twice.
        try {
          await db2
            .update(conversations)
            .set({ updatedAt: now })
            .where(eq(conversations.id, conversationId));
          for (const other of others) {
            // Their unread badge and an open conversation follow at once,
            // without waiting for the polling fallback.
            pushToUser(other, { type: 'invalidate', keys: ['messages'] });
            setTimeout(() => void handleDirectMessage({ conversationId, senderId, recipientId: other }), BELL_WAITS_MS).unref();
          }
        } catch (err) {
          log.error("a message was saved, but what follows it failed", err, { conversationId });
        }

        return { id: inserted.insertId, conversationId, senderId, content, createdAt: now, deletedAt: null as Date | null };
      }),

    // Soft-delete a message (sender only). The row stays in the table so
    // the thread still renders in order with a "[Message deleted]" tombstone.
    delete: protectedProcedure
      .input(z.object({ messageId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const db2 = await getDb();
        if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const existing = await db2
          .select({ senderId: directMessages.senderId })
          .from(directMessages)
          .where(eq(directMessages.id, input.messageId))
          .limit(1);
        if (!existing[0]) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Message not found" });
        }
        if (existing[0].senderId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Only the sender can delete this message" });
        }
        await db2
          .update(directMessages)
          .set({ deletedAt: new Date() })
          .where(eq(directMessages.id, input.messageId));
        return { success: true };
      }),

    // Search message content across the caller's conversations.
    search: protectedProcedure
      .input(z.object({ query: z.string().min(2).max(200) }))
      .query(async ({ ctx, input }) => {
        const db2 = await getDb();
        if (!db2) return [];
        // Looked for in the words as people read them, so "Q&A" and "<3" are
        // found and "amp" doesn't find every &. A % or _ is only itself.
        const words = sql`REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(${directMessages.content}, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&')`;
        const wanted = `%${input.query.replace(/[\\%_]/g, "\\$&")}%`;
        const rows = await db2
          .select({
            messageId: directMessages.id,
            content: directMessages.content,
            senderName: users.name,
            conversationId: directMessages.conversationId,
            createdAt: directMessages.createdAt,
          })
          .from(directMessages)
          .innerJoin(
            conversationParticipants,
            and(eq(conversationParticipants.conversationId, directMessages.conversationId), eq(conversationParticipants.userId, ctx.user.id)),
          )
          .leftJoin(users, eq(users.id, directMessages.senderId))
          .where(and(isNull(directMessages.deletedAt), sql`${words} LIKE ${wanted}`))
          .orderBy(desc(directMessages.createdAt), desc(directMessages.id))
          .limit(20);
        return rows.map((r) => {
          const said = Array.from(decodeBasicEntities(r.content));
          return {
            messageId: r.messageId,
            snippet: said.length > 100 ? said.slice(0, 100).join("") + "..." : said.join(""),
            senderName: r.senderName ?? "",
            conversationId: r.conversationId,
            createdAt: r.createdAt,
          };
        });
      }),
  }),

  // Count total unread messages across all conversations
  unreadCount: protectedProcedure.query(async ({ ctx }) => {
    const db2 = await getDb();
    if (!db2) return { count: 0 };
    const [row] = await db2
      .select({ count: sql<number>`count(*)` })
      .from(directMessages)
      .innerJoin(conversationParticipants, eq(conversationParticipants.conversationId, directMessages.conversationId))
      .where(unreadBy(ctx.user.id));
    return { count: Number(row?.count ?? 0) };
  }),
});
