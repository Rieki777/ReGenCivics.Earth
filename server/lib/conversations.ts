/** Private conversations, for the code outside server/routes/messages.ts. */
import { and, eq, ne } from "drizzle-orm";
import { getDb } from "../db";
import { conversationParticipants, users } from "../../drizzle/schema";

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
    .select({ id: users.id, name: users.name })
    .from(conversationParticipants)
    .innerJoin(users, eq(users.id, conversationParticipants.userId))
    .where(and(eq(conversationParticipants.conversationId, conversationId), ne(conversationParticipants.userId, userId)))
    .limit(1);
  return other ?? null;
}
