/**
 * Village campaigns on the hub: link, pin, verify, refresh, show (ADR-87).
 *
 * A village on Village OS is the record for its own crowdpool campaign. When
 * its steward shares a campaign, the village publishes a signed document; this
 * module is the hub's whole side of that (share-contract sections 2 to 7):
 *
 *  - LINK (admin only). An admin pastes the campaign's address. The hub fetches
 *    the village's /.well-known/village.json, checks it is signed by the key it
 *    carries, and PINS instanceId, kid and the raw key with the link. Then it
 *    fetches the campaign document and refuses to link unless that verifies
 *    under the new pin. The links are the allow-list: the fetcher dials no
 *    origin an admin has not linked.
 *  - VERIFY against the PINNED key, never a key a document offers. The key is
 *    rebuilt from the pinned 32 bytes; a PEM in any document is never read.
 *  - READ with `readShareDoc` (shared/villageShare.ts), which refuses anything
 *    breaking the privacy rules, and keeps only the fields it knows.
 *  - REFRESH at most once per the village's refreshSeconds (900 at least), on a
 *    schedule and when a visitor opens a page that is due. A failed fetch keeps
 *    the last verified document, shown with its age. A changed key PAUSES the
 *    link until an admin accepts it. A withdrawn document ("stopped sharing")
 *    hides the campaign at once and drops its names, keeping the pin. A 404
 *    ("not shared, or the village's crowdpool module is off or in preview";
 *    the village gates its share routes on the module's lifecycle) hides it at
 *    once too, the same way; three 404s spread over at least 24 hours also
 *    tell an admin. A 5xx or a timeout is an outage: the last good copy stays,
 *    with its age.
 *
 * PRIVACY. The stored document is replaced whole on every good fetch, so a name
 * that leaves the village's document leaves the hub at the next fetch. Names
 * are never logged, never mailed, never in the gallery list, and reach a
 * browser only through `villageCampaignNames`, which a visitor asks for by
 * tapping. Logs and admin alerts carry the link id, origin and slug only.
 *
 * Pinned by server/village-share.test.ts.
 */
import { createPublicKey, verify as edVerify, type KeyObject } from "node:crypto";
import { and, asc, eq, ne, or, sql } from "drizzle-orm";
import { villageCampaignLinks } from "../../drizzle/schema";
import { getDb } from "../db";
import { logger } from "../_core/logger";
import {
  ID_MAX,
  SHARE_NOT_FOUND_HIDE_COUNT,
  SHARE_NOT_FOUND_HIDE_MS,
  SHOWING_STATES,
  TALLY_TIERS,
  parseCampaignAddress,
  readShareDoc,
  refreshIntervalMs,
  shareDocUrl,
  signingBody,
  villageJsonUrl,
  type LinkState,
  type ShareDocShared,
  type ShareNamed,
  type ShareProblem,
  type TallyTier,
} from "@shared/villageShare";
import type { LinkRefusalCode } from "@shared/villageShareCopy";
import { fetchVillageJson, type VillageFetchDeps, type VillageFetchFailure, type VillageFetchResult } from "./village-share-fetch";

const log = logger("village-share");

// ── Keys and signatures ─────────────────────────────────────────────────────

/** The fixed SPKI prefix for an ed25519 public key: 12 bytes, then the 32-byte key. */
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

/** The public key from its 32 raw bytes in base64url, or null for anything else. */
export function publicKeyFromRaw(base64url: string): KeyObject | null {
  if (typeof base64url !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(base64url)) return null;
  try {
    const raw = Buffer.from(base64url, "base64url");
    if (raw.length !== 32) return null;
    return createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, raw]), format: "der", type: "spki" });
  } catch {
    return null;
  }
}

export interface Pin {
  kid: string;
  publicKeyB64: string;
}

/**
 * Whether a signed document verifies under this pin. The proof must name the
 * pinned kid and ed25519; the signature is over `signingBody`, the village's
 * own canonical bytes. Never throws.
 */
export function verifiesUnderPin(signed: unknown, pin: Pin): boolean {
  if (!signed || typeof signed !== "object" || Array.isArray(signed)) return false;
  const proof = (signed as Record<string, any>).proof;
  if (!proof || typeof proof !== "object" || proof.alg !== "ed25519" || proof.kid !== pin.kid) return false;
  if (typeof proof.signature !== "string" || typeof proof.signedAt !== "string") return false;
  const key = publicKeyFromRaw(pin.publicKeyB64);
  if (!key) return false;
  try {
    return edVerify(null, Buffer.from(signingBody(signed as Record<string, unknown>), "utf8"), key, Buffer.from(proof.signature, "base64url"));
  } catch {
    return false;
  }
}

export type VillageKey = { ok: true; instanceId: string; kid: string; publicKeyB64: string } | { ok: false };

/**
 * A village's identity and key from its village.json. The document must be
 * signed by the key it carries: that proves its bytes are whole, not who the
 * village is. Identity comes from the pin, taken once, at link time.
 */
export function readVillageJson(raw: unknown): VillageKey {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false };
  const d = raw as Record<string, any>;
  const k = d.publicKey;
  if (typeof d.instanceId !== "string" || d.instanceId.length < 1 || d.instanceId.length > ID_MAX) return { ok: false };
  if (!k || typeof k !== "object" || k.alg !== "ed25519" || typeof k.kid !== "string" || k.kid.length < 1 || k.kid.length > ID_MAX) return { ok: false };
  if (!publicKeyFromRaw(k.publicKeyBase64url)) return { ok: false };
  const pin = { kid: k.kid, publicKeyB64: k.publicKeyBase64url as string };
  if (!verifiesUnderPin(d, pin)) return { ok: false };
  return { ok: true, instanceId: d.instanceId, ...pin };
}

// ── The link and what a refresh does to it ──────────────────────────────────

export interface LinkRow {
  id: number;
  origin: string;
  slug: string;
  instanceId: string;
  kid: string;
  publicKeyB64: string;
  pendingKid: string | null;
  pendingPublicKeyB64: string | null;
  state: LinkState;
  lastProblem: string | null;
  doc: string | null;
  docFetchedAt: Date | null;
  /** proof.signedAt of the newest document accepted, shared or withdrawn. */
  lastSignedAt: string | null;
  refreshSeconds: number;
  lastAttemptAt: Date | null;
  notFoundCount: number;
  firstNotFoundAt: Date | null;
}

export type LinkUpdate = Partial<Omit<LinkRow, "id" | "origin" | "slug">> & { lastAttemptAt: Date };

/** Why a link is not showing a fresh document, for the admin. */
export type LinkProblem = ShareProblem | VillageFetchFailure | "BAD_SIGNATURE" | "KEY_CHANGED" | "INSTANCE_CHANGED" | "OLDER_THAN_HELD" | "GONE_FOR_A_DAY" | `HTTP_${number}`;

export type RefreshEvent = "verified" | "withdrawn" | "key-changed" | "refused" | "unreachable" | "not-found" | "hidden-not-found";

export type FetchJson = (url: string) => Promise<VillageFetchResult>;

/** A link that has stopped showing stays stopped through failures: only a verified document brings it back. */
const isHidden = (s: LinkState) => s === "withdrawn" || s === "not-found";

function failed(link: LinkRow, now: Date, problem: LinkProblem, event: RefreshEvent, extra: Pick<LinkUpdate, "notFoundCount" | "firstNotFoundAt"> = {}): { update: LinkUpdate; event: RefreshEvent } {
  const state: LinkState = isHidden(link.state) ? link.state : event === "refused" ? "refused" : "unreachable";
  return { update: { ...extra, lastAttemptAt: now, state, lastProblem: problem }, event };
}

/**
 * What one refresh does to a link. Pure apart from the fetches it is handed,
 * so every outcome is testable without a network or a database.
 */
export async function decideRefresh(link: LinkRow, now: Date, fetchJson: FetchJson): Promise<{ update: LinkUpdate; event: RefreshEvent }> {
  const res = await fetchJson(shareDocUrl(link.origin, link.slug));

  if (res.kind === "status") {
    if (res.status === 404) {
      // Not shared, or the module is off or in preview: hide at once and drop
      // the names. Never read as withdrawn, and the pin stays, so the campaign
      // comes back on the next document that verifies.
      const count = link.notFoundCount + 1;
      const first = link.firstNotFoundAt ?? now;
      const goneADay = count >= SHARE_NOT_FOUND_HIDE_COUNT && now.getTime() - first.getTime() >= SHARE_NOT_FOUND_HIDE_MS;
      return {
        update: { lastAttemptAt: now, state: "not-found", lastProblem: goneADay ? "GONE_FOR_A_DAY" : "HTTP_404", doc: null, docFetchedAt: null, notFoundCount: count, firstNotFoundAt: first },
        event: goneADay ? "hidden-not-found" : "not-found",
      };
    }
    // A 503 is a village that cannot sign right now: an outage, never an unsigned document.
    return failed(link, now, `HTTP_${res.status}`, "unreachable");
  }
  if (res.kind === "failed") return failed(link, now, res.reason, "unreachable");

  const pin = { kid: link.kid, publicKeyB64: link.publicKeyB64 };
  if (!verifiesUnderPin(res.body, pin)) {
    // Forged, tampered, or signed by another key. Look at the village's key to
    // tell a rotation (or an impostor: they look the same from outside) from a
    // bad document. Either way nothing in this body is read.
    const vj = await fetchJson(villageJsonUrl(link.origin));
    const key = vj.kind === "json" ? readVillageJson(vj.body) : ({ ok: false } as const);
    if (key.ok && key.instanceId !== link.instanceId) return failed(link, now, "INSTANCE_CHANGED", "refused");
    if (key.ok && (key.kid !== link.kid || key.publicKeyB64 !== link.publicKeyB64)) {
      return { update: { lastAttemptAt: now, state: "paused-key-changed", lastProblem: "KEY_CHANGED", pendingKid: key.kid, pendingPublicKeyB64: key.publicKeyB64 }, event: "key-changed" };
    }
    return failed(link, now, "BAD_SIGNATURE", "refused");
  }

  const read = readShareDoc(res.body, { origin: link.origin, instanceId: link.instanceId, slug: link.slug });
  if (!read.ok) return failed(link, now, read.problem, "refused");
  // Never go back in time: a signed copy older than the newest one accepted is
  // refused, so a stale copy served again cannot bring back a withdrawn
  // campaign or a name the village has since removed. The same copy again
  // (the village caches for 5 minutes) is fine.
  const signedAt = signedAtOf(res.body);
  if (!signedAt || (link.lastSignedAt && Date.parse(signedAt) < Date.parse(link.lastSignedAt))) return failed(link, now, "OLDER_THAN_HELD", "refused");
  const reset = { notFoundCount: 0, firstNotFoundAt: null, lastProblem: null, pendingKid: null, pendingPublicKeyB64: null, lastSignedAt: signedAt };
  if (!read.doc.shared) {
    // Switched off: hide at once and drop every name held for it.
    return { update: { lastAttemptAt: now, state: "withdrawn", doc: null, docFetchedAt: null, ...reset }, event: "withdrawn" };
  }
  return {
    update: { lastAttemptAt: now, state: "ok", doc: JSON.stringify(read.doc), docFetchedAt: now, refreshSeconds: Math.round(refreshIntervalMs(read.doc.refreshSeconds) / 1000), ...reset },
    event: "verified",
  };
}

/** The proof's signedAt, when it is a real time. Only read after the signature verified. */
function signedAtOf(signed: unknown): string | null {
  const at = (signed as { proof?: { signedAt?: unknown } })?.proof?.signedAt;
  return typeof at === "string" && at.length <= 40 && Number.isFinite(Date.parse(at)) ? at : null;
}

/** Whether a link is due a fetch. A paused link waits for an admin. */
export function isDue(link: Pick<LinkRow, "state" | "lastAttemptAt" | "refreshSeconds">, now: Date): boolean {
  if (link.state === "paused-key-changed") return false;
  if (!link.lastAttemptAt) return true;
  return now.getTime() - link.lastAttemptAt.getTime() >= refreshIntervalMs(link.refreshSeconds);
}

// ── Database ────────────────────────────────────────────────────────────────

const ALERT_EVENTS: readonly RefreshEvent[] = ["key-changed", "refused", "hidden-not-found"];

async function loadLink(id: number): Promise<LinkRow | null> {
  const db = await getDb();
  if (!db) return null;
  const [row] = await db.select().from(villageCampaignLinks).where(eq(villageCampaignLinks.id, id)).limit(1);
  return (row as LinkRow | undefined) ?? null;
}

const inFlight = new Map<number, Promise<RefreshEvent | null>>();

/**
 * A database error with nothing of the document in it. drizzle's query error
 * carries the query's values in its message, and a link's values include the
 * stored document with its co-founders' names, so one logged as is would put
 * those names in the logs (security review, 2026-12-22). Only the driver's
 * error code survives.
 */
export function storeFailure(what: string, e: unknown): Error {
  const err = e as { code?: unknown; cause?: { code?: unknown } } | null;
  const code = err?.cause?.code ?? err?.code;
  return new Error(`${what}: the database refused the write (${typeof code === "string" ? code : "no code"})`);
}

/**
 * Refresh one link now and store the outcome. One refresh per link at a time:
 * a second caller waits for the first. Alerts an admin when a link newly needs
 * one (a changed key, a refused document, a campaign gone for a day).
 */
export function refreshLink(id: number, deps: VillageFetchDeps = {}, now: Date = new Date()): Promise<RefreshEvent | null> {
  const running = inFlight.get(id);
  if (running) return running;
  const job = (async () => {
    const link = await loadLink(id);
    if (!link) return null;
    const { update, event } = await decideRefresh(link, now, (url) => fetchVillageJson(url, link.origin, deps));
    const db = await getDb();
    if (!db) return null;
    try {
      await db.update(villageCampaignLinks).set(update).where(eq(villageCampaignLinks.id, id));
    } catch (e) {
      throw storeFailure(`link ${id}`, e);
    }
    if (event !== "verified") log.info(`link ${id}: ${event} (${update.lastProblem ?? "no problem"})`);
    // Alert once per new problem: a link already hidden for a 404 still alerts when it has been gone a day.
    if (ALERT_EVENTS.includes(event) && (link.state !== update.state || link.lastProblem !== update.lastProblem)) {
      try {
        const { notifyOwner } = await import("../_core/notification");
        await notifyOwner({
          title: `A village campaign needs a look: ${link.origin}`,
          content: `The village campaign link ${id} (${link.origin}, ${link.slug}) is now "${update.state}" (${update.lastProblem}). Open Admin, Crowdpooling, Village campaigns.`,
        });
      } catch (e) {
        log.error(`link ${id}: alert not sent`, e);
      }
    }
    return event;
  })().finally(() => inFlight.delete(id));
  inFlight.set(id, job);
  return job;
}

/** Start a refresh for a link a visitor opened, if it is due. Never waits, never throws. */
export function refreshIfDue(link: LinkRow, now: Date = new Date()): void {
  if (!isDue(link, now)) return;
  refreshLink(link.id).catch((e) => log.error(`link ${link.id}: refresh failed`, e));
}

/** The scheduled sweep: every link that is due, one at a time, at most `limit`. */
export async function refreshDueLinks(now: Date = new Date(), limit = 50): Promise<{ checked: number; events: Partial<Record<RefreshEvent, number>> }> {
  const db = await getDb();
  if (!db) return { checked: 0, events: {} };
  const rows = (await db
    .select()
    .from(villageCampaignLinks)
    .where(ne(villageCampaignLinks.state, "paused-key-changed"))
    .orderBy(asc(villageCampaignLinks.lastAttemptAt))
    .limit(limit * 4)) as LinkRow[];
  const events: Partial<Record<RefreshEvent, number>> = {};
  let checked = 0;
  for (const row of rows) {
    if (checked >= limit) break;
    if (!isDue(row, now)) continue;
    checked++;
    const ev = await refreshLink(row.id, {}, now).catch(() => null);
    if (ev) events[ev] = (events[ev] ?? 0) + 1;
  }
  return { checked, events };
}

// ── Linking, and the admin's other actions ──────────────────────────────────

/** Why a link was refused. The admin's words for each are LINK_REFUSAL_WORDS (shared/villageShareCopy.ts). */
export type LinkRefusal = LinkRefusalCode;

export type LinkAttempt = { ok: true; id: number } | { ok: false; refusal: LinkRefusal; problem?: ShareProblem };

/**
 * Link a village campaign from the address an admin pasted. Nothing is stored
 * unless the village's key is readable and signed, and the campaign document
 * verifies under it and passes every privacy rule.
 */
export async function linkVillageCampaign(address: string, linkedBy: number, deps: VillageFetchDeps = {}, now: Date = new Date()): Promise<LinkAttempt> {
  const parsed = parseCampaignAddress(address);
  if (!parsed.ok) return { ok: false, refusal: parsed.reason };
  const { origin, slug } = parsed;
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [existing] = await db.select({ id: villageCampaignLinks.id }).from(villageCampaignLinks).where(and(eq(villageCampaignLinks.origin, origin), eq(villageCampaignLinks.slug, slug))).limit(1);
  if (existing) return { ok: false, refusal: "already-linked" };

  const prepared = await prepareLink(origin, slug, (url) => fetchVillageJson(url, origin, deps));
  if (!prepared.ok) return prepared;
  const { key, doc, signedAt } = prepared;
  try {
    const [res] = await db.insert(villageCampaignLinks).values({
      origin,
      slug,
      instanceId: key.instanceId,
      kid: key.kid,
      publicKeyB64: key.publicKeyB64,
      state: "ok",
      doc: JSON.stringify(doc),
      docFetchedAt: now,
      lastSignedAt: signedAt,
      refreshSeconds: Math.round(refreshIntervalMs(doc.refreshSeconds) / 1000),
      lastAttemptAt: now,
      linkedBy,
    });
    return { ok: true, id: Number((res as any).insertId) };
  } catch (e: any) {
    if (e?.code === "ER_DUP_ENTRY" || e?.cause?.code === "ER_DUP_ENTRY") return { ok: false, refusal: "already-linked" };
    throw storeFailure(`linking ${origin} ${slug}`, e);
  }
}

/** The fetch-and-verify half of linking, apart from the database, so it can be tested alone. */
export async function prepareLink(
  origin: string,
  slug: string,
  fetchJson: FetchJson,
): Promise<{ ok: true; key: Extract<VillageKey, { ok: true }>; doc: ShareDocShared; signedAt: string | null } | { ok: false; refusal: LinkRefusal; problem?: ShareProblem }> {
  const vj = await fetchJson(villageJsonUrl(origin));
  if (vj.kind === "status" && vj.status === 503) return { ok: false, refusal: "village-cannot-sign" };
  if (vj.kind !== "json") return { ok: false, refusal: "village-unreachable" };
  const key = readVillageJson(vj.body);
  if (!key.ok) return { ok: false, refusal: "village-key-unreadable" };

  const share = await fetchJson(shareDocUrl(origin, slug));
  if (share.kind === "status" && share.status === 404) return { ok: false, refusal: "campaign-not-shared" };
  if (share.kind === "status" && share.status === 503) return { ok: false, refusal: "village-cannot-sign" };
  if (share.kind !== "json") return { ok: false, refusal: "village-unreachable" };
  if (!verifiesUnderPin(share.body, key)) return { ok: false, refusal: "bad-signature" };
  const read = readShareDoc(share.body, { origin, instanceId: key.instanceId, slug });
  if (!read.ok) return { ok: false, refusal: "document-refused", problem: read.problem };
  if (!read.doc.shared) return { ok: false, refusal: "campaign-not-shared" };
  return { ok: true, key, doc: read.doc, signedAt: signedAtOf(share.body) };
}

/** Accept the key a paused link found, then fetch at once under it. */
export async function acceptNewKey(id: number, deps: VillageFetchDeps = {}): Promise<{ ok: boolean; event?: RefreshEvent | null }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const link = await loadLink(id);
  if (!link || link.state !== "paused-key-changed" || !link.pendingKid || !link.pendingPublicKeyB64) return { ok: false };
  await db
    .update(villageCampaignLinks)
    .set({ kid: link.pendingKid, publicKeyB64: link.pendingPublicKeyB64, pendingKid: null, pendingPublicKeyB64: null, state: "unreachable", lastProblem: null, lastAttemptAt: null })
    .where(and(eq(villageCampaignLinks.id, id), eq(villageCampaignLinks.state, "paused-key-changed")));
  const event = await refreshLink(id, deps);
  return { ok: true, event };
}

/** Remove a link and everything held for it. */
export async function unlinkVillageCampaign(id: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.delete(villageCampaignLinks).where(eq(villageCampaignLinks.id, id));
}

// ── What the public reads ───────────────────────────────────────────────────

/** A link's stored document, read again on the way out: nothing unverified-looking ever renders. */
function storedDoc(link: LinkRow): ShareDocShared | null {
  if (!link.doc || !SHOWING_STATES.includes(link.state)) return null;
  try {
    const read = readShareDoc(JSON.parse(link.doc), { origin: link.origin, instanceId: link.instanceId, slug: link.slug });
    return read.ok && read.doc.shared ? read.doc : null;
  } catch {
    return null;
  }
}

/** Whether what shows is older than it should be: a failed or paused refresh, or two intervals gone by. */
function isStale(link: LinkRow, now: Date): boolean {
  if (link.state !== "ok" || !link.docFetchedAt) return true;
  return now.getTime() - link.docFetchedAt.getTime() > 2 * refreshIntervalMs(link.refreshSeconds);
}

export interface VillageCampaignCard {
  id: number;
  villageName: string;
  originHost: string;
  title: string;
  summary: string;
  mode: ShareDocShared["campaign"]["mode"];
  status: ShareDocShared["campaign"]["status"];
  closesOn: string | null;
  /** Public tallies as counts only: no money on the card, no names anywhere in the list. */
  tiers: Array<{ tier: TallyTier; offers: number; places: number | null }>;
  places: number;
  asOf: string;
  stale: boolean;
}

export interface VillageCampaignView {
  id: number;
  doc: Omit<ShareDocShared, "cofounders"> & { cofounders: { confirmed: number | null; namedCount: number } };
  asOf: string;
  stale: boolean;
}

export function toCard(link: LinkRow, now: Date = new Date()): VillageCampaignCard | null {
  const doc = storedDoc(link);
  if (!doc || !link.docFetchedAt) return null;
  return {
    id: link.id,
    villageName: doc.village.name,
    originHost: new URL(doc.village.origin).host,
    title: doc.campaign.title,
    summary: doc.campaign.summary,
    mode: doc.campaign.mode,
    status: doc.campaign.status,
    closesOn: doc.campaign.closesOn,
    tiers: TALLY_TIERS.flatMap((tier) => {
      const t = doc.tally[tier];
      return t ? [{ tier, offers: t.offers, places: t.places }] : [];
    }),
    places: doc.targets.places,
    asOf: link.docFetchedAt.toISOString(),
    stale: isStale(link, now),
  };
}

export function toView(link: LinkRow, now: Date = new Date()): VillageCampaignView | null {
  const doc = storedDoc(link);
  if (!doc || !link.docFetchedAt) return null;
  const { cofounders, ...rest } = doc;
  return { id: link.id, doc: { ...rest, cofounders: { confirmed: cofounders.confirmed, namedCount: cofounders.named.length } }, asOf: link.docFetchedAt.toISOString(), stale: isStale(link, now) };
}

async function showingLinks(): Promise<LinkRow[]> {
  const db = await getDb();
  if (!db) return [];
  return (await db
    .select()
    .from(villageCampaignLinks)
    .where(and(sql`${villageCampaignLinks.doc} IS NOT NULL`, or(eq(villageCampaignLinks.state, "ok"), eq(villageCampaignLinks.state, "paused-key-changed"), eq(villageCampaignLinks.state, "unreachable"), eq(villageCampaignLinks.state, "refused"))))
    .orderBy(asc(villageCampaignLinks.id))) as LinkRow[];
}

/** The gallery's village cards. Never names, never money. */
export async function listVillageCampaigns(now: Date = new Date()): Promise<VillageCampaignCard[]> {
  return (await showingLinks()).map((l) => toCard(l, now)).filter((c): c is VillageCampaignCard => c !== null);
}

/** One village campaign for its page, without names; starts a refresh when one is due. */
export async function getVillageCampaign(id: number, now: Date = new Date()): Promise<VillageCampaignView | null> {
  const link = await loadLink(id);
  if (!link) return null;
  refreshIfDue(link, now);
  return toView(link, now);
}

/** The co-founders who chose to be named, for a visitor who tapped to see them. */
export async function villageCampaignNames(id: number): Promise<ShareNamed[]> {
  const link = await loadLink(id);
  if (!link) return [];
  return storedDoc(link)?.cofounders.named ?? [];
}

/** Every link with its state, for Admin. No names, no document body. */
export async function adminListLinks(now: Date = new Date()) {
  const db = await getDb();
  if (!db) return [];
  const rows = (await db.select().from(villageCampaignLinks).orderBy(asc(villageCampaignLinks.id))) as Array<LinkRow & { linkedAt: Date }>;
  return rows.map((l) => {
    const doc = storedDoc(l);
    return {
      id: l.id,
      origin: l.origin,
      slug: l.slug,
      title: doc?.campaign.title ?? null,
      villageName: doc?.village.name ?? null,
      state: l.state,
      lastProblem: l.lastProblem,
      kid: l.kid,
      pendingKid: l.pendingKid,
      docFetchedAt: l.docFetchedAt ? l.docFetchedAt.toISOString() : null,
      lastAttemptAt: l.lastAttemptAt ? l.lastAttemptAt.toISOString() : null,
      linkedAt: l.linkedAt ? new Date(l.linkedAt).toISOString() : null,
      stale: doc ? isStale(l, now) : false,
    };
  });
}
