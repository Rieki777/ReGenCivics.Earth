/**
 * Which blog posts show words saved on the page itself (blog.saveOverride in
 * server/routes/knowledge.ts) in place of the ones in the code. The server
 * writes a post's words from the code, so such a post is not among those whose
 * words stand in the open (server/_core/vite.ts, ADR-106).
 *
 * One short question for the whole blog, asked again behind a visitor once the
 * answer is older than FRESH_MS. Nobody waits for it but the first to ask.
 */
import { blogEdits } from "../../drizzle/schema";
import { getDb } from "../db";

const FRESH_MS = 5 * 60_000;
/** After a question that failed. */
const AGAIN_MS = 30_000;

let edited: ReadonlySet<string> | null = null;
let askAgainAt = 0;
let asking: Promise<void> | null = null;

async function ask(): Promise<void> {
  askAgainAt = Date.now() + AGAIN_MS;
  try {
    const db = await getDb();
    // Without a database the page has no other words either.
    edited = new Set(db ? (await db.select({ slug: blogEdits.slug }).from(blogEdits)).map((row) => row.slug) : []);
    askAgainAt = Date.now() + FRESH_MS;
  } catch (err) {
    console.warn("[edited-posts] not read:", (err as { code?: string })?.code ?? "error");
  }
}

/** True or false, or null as long as nobody knows. */
export async function postIsEdited(slug: string): Promise<boolean | null> {
  if (!asking && Date.now() >= askAgainAt) asking = ask().finally(() => { asking = null; });
  if (edited === null && asking) await asking;
  return edited?.has(slug) ?? null;
}

/** For tests. */
export function forgetEditedPosts(): void {
  edited = null;
  askAgainAt = 0;
}
