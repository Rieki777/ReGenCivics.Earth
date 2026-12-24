/** Private conversations, for the code outside server/routes/messages.ts. */
import { and, eq, ne, sql } from "drizzle-orm";
import { getDb } from "../db";
import { conversationParticipants, userProfiles, users } from "../../drizzle/schema";
import { decodeBasicEntities } from "@shared/htmlText";

/**
 * What somebody is called: the name they chose, the account's, or their handle.
 * An account made with a link in an email has no name of its own.
 */
export const calledSql = sql<string>`COALESCE(NULLIF(${userProfiles.displayName}, ''), NULLIF(${users.name}, ''), CONCAT('@', ${users.handle}), 'A member')`.mapWith((v) => decodeBasicEntities(String(v)));

/** The other person in a conversation, or null when `userId` isn't in it. */
export async function otherPersonIn(conversationId: number, userId: number): Promise<{ id: number; name: string | null } | null> {
  const db = await getDb();
  if (!db) return null;
  const [mine] = await db
    .select({ id: conversationParticipants.id })
    .from(conversationParticipants)
    .where(and(eq(conversationParticipants.conversationId, conversationId), eq(conversationParticipants.userId, userId)))
    .limit(1);
  if (!mine) return null;
  const [other] = await db
    .select({ id: users.id, name: calledSql })
    .from(conversationParticipants)
    .innerJoin(users, eq(users.id, conversationParticipants.userId))
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(and(eq(conversationParticipants.conversationId, conversationId), ne(conversationParticipants.userId, userId)))
    .limit(1);
  return other ?? null;
}
