/**
 * Signed email preference tokens + audience filter for community mail.
 *
 * HS256 via emailLinkSecret. New links use EMAIL_LINK_SECRET when set.
 * JWT_SECRET still verifies, so a footer already sent keeps working.
 * Prefs URLs do not require login. Investor mail does not use this module.
 */
import { signEmailLink, verifyEmailLink } from "./emailLinkSecret";
import {
  EMAIL_TOPIC_KEYS,
  isEmailTopicKey,
  MARKETING_PAUSE_DAYS,
  type EmailTopicKey,
} from "../../shared/emailPrefs";
import { emailsBlockingTopic, optedOut, ensurePrefsRow, getNewsletterSubscriberByEmail, getSubscribersForTopic, updateNewsletterPrefs } from "../db/newsletter";
import { ENV } from "../_core/env";

const PREFS_PURPOSE = "newsletter-prefs";
const PREFS_TTL_MS = 365 * 24 * 60 * 60 * 1000;

/**
 * `from` is when the link was signed. A letter that may be sent again gives a
 * fixed one, so the second try is the first one word for word and the mail
 * service answers for it as it did, or should have, the first time.
 */
export async function buildPrefsToken(email: string, from: Date = new Date()): Promise<string> {
  return signEmailLink({ email, purpose: PREFS_PURPOSE }, new Date(from.getTime() + PREFS_TTL_MS));
}

const LEGACY_UNSUB_PURPOSE = "newsletter-unsubscribe";

export async function verifyPrefsToken(token: string): Promise<string | null> {
  const payload = await verifyEmailLink(token);
  if (!payload) return null;
  const purpose = payload.purpose;
  const purposeOk = purpose === PREFS_PURPOSE || purpose === LEGACY_UNSUB_PURPOSE;
  if (!purposeOk || typeof payload.email !== "string") return null;
  return payload.email;
}

export function previewManagePreferencesUrl(opts?: { mute?: EmailTopicKey }): string {
  const url = new URL("/email-preferences", ENV.appUrl);
  if (opts?.mute) url.searchParams.set("mute", opts.mute);
  return url.toString();
}

export async function managePreferencesUrl(
  email: string,
  opts?: { mute?: EmailTopicKey; from?: Date },
): Promise<string> {
  const token = await buildPrefsToken(email, opts?.from);
  const url = new URL("/email-preferences", ENV.appUrl);
  url.searchParams.set("token", token);
  if (opts?.mute && isEmailTopicKey(opts.mute)) url.searchParams.set("mute", opts.mute);
  return url.toString();
}

/** Recipients for a tagged community blast. Investor mail does not use this. */
export async function audienceForTopic(topic: EmailTopicKey, opts?: { sources?: string[] }) {
  return getSubscribersForTopic(topic, opts);
}

/** Newsletter identities that muted, paused, or unsubscribed from this topic. */
export { emailsBlockingTopic, optedOut };

export type PublicPrefs = {
  email: string;
  isActive: boolean;
  pausedUntil: string | null;
  topics: Record<EmailTopicKey, boolean>;
};

/**
 * What someone gets who has no newsletter row: an accepted project's Season
 * letters. Until 2026-12-23 their "Manage email preferences" link answered
 * "invalid or has expired", so they had no way to stop them.
 */
const WITHOUT_A_ROW = { isActive: 1, marketingPausedUntil: null, prefSeasonal: 0, prefOpenAccess: 0, prefSeason2: 1, prefEvents: 0, notifyRecordings: 0 };

export async function loadPrefsForToken(token: string): Promise<PublicPrefs | null> {
  const email = await verifyPrefsToken(token);
  if (!email) return null;
  const sub = await getNewsletterSubscriberByEmail(email);
  // A sign-up nobody confirmed is no choice. Its page said "Community mail is
  // off" to a project whose letters were on their way.
  if (!sub || (sub.isActive === 0 && sub.updatedAt <= sub.createdAt)) return serializePrefs({ email, ...WITHOUT_A_ROW });
  return serializePrefs(sub);
}

/** Save a choice made through a signed link, and say what the person gets now. */
async function choose(email: string, patch: Parameters<typeof updateNewsletterPrefs>[1]): Promise<PublicPrefs | null> {
  await ensurePrefsRow(email);
  await updateNewsletterPrefs(email, patch);
  const sub = await getNewsletterSubscriberByEmail(email);
  return sub ? serializePrefs(sub) : null;
}

function serializePrefs(sub: {
  email: string;
  isActive: number;
  marketingPausedUntil: Date | null;
  prefSeasonal: number;
  prefOpenAccess: number;
  prefSeason2: number;
  prefEvents: number;
  notifyRecordings: number;
}): PublicPrefs {
  return {
    email: sub.email,
    isActive: sub.isActive === 1,
    pausedUntil: sub.marketingPausedUntil ? sub.marketingPausedUntil.toISOString() : null,
    topics: {
      seasonal: sub.prefSeasonal === 1,
      open_access: sub.prefOpenAccess === 1,
      season2: sub.prefSeason2 === 1,
      events: sub.prefEvents === 1,
      recordings: sub.notifyRecordings === 1,
    },
  };
}

export async function saveTopicPrefs(
  email: string,
  topics: Record<EmailTopicKey, boolean>,
): Promise<PublicPrefs | null> {
  return choose(email, {
    prefSeasonal: topics.seasonal ? 1 : 0,
    prefOpenAccess: topics.open_access ? 1 : 0,
    prefSeason2: topics.season2 ? 1 : 0,
    prefEvents: topics.events ? 1 : 0,
    notifyRecordings: topics.recordings ? 1 : 0,
  });
}

export async function muteTopic(email: string, topic: EmailTopicKey): Promise<PublicPrefs | null> {
  const patch: Parameters<typeof updateNewsletterPrefs>[1] = {};
  if (topic === "seasonal") patch.prefSeasonal = 0;
  if (topic === "open_access") patch.prefOpenAccess = 0;
  if (topic === "season2") patch.prefSeason2 = 0;
  if (topic === "events") patch.prefEvents = 0;
  if (topic === "recordings") patch.notifyRecordings = 0;
  return choose(email, patch);
}

export async function pauseCommunityMail(email: string, days: number): Promise<PublicPrefs | null> {
  const until = days > 0 ? new Date(Date.now() + days * 24 * 60 * 60 * 1000) : null;
  return choose(email, { marketingPausedUntil: until });
}

export async function unsubscribeAllCommunity(email: string): Promise<PublicPrefs | null> {
  return choose(email, { isActive: 0 });
}

export async function resubscribeCommunity(email: string): Promise<PublicPrefs | null> {
  return choose(email, { isActive: 1, marketingPausedUntil: null });
}

export const PREFS_TOPIC_KEYS = EMAIL_TOPIC_KEYS;
export const PREFS_PAUSE_DAYS = MARKETING_PAUSE_DAYS;
