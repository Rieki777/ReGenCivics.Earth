/**
 * Who may do what in the United Planet app, and the small helpers its routers
 * share (upGame, upCouncil, upArchive). ADR-81.
 */

import { createHash, randomBytes } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "../db";
import { sanitizeInput } from "../_core/security";
import { isAdminRole } from "@shared/adminRole";
import { decodeBasicEntities } from "@shared/htmlText";
import { UP_PRIVATE_LINK_DAYS } from "@shared/upCouncil";
import { upCouncilBacking, upCouncilMembers, upCouncils, upCouncilStanding, upCurators, upPassports } from "../../drizzle/schema";

export type UpDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export type UpSessionUser = { id: number; role?: string | null };

export async function requireDb(): Promise<UpDb> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  return db;
}

/**
 * Plain text: tags stripped, trimmed, capped. Empty becomes null. The
 * sanitizer hands back entities ("Smith &amp; Sons"); they are decoded here
 * because the app shows these fields as React text, which escapes them, and
 * the server's own HTML escapes what it prints.
 */
export function cleanText(value: string | null | undefined, max: number): string | null {
  if (value == null) return null;
  const out = decodeBasicEntities(sanitizeInput(value)).trim().slice(0, max).trim();
  return out.length > 0 ? out : null;
}

/** A display name for a team-mate or an inviter. First name only, never an email. */
export function firstName(name: string | null | undefined): string {
  const first = (name ?? "").trim().split(/\s+/)[0];
  return first && !first.includes("@") ? first.slice(0, 40) : "A Gaian";
}

export async function isCurator(db: UpDb, user: UpSessionUser): Promise<boolean> {
  if (isAdminRole(user.role ?? null)) return true;
  const rows = await db.select({ userId: upCurators.userId }).from(upCurators).where(eq(upCurators.userId, user.id)).limit(1);
  return rows.length > 0;
}

export async function assertCurator(db: UpDb, user: UpSessionUser): Promise<void> {
  if (!(await isCurator(db, user))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Only United Planet curators can do this." });
  }
}

/** Is this person the accepted Steward of the Quest's own Council? */
export async function isQuestSteward(db: UpDb, userId: number, questSlug: string): Promise<boolean> {
  const rows = await db
    .select({ id: upCouncilMembers.id })
    .from(upCouncilMembers)
    .innerJoin(upCouncils, eq(upCouncils.id, upCouncilMembers.councilId))
    .where(
      and(
        // scopeKey equals the slug only for the whole Quest's Council, never a bioregional one.
        eq(upCouncils.scopeKey, questSlug),
        eq(upCouncilMembers.userId, userId),
        eq(upCouncilMembers.kind, "steward"),
        eq(upCouncilMembers.status, "accepted"),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** Curators look after every Council; a Steward looks after their own Quest's. */
export async function councilAccess(db: UpDb, user: UpSessionUser, questSlug: string): Promise<"curator" | "steward" | null> {
  if (await isCurator(db, user)) return "curator";
  return (await isQuestSteward(db, user.id, questSlug)) ? "steward" : null;
}

export function newCode(bytes: number): string {
  return randomBytes(bytes).toString("base64url");
}

/** Make sure the user has a passport row. Returns it. */
export async function ensurePassport(db: UpDb, userId: number) {
  const existing = await db.select().from(upPassports).where(eq(upPassports.userId, userId)).limit(1);
  if (existing[0]) return existing[0];
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await db.insert(upPassports).values({ userId, inviteCode: newCode(9) });
      break;
    } catch (err: any) {
      // Another request made it first, or (vanishingly rarely) the code collided.
      const again = await db.select().from(upPassports).where(eq(upPassports.userId, userId)).limit(1);
      if (again[0]) return again[0];
      if (attempt === 2) throw err;
    }
  }
  const rows = await db.select().from(upPassports).where(eq(upPassports.userId, userId)).limit(1);
  return rows[0];
}

/** A JSON column of strings. MariaDB hands JSON back as text, MySQL as a value. */
export function asStringArray(value: unknown): string[] {
  return asJsonArray(value).filter((v): v is string => typeof v === "string");
}

export function asJsonArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

// ── Private links (Council invitations, Partner letters) ─────────────────
// The same handling as offer status links (server/lib/offer-status.ts): 256
// random bits, stored only as a SHA-256, shown once, carried in the URL
// fragment so no server, proxy or Referer sees it, and read through POST.

/** 43 base64url characters: 256 bits. */
const PRIVATE_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function newPrivateLink(now: Date = new Date()): { token: string; tokenHash: string; tokenExpiresAt: Date } {
  const token = newCode(32);
  return { token, tokenHash: hashPrivateToken(token), tokenExpiresAt: new Date(now.getTime() + UP_PRIVATE_LINK_DAYS * 86_400_000) };
}

export function hashPrivateToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** The hash to look a token up by, or null when it can't be one. */
export function privateTokenHash(token: string): string | null {
  return PRIVATE_TOKEN_RE.test(token) ? hashPrivateToken(token) : null;
}

/** One answer for a wrong, unknown, used and expired link, so a guess learns nothing. */
export function linkNotOpen(): TRPCError {
  return new TRPCError({ code: "NOT_FOUND", message: "This link isn't open." });
}

/**
 * Take someone's names off the list of people standing, with who stood behind
 * them, and close and empty any invitation that grew from it and wasn't
 * accepted: nothing else links that invitation to them.
 */
export async function clearStanding(tx: UpDb | Parameters<Parameters<UpDb["transaction"]>[0]>[0], standingIds: readonly number[]): Promise<void> {
  if (standingIds.length === 0) return;
  const ids = [...standingIds];
  await tx.delete(upCouncilBacking).where(inArray(upCouncilBacking.standingId, ids));
  await tx
    .update(upCouncilMembers)
    .set({ status: "withdrawn", name: "", line: null, organisation: null, personalNote: null, tokenHash: null, tokenExpiresAt: null, standingId: null })
    .where(and(inArray(upCouncilMembers.standingId, ids), inArray(upCouncilMembers.status, ["invited", "declined", "withdrawn"])));
  await tx.delete(upCouncilStanding).where(inArray(upCouncilStanding.id, ids));
}
