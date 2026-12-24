/**
 * Email Service using Resend
 * Provides direct email sending functionality with tracking and branded templates
 * Domain: regencivics.earth (verified)
 */

import { Resend } from 'resend';
import { logger } from './logger';
import { addressRefused } from '../lib/emailAttempt';
import { signTrackedUrl, writeEmailAttempt, type EmailAttemptStatus } from '../emailTracking';
import { COOP } from '../../shared/fund';
import { decodeBasicEntities, textForEmail, textForSubject } from '../../shared/htmlText';
import { configuredPublicBaseUrl, rewriteLegacySiteUrls } from '../../shared/siteContext';
import {
  EMAIL_BANNER_BG,
  EMAIL_BODY_TEXT,
  EMAIL_HEADER_TEXT,
  EMAIL_MUTED_TEXT,
  emailBannerHtml,
  emailColorSchemeHead,
} from '../../shared/emailChrome';
import {
  WHATSAPP_COMMUNITY_URL,
  DISCORD_INVITE_URL,
  YOUTUBE_CHANNEL_URL,
  HYLO_SEEDS_URL,
  HOLOS_REGEN_CIVICS_URL,
} from '../../shared/communityLinks';

const log = logger('email');

// Lazy Resend client initialization, avoids crashing at module load when key is missing
let _resend: Resend | null = null;
function getResend(): Resend {
  if (!_resend) {
    // Use empty string as fallback so the constructor doesn't crash in test environments
    // where the module is mocked. In production, RESEND_API_KEY must be set for emails to work.
    _resend = new Resend(process.env.RESEND_API_KEY || '');
  }
  return _resend;
}

// Verified sender email
const SENDER_EMAIL = 'ReGen Civics <team@regencivics.earth>';
const SENDER_NOREPLY = 'ReGen Civics <noreply@regencivics.earth>';

/**
 * Public base URL for links in outbound mail.
 * Reads APP_BASE_URL, then APP_URL, then VITE_APP_URL, at call time.
 * regencivics.com and www.regencivics.com are rewritten to https://regencivics.earth
 * so a stale Railway value cannot put the old domain in member mail.
 */
export function getAppBaseUrl(): string {
  return configuredPublicBaseUrl({
    appBaseUrl: process.env.APP_BASE_URL,
    appUrl: process.env.APP_URL,
    viteAppUrl: process.env.VITE_APP_URL,
  });
}

/**
 * Normalized once at process start for callers that interpolate APP_BASE_URL.
 * Prefer getAppBaseUrl() when building a link so a test (or a late env load)
 * sees the current value. Both paths rewrite the retired domain.
 */
export const APP_BASE_URL = getAppBaseUrl();

/**
 * Prepend the public base to a relative path.
 * Absolute URLs are returned unchanged, except retired-domain links, which
 * are rewritten to https://regencivics.earth.
 */
export function toAbsoluteUrl(path: string, utmParams?: { campaign?: string; medium?: string }): string {
  if (path.startsWith('http://') || path.startsWith('https://')) return rewriteLegacySiteUrls(path);
  const base = getAppBaseUrl().replace(/\/$/, '');
  const url = new URL(path, base);
  url.searchParams.set('utm_source', 'email');
  url.searchParams.set('utm_medium', utmParams?.medium ?? 'transactional');
  if (utmParams?.campaign) url.searchParams.set('utm_campaign', utmParams.campaign);
  return url.toString();
}

export interface SendEmailParams {
  to: string | string[];
  subject: string;
  html: string;
  from?: string;
  /**
   * @deprecated Reply-To is intentionally never set. We don't accept email
   * replies; recipients are routed through the Connect form on the site.
   * Kept on the type only so older call sites compile during cleanup; new
   * code should not pass this. Will be removed once all call sites stop
   * setting it.
   */
  replyTo?: string;
  // Tracking metadata
  template?: string;
  inquiryType?: string;
  inquiryId?: number;
  recipientName?: string;
  // Email log ID for tracking (if pre-created)
  emailLogId?: number;
  /**
   * Announcement and one-pager HTML already include forest chrome.
   * Skip the generic branded wrap so the letter header is not doubled.
   */
  skipBrandedWrap?: boolean;
  /**
   * 'auth' (sign-in links) draws on its own hourly budget, so campaign
   * notices and list mail can never use up the shared 50-an-hour cap and
   * leave people unable to sign in. 'series' (a letter to everyone in a live
   * series) has one too, so sign-up confirmations and session reminders still
   * go out while it does. See checkRateLimits.
   */
  budget?: EmailBudget;
  /**
   * The provider sends a letter with this key once in 24 hours, however often
   * we ask. For a letter that may be tried again after an answer that never came.
   */
  idempotencyKey?: string;
}

export type EmailBudget = 'auth' | 'series';

/**
 * Generate branded email header
 */
function getEmailHeader(): string {
  return emailBannerHtml("An Infinite Game for the ReGenerative Renaissance");
}

/**
 * Generate branded email footer with social links and no-reply notice
 */
function getEmailFooter(): string {
  return `
    <div class="rc-card" style="background: #f4f7f4; padding: 25px 20px; margin-top: 30px; border-radius: 0 0 8px 8px; border-top: 3px solid ${EMAIL_BANNER_BG};">
      <div style="text-align: center; margin-bottom: 20px;">
        <p class="rc-heading" style="color: ${EMAIL_BODY_TEXT}; font-size: 14px; font-weight: bold; margin: 0 0 10px 0;">Connect With Us</p>
        <div style="margin: 15px 0;">
          <a href="${HYLO_SEEDS_URL}" style="display: inline-block; margin: 0 8px; color: ${EMAIL_BODY_TEXT}; text-decoration: none; font-size: 14px; font-weight: bold;">
            Hylo
          </a>
          <a href="${HOLOS_REGEN_CIVICS_URL}" style="display: inline-block; margin: 0 8px; color: ${EMAIL_BODY_TEXT}; text-decoration: none; font-size: 14px; font-weight: bold;">
            Holos
          </a>
          <a href="${WHATSAPP_COMMUNITY_URL}" style="display: inline-block; margin: 0 8px; color: ${EMAIL_BODY_TEXT}; text-decoration: none; font-size: 14px; font-weight: bold;">
            WhatsApp
          </a>
          <a href="${DISCORD_INVITE_URL}" style="display: inline-block; margin: 0 8px; color: ${EMAIL_BODY_TEXT}; text-decoration: none; font-size: 14px; font-weight: bold;">
            Discord
          </a>
          <a href="${YOUTUBE_CHANNEL_URL}" style="display: inline-block; margin: 0 8px; color: ${EMAIL_BODY_TEXT}; text-decoration: none; font-size: 14px; font-weight: bold;">
            YouTube
          </a>
        </div>
      </div>
      
      <div class="rc-card" style="background: #ffffff; padding: 15px; border-radius: 6px; margin-bottom: 15px;">
        <p class="rc-heading" style="color: ${EMAIL_BODY_TEXT}; font-size: 13px; margin: 0 0 10px 0; text-align: center;">
          <strong>Questions or want to engage?</strong>
        </p>
        <p class="rc-text" style="color: ${EMAIL_BODY_TEXT}; font-size: 13px; margin: 0 0 10px 0; text-align: center;">
          We don't respond to emails directly. To reach us, fill out the
          short form on our Connect page and we'll route it to the right
          person.
        </p>
        <p style="text-align: center; margin: 0;">
          <a class="rc-button" href="https://regencivics.earth/connect?path=something_else" style="display: inline-block; background: ${EMAIL_BANNER_BG}; color: ${EMAIL_HEADER_TEXT}; text-decoration: none; padding: 10px 20px; border-radius: 6px; font-size: 13px; font-weight: bold;">
            Open the Connect form
          </a>
        </p>
        <p class="rc-text" style="color: ${EMAIL_BODY_TEXT}; font-size: 12px; margin: 12px 0 0 0; text-align: center;">
          We also gather on
          <a href="${HYLO_SEEDS_URL}" style="color: ${EMAIL_BODY_TEXT};">Hylo</a>,
          <a href="${HOLOS_REGEN_CIVICS_URL}" style="color: ${EMAIL_BODY_TEXT};">Holos</a>,
          <a href="${WHATSAPP_COMMUNITY_URL}" style="color: ${EMAIL_BODY_TEXT};">WhatsApp</a>
          and
          <a href="${DISCORD_INVITE_URL}" style="color: ${EMAIL_BODY_TEXT};">Discord</a>.
        </p>
      </div>
      
      <div style="text-align: center; border-top: 1px solid #d5ddd6; padding-top: 15px;">
        <p class="rc-text" style="color: ${EMAIL_BODY_TEXT}; font-size: 12px; margin: 0;">
          <a href="https://regencivics.earth" style="color: ${EMAIL_BODY_TEXT};">regencivics.earth</a>
        </p>
        <p class="rc-muted" style="color: ${EMAIL_MUTED_TEXT}; font-size: 11px; margin: 10px 0 0 0;">
          This is an automated message. Please do not reply to this email.
        </p>
      </div>
    </div>
  `;
}

/**
 * Wrap email content with branded template
 */
function wrapWithBrandedTemplate(content: string): string {
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      ${emailColorSchemeHead()}
      <title>ReGen Civics</title>
    </head>
    <body class="rc-page" style="margin: 0; padding: 0; background-color: #f5f5f5; font-family: Arial, sans-serif;">
      <div class="rc-card" style="max-width: 600px; margin: 20px auto; background: #ffffff; border-radius: 8px;">
        ${getEmailHeader()}
        <div class="rc-text" style="padding: 30px 25px; color: ${EMAIL_BODY_TEXT};">
          ${content}
        </div>
        ${getEmailFooter()}
      </div>
    </body>
    </html>
  `;
}

/**
 * Add tracking pixel to email HTML
 */
function addTrackingPixel(html: string, emailLogId?: number): string {
  if (!emailLogId) return html;
  
  const trackingPixelUrl = `${getAppBaseUrl()}/api/track/open/${emailLogId}`;
  return html + `<img src="${trackingPixelUrl}" width="1" height="1" style="display:none;" alt="" />`;
}

/**
 * A private offer status link (`/offer#<token>`, server/lib/offer-status.ts).
 * Its token lives in the fragment so no server ever sees it; the click
 * wrapper below would copy it into a query string (and the click log), so
 * these links are never wrapped.
 */
export function isPrivateOfferLink(url: string): boolean {
  return /\/offer#/.test(url);
}

/**
 * Wrap links with click tracking
 */
export function wrapLinksWithTracking(html: string, emailLogId?: number): string {
  if (!emailLogId) return html;

  // Replace href links with tracked versions (except mailto and tel links).
  // Each link is HMAC-signed so the click endpoint can verify the destination
  // was stamped by us (open-redirect guard, see server/emailTracking.ts).
  return html.replace(
    /href="(https?:\/\/[^"]+)"/g,
    (match, url) => {
      const destination = rewriteLegacySiteUrls(url);
      if (isPrivateOfferLink(destination)) return match;
      const sig = signTrackedUrl(emailLogId, destination);
      const sigParam = sig ? `&sig=${sig}` : "";
      const trackedUrl = `${getAppBaseUrl()}/api/track/click/${emailLogId}?url=${encodeURIComponent(destination)}${sigParam}`;
      return `href="${trackedUrl}"`;
    }
  );
}

// ── Email Rate Limiter ────────────────────────────────────────────────────────
// Two-layer protection against accidental spam:
//
//  1. STARTUP BURST BLOCK: For the first 120s after the process starts, max 5
//     total recipients. Catches the "digest fires on restart" class of bug even
//     if the digest job's own guard fails. Configurable via STARTUP_EMAIL_LIMIT.
//
//  2. ROLLING HOURLY RATE LIMIT: Sliding 1-hour window. Default 50 recipients/hr.
//     Set EMAIL_RATE_LIMIT_PER_HOUR to override. Use a high value (e.g. 500) to
//     effectively disable it for bulk sends you've consciously triggered.
//
//  3. SIGN-IN BUDGET: sign-in links (budget: 'auth') skip both guards above
//     and count against their own rolling hour instead (default 200 recipients,
//     AUTH_EMAIL_RATE_LIMIT_PER_HOUR). Anything that fans out (campaign
//     notices, digests, Outbound) can then never lock people out of signing
//     in. The request route has its own per-IP limit (100 in ten minutes).
//
//  4. SERIES BUDGET: a letter to everyone in a live series (budget: 'series')
//     works the same way, 200 recipients an hour. One of 117 used up the shared
//     hour on both servers, and a newcomer's confirmation and a reminder half an
//     hour before a session were never sent (found in review, 2026-12-23).
//
// These are in-memory and reset on restart. They supplement EMAIL_HOLD, not replace it.
// ─────────────────────────────────────────────────────────────────────────────

const SERVER_START_TIME = Date.now();
const STARTUP_WINDOW_MS = 120_000; // 2 minutes
const STARTUP_LIMIT = parseInt(process.env.STARTUP_EMAIL_LIMIT ?? "5", 10);
let startupEmailCount = 0;
/** Test override. null follows the real clock. */
let startupWindowOverride: boolean | null = null;

function inStartupWindow(now: number): boolean {
  if (startupWindowOverride !== null) return startupWindowOverride;
  return now - SERVER_START_TIME < STARTUP_WINDOW_MS;
}

/** True while the boot burst guard is still eating recipients. */
export function startupEmailGuardActive(now = Date.now()): boolean {
  return inStartupWindow(now);
}

/** Milliseconds until the boot burst guard lifts. Zero when it is already open. */
export function msUntilStartupEmailGuardEnds(now = Date.now()): number {
  if (startupWindowOverride === false) return 0;
  if (startupWindowOverride === true) return STARTUP_WINDOW_MS;
  return Math.max(0, STARTUP_WINDOW_MS - (now - SERVER_START_TIME));
}

const HOUR_MS = 60 * 60 * 1000;
const HOURLY_LIMIT = parseInt(process.env.EMAIL_RATE_LIMIT_PER_HOUR ?? "50", 10);
// Sliding window: timestamps of each recipient send in the last hour
const sendTimestamps: number[] = [];
const OWN_HOURS: Record<EmailBudget, { limit: number; sent: number[]; over: (sent: number, limit: number) => string }> = {
  auth: {
    limit: parseInt(process.env.AUTH_EMAIL_RATE_LIMIT_PER_HOUR ?? "200", 10),
    sent: [],
    over: (sent, limit) => `AUTH_HOURLY_RATE_LIMIT, ${sent} sign-in emails already sent this hour (limit ${limit}). Set AUTH_EMAIL_RATE_LIMIT_PER_HOUR to raise this.`,
  },
  series: {
    limit: 200,
    sent: [],
    over: (sent, limit) => `SERIES_HOURLY_RATE_LIMIT, ${sent} letters to a live series already sent this hour (limit ${limit}). The rest follow in the next hour.`,
  },
};

function checkRateLimits(recipientCount: number, subject: string, budget?: EmailBudget): { blocked: boolean; reason: string } {
  const now = Date.now();

  if (budget) {
    const { limit, sent, over } = OWN_HOURS[budget];
    while (sent.length > 0 && sent[0] < now - HOUR_MS) sent.shift();
    return sent.length + recipientCount > limit ? { blocked: true, reason: over(sent.length, limit) } : { blocked: false, reason: "" };
  }

  // ── Guard 1: startup burst ──
  const ageMs = now - SERVER_START_TIME;
  if (inStartupWindow(now)) {
    if (startupEmailCount + recipientCount > STARTUP_LIMIT) {
      return {
        blocked: true,
        reason: `STARTUP_BURST_BLOCK, ${startupEmailCount + recipientCount} recipients would exceed the ${STARTUP_LIMIT}-recipient startup limit (${Math.round(ageMs / 1000)}s since start). Set STARTUP_EMAIL_LIMIT env var to raise this. Subject: "${subject}"`,
      };
    }
  }

  // ── Guard 2: rolling hourly window ──
  const windowStart = now - HOUR_MS;
  // Purge timestamps older than 1 hour
  while (sendTimestamps.length > 0 && sendTimestamps[0] < windowStart) sendTimestamps.shift();
  const sentThisHour = sendTimestamps.length;
  if (sentThisHour + recipientCount > HOURLY_LIMIT) {
    return {
      blocked: true,
      reason: `HOURLY_RATE_LIMIT, ${sentThisHour} already sent this hour, ${recipientCount} more would exceed the ${HOURLY_LIMIT}-recipient/hr limit. Set EMAIL_RATE_LIMIT_PER_HOUR env var to raise this. Subject: "${subject}"`,
    };
  }

  return { blocked: false, reason: "" };
}

function recordSend(recipientCount: number, budget?: EmailBudget): void {
  const now = Date.now();
  if (budget) {
    for (let i = 0; i < recipientCount; i++) OWN_HOURS[budget].sent.push(now);
    return;
  }
  const ageMs = now - SERVER_START_TIME;
  if (inStartupWindow(now)) startupEmailCount += recipientCount;
  for (let i = 0; i < recipientCount; i++) sendTimestamps.push(now);
}

/** Test hook for the in-memory limiter (server/campaign-notification-prefs.test.ts). */
export const __emailRateLimitsForTests = {
  check: checkRateLimits,
  record: recordSend,
  reset() {
    startupEmailCount = 0;
    sendTimestamps.length = 0;
    for (const own of Object.values(OWN_HOURS)) own.sent.length = 0;
    startupWindowOverride = null;
  },
  setStartupWindow(active: boolean | null) {
    startupWindowOverride = active;
  },
  counts() {
    return { startup: startupEmailCount, hour: sendTimestamps.length, auth: OWN_HOURS.auth.sent.length, series: OWN_HOURS.series.sent.length };
  },
};

export type EmailSendStatus = "sent" | "held" | "rate_limited" | "provider_error";

function attemptRecipients(params: SendEmailParams): Array<{ email: string; name?: string }> {
  const list = (Array.isArray(params.to) ? params.to : [params.to]).map((email) => String(email).trim()).filter(Boolean);
  return list.map((email) => ({
    email,
    name: list.length === 1 ? params.recipientName : undefined,
  }));
}

function isProviderRateLimit(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const row = error as { statusCode?: number; name?: string; message?: string };
  if (row.statusCode === 429) return true;
  const msg = `${row.name ?? ""} ${row.message ?? ""}`.toLowerCase();
  return msg.includes("too many requests") || msg.includes("rate limit");
}

function logAttempt(status: EmailSendStatus, template: string | undefined, recipientCount: number, budget?: EmailBudget): void {
  const payload = { template: template ?? null, recipientCount, status, budget: budget ?? "shared" };
  if (status === "sent") log.info("email attempt", payload);
  else log.warn("email attempt", payload);
}

/**
 * Send an email using Resend with tracking.
 * Always returns a status. id is null unless Resend accepted the letter.
 * Hold, rate limit, and provider errors do not throw, and they do not count
 * against the hourly cap. Every attempt is written to email_logs.
 * addressRefused is set when the provider will never take the address itself.
 */
export async function sendEmail(params: SendEmailParams): Promise<{ id: string | null; status: EmailSendStatus; addressRefused?: boolean; trackingData?: any }> {
  const recipients = attemptRecipients(params);
  const recipientCount = recipients.length;
  const existingIds = params.emailLogId ? [params.emailLogId] : [];
  let logIds = existingIds;

  const record = async (status: EmailAttemptStatus, reason?: string, resendEmailId?: string) => {
    try {
      const ids = await writeEmailAttempt({
        emailLogIds: logIds.length > 0 ? logIds : undefined,
        recipients,
        subject: params.subject,
        template: params.template,
        inquiryType: params.inquiryType,
        inquiryId: params.inquiryId,
        status,
        reason,
        resendEmailId,
      });
      if (ids.length > 0) logIds = ids;
    } catch (err) {
      log.error("email attempt log failed", err);
    }
  };

  // ── EMAIL HOLD ────────────────────────────────────────────────────────────
  // Set EMAIL_HOLD=true in Railway env vars to pause ALL outbound email.
  // Use this while testing flows or after accidental spam. Remove / set to false
  // to re-enable. Emails that hit this gate are logged but never sent.
  if (process.env.EMAIL_HOLD === "true") {
    await record("held", "EMAIL_HOLD");
    logAttempt("held", params.template, recipientCount, params.budget);
    return { id: null, status: "held" };
  }
  // ─────────────────────────────────────────────────────────────────────────

  // ── RATE LIMIT CHECK ──────────────────────────────────────────────────────
  const { blocked, reason } = checkRateLimits(recipientCount, params.subject, params.budget);
  if (blocked) {
    log.error(`BLOCKED by rate limiter, ${reason}`);
    try { const Sentry = await import("@sentry/node"); Sentry.captureMessage(`Email rate limit hit: ${reason}`, "error"); } catch {}
    await record("blocked", reason);
    logAttempt("rate_limited", params.template, recipientCount, params.budget);
    return { id: null, status: "rate_limited" };
  }
  // The hour is counted only after Resend accepts. A provider error must not burn it.
  // ─────────────────────────────────────────────────────────────────────────

  try {
    const {
      to,
      subject,
      html,
      from = SENDER_NOREPLY,
      template,
      inquiryType,
      inquiryId,
      recipientName,
      emailLogId,
      skipBrandedWrap = false,
    } = params;
    // params.replyTo is intentionally ignored. All replies route through
    // the Connect form on the site instead of into a personal inbox.
    void params.replyTo;

    await record("queued");

    // Wrap content with branded template unless the caller already did.
    // Then rewrite any retired-domain links still sitting in the body
    // (stored drafts, forum excerpts, a blog URL baked into markdown).
    let processedHtml = rewriteLegacySiteUrls(skipBrandedWrap ? html : wrapWithBrandedTemplate(html));

    // Tracking stays on the caller's pre-created row only. Rows this function
    // inserts are a ledger, not a new click wrapper.
    if (emailLogId) {
      processedHtml = wrapLinksWithTracking(processedHtml, emailLogId);
      processedHtml = addTrackingPixel(processedHtml, emailLogId);
    }

    const options: [] | [{ idempotencyKey: string }] = params.idempotencyKey ? [{ idempotencyKey: params.idempotencyKey }] : [];
    const response = await getResend().emails.send({
      from,
      to: Array.isArray(to) ? to : [to],
      subject,
      html: processedHtml,
      // Reply-To is deliberately omitted. Replies route through the
      // Connect form (https://regencivics.earth/connect) so they land
      // in admin as form submissions, not as inbox emails.
    }, ...options);

    // An earlier try was taken and only its answer was lost. This one is not
    // word for word the same (each letter's own link is signed afresh), so the
    // provider refuses it instead of answering as it did the first time.
    if (params.idempotencyKey && response.error?.name === 'invalid_idempotent_request') {
      await record("sent");
      logAttempt("sent", template, recipientCount, params.budget);
      return { id: params.idempotencyKey, status: "sent" };
    }

    if (response.error || !response.data?.id) {
      const detail = response.error ? JSON.stringify(response.error).slice(0, 500) : "Resend returned no id";
      log.error("Failed to send", undefined, { responseError: response.error ?? null });
      if (isProviderRateLimit(response.error)) {
        await record("blocked", detail);
        logAttempt("rate_limited", template, recipientCount, params.budget);
        return { id: null, status: "rate_limited" };
      }
      await record("failed", detail);
      logAttempt("provider_error", template, recipientCount, params.budget);
      return { id: null, status: "provider_error", ...(addressRefused(response.error) ? { addressRefused: true } : {}) };
    }

    recordSend(recipientCount, params.budget);
    await record("sent", undefined, response.data.id);
    log.info("Sent successfully", { messageId: response.data.id });
    logAttempt("sent", template, recipientCount, params.budget);

    return {
      id: response.data.id,
      status: "sent",
      trackingData: {
        recipientEmail: Array.isArray(to) ? to[0] : to,
        recipientName,
        subject,
        template,
        inquiryType,
        inquiryId,
        emailLogId: logIds[0] ?? emailLogId,
      },
    };
  } catch (error) {
    log.error("Error sending email", error);
    const detail = error instanceof Error ? error.message : "send threw";
    if (isProviderRateLimit(error)) {
      await record("blocked", detail);
      logAttempt("rate_limited", params.template, recipientCount, params.budget);
      return { id: null, status: "rate_limited" };
    }
    await record("failed", detail);
    logAttempt("provider_error", params.template, recipientCount, params.budget);
    return { id: null, status: "provider_error" };
  }
}

/**
 * Test email connection
 * @returns true if connection is successful
 */
export async function testEmailConnection(): Promise<boolean> {
  try {
    log.info('Testing connection with API key', { apiKeyPrefix: process.env.RESEND_API_KEY?.substring(0, 10) + '...' });
    
    // Send a test email to verify the API key works
    const response = await getResend().emails.send({
      from: SENDER_NOREPLY,
      to: ['delivered@resend.dev'], // Resend's test email address
      subject: 'Test Email - ReGen Civics',
      html: wrapWithBrandedTemplate('<p>This is a test email to verify Resend integration.</p>'),
    });
    
    log.debug('Response', { response });
    
    if (response.error) {
      log.error('Response error', undefined, { responseError: response.error });
      return false;
    }
    
    return true;
  } catch (error) {
    log.error('Connection test failed', error);
    return false;
  }
}

/**
 * Email templates for common scenarios
 * All templates include no-reply messaging and social links in footer
 */
/** Arguments for the three contribution-status emails. */
export type ContributionEmailArgs = {
  recipientName: string;
  contributionTitle: string;
  campaignTitle: string;
  projectName: string;
  /** Absolute URL of the project page. */
  projectUrl: string;
  ownerNotes?: string | null;
  hoursPerWeek?: number | null;
  roleTitle?: string | null;
  /** Absolute /sign-in?returnTo=... URL. Never carries the email address. */
  signUpUrl: string;
  /** Absolute /campaigns URL for the declined email's button. */
  browseUrl?: string;
  /**
   * Accepted and declined: a fresh private link to this one offer
   * (server/lib/offer-status.ts, `/offer#<token>`). Left out when issuing
   * it failed; the email goes without it.
   */
  statusUrl?: string | null;
  /**
   * Accepted: the arrival note's set fields as labelled lines, in order
   * (arrivalNoteLines in shared/offerStatus.ts). Empty or missing: no block.
   */
  arrivalLines?: Array<{ label: string; text: string }>;
};

export type CampaignCancelledEmailArgs = {
  recipientName: string;
  campaignTitle: string;
  projectName: string;
  message?: string | null;
  suggestions: Array<{ title: string; place?: string | null; url: string }>;
  browseUrl: string;
  signUpUrl: string;
  /**
   * Who cancelled: the project's stewards, or the ReGen Civics team (an
   * admin who is not a steward). Unknown (null) reads neutrally.
   */
  cancelledBy?: 'stewards' | 'team' | null;
  /**
   * Why the campaign ended (build spec 2026-09-27, section 9.5). The close
   * reuses this one email, so people without an account still get only the
   * three fixed emails plus this one:
   *   - 'cancelled' (the default): today's words, unchanged;
   *   - 'closed': the close date passed and it didn't complete;
   *   - 'completed_unanswered': it completed at the close date while their
   *     offer was still waiting.
   */
  reason?: 'cancelled' | 'closed' | 'completed_unanswered';
  /** 'closed': the person's own lines (closeLinesFor), one paragraph each. */
  lines?: string[];
  /** 'closed': the day it closed, "21 March 2027". */
  closedOn?: string | null;
};

/**
 * The project page, sign-in and browse links for a campaign email. The
 * sign-in link returns to the project page and never carries the email
 * address.
 */
export function contributionEmailLinks(projectPath: string): { projectUrl: string; signUpUrl: string; browseUrl: string } {
  const utm = { campaign: 'contribution-status' };
  return {
    projectUrl: toAbsoluteUrl(projectPath, utm),
    signUpUrl: toAbsoluteUrl(`/sign-in?returnTo=${encodeURIComponent(projectPath)}`, utm),
    browseUrl: toAbsoluteUrl('/campaigns', utm),
  };
}

/** Sample arguments for the admin email previews (server/routes/newsletter.ts). */
export function sampleContributionEmailArgs(recipientName: string, contributionTitle: string, campaignTitle: string): ContributionEmailArgs {
  return {
    recipientName,
    contributionTitle,
    campaignTitle,
    projectName: campaignTitle,
    ownerNotes: null,
    ...contributionEmailLinks("/campaigns"),
  };
}

function emailButton(url: string, label: string): string {
  return `<div style="text-align: center; margin: 25px 0;">
        <a href="${textForEmail(url)}" style="display: inline-block; background: #4a7c59; color: white; padding: 12px 30px; border-radius: 25px; text-decoration: none; font-weight: bold;">${textForEmail(label)}</a>
      </div>`;
}

function stewardNoteBlock(heading: string, note?: string | null): string {
  const text = (note ?? '').trim();
  if (!text) return '';
  return `<div style="background: #f0f7f0; padding: 20px; border-radius: 8px; margin: 20px 0;">
        <p style="color: #4a7c59; font-weight: bold; margin: 0 0 10px 0;">${textForEmail(heading)}</p>
        <p style="color: #333; margin: 0; white-space: pre-wrap;">${textForEmail(text)}</p>
      </div>`;
}

/** "Before you arrive" and the arrival note's labelled lines. Empty when there are none. */
function arrivalBlock(lines: Array<{ label: string; text: string }> | undefined): string {
  const set = (lines ?? []).filter((l) => l && l.text && l.text.trim());
  if (set.length === 0) return '';
  return `<div style="background: #f0f7f0; padding: 20px; border-radius: 8px; margin: 20px 0;">
        <p style="color: #4a7c59; font-weight: bold; margin: 0 0 10px 0;">Before you arrive</p>
        ${set.map((l) => `<p style="color: #333; margin: 0 0 8px 0; white-space: pre-wrap;"><strong>${textForEmail(l.label)}:</strong> ${textForEmail(l.text)}</p>`).join('\n        ')}
      </div>`;
}

function accountNudgeBlock(signUpUrl: string): string {
  return `<div style="background: #fffaf0; padding: 18px 20px; border-radius: 8px; margin: 24px 0; border-left: 4px solid #d4a574;">
        <p style="color: #333; margin: 0 0 10px 0; line-height: 1.6;">Make a free account with this email address and you'll hear every answer from the stewards in your notifications. Your offers show on each project's page whenever you're signed in.</p>
        <a href="${textForEmail(signUpUrl)}" style="color: #1a472a; font-weight: bold;">Make your account</a>
      </div>`;
}

function teamSignoff(): string {
  return `<div style="margin-top: 25px; padding-top: 20px; border-top: 1px solid #e0e0e0;">
        <p style="color: #4a7c59; font-weight: bold; margin-bottom: 5px;">The ReGen Civics Team</p>
      </div>`;
}

/**
 * The one email an inquiry about the old fund gets now: a short note built
 * from COOP (shared/fund.ts). No deck, no terms, no amounts, no schedule.
 *
 * Until 2026-09-27 the reply was a deck link and a drip of four follow-ups
 * that described a fund with proposed terms and a distribution schedule. The
 * fund is now a cooperative treasury in formation that accepts no money
 * (ADR-78), and nothing in the funnel may price upside (gate G5). Since
 * 2026-10-21 the note points to the non-binding letter of intent. The note fits inside the branded wrapper sendEmail
 * adds, so it carries the standard footer. The name is escaped: it comes
 * straight from a public form.
 */
function coopNote(recipientName: string): { subject: string; html: string } {
  const name = textForEmail(recipientName).trim();
  return {
    subject: 'Thanks for getting in touch with ReGen Civics',
    html: `
      <h2 style="color: #1a472a; margin-top: 0;">Thank you${name ? `, ${name}` : ''}</h2>
      <p style="color: #333; line-height: 1.6;">We received your note. Here is where the cooperative treasury stands.</p>
      <div style="background: #f0f7f0; padding: 20px; border-radius: 8px; margin: 20px 0;">
        <p style="color: #1a472a; font-weight: bold; margin: 0 0 8px 0;">${textForEmail(COOP.name)}: ${textForEmail(COOP.statusLabel)}</p>
        <p style="color: #333; margin: 0; line-height: 1.6;">${textForEmail(COOP.statement)}</p>
      </div>
      <p style="color: #333; line-height: 1.6;">If you'd like to commit financial capital, a letter of intent takes a few minutes and has no minimum. ${textForEmail(COOP.loiPromise)}</p>
      ${emailButton(toAbsoluteUrl('/loi', { campaign: 'coop-interest' }), 'Sign a letter of intent')}
      <p style="color: #333; line-height: 1.6;">Bringing land, skills or time instead? <a href="${toAbsoluteUrl('/loi?path=interest', { campaign: 'coop-interest' })}" style="color: #1a472a;">Tell us here</a>.</p>
      <p style="color: #666; font-size: 12px; line-height: 1.6;">${textForEmail(COOP.notAnOffer)}</p>
      ${teamSignoff()}
    `,
  };
}

export const emailTemplates = {
  landProjectAccepted: (projectName: string, recipientName: string) => ({
    subject: `Congratulations! ${textForSubject(projectName)} Passed Our Quality Check`,
    html: `
      <h2 style="color: #1a472a; margin-top: 0;">Great News, ${textForEmail(recipientName)}!</h2>
      <p style="color: #333; line-height: 1.6;">We're excited to inform you that <strong>${textForEmail(projectName)}</strong> has passed our initial quality check for ReGen Civics Season 2.</p>
      
      <div style="background: #f0f7f0; padding: 20px; border-radius: 8px; margin: 20px 0;">
        <h3 style="color: #4a7c59; margin-top: 0;">What This Means</h3>
        <p style="color: #333; margin-bottom: 0;">Your project meets our criteria for regenerative land stewardship and community building. However, final participation in Season 2 depends on our community governance process.</p>
      </div>
      
      <h3 style="color: #4a7c59;">Next Steps</h3>
      <ul style="color: #333; line-height: 1.8;">
        <li><strong>Community Governance:</strong> Your application will be reviewed by our community through a participatory voting process</li>
        <li><strong>Stay engaged:</strong> We highly encourage you to stay engaged regardless of the final selection outcome</li>
        <li><strong>Alliance Eligibility:</strong> If you complete all the steps, you may still be eligible for joining the ReGen Civics Alliance even if not selected for Season 2</li>
      </ul>
      
      <p style="color: #333;">We'll keep you updated on the governance process and next steps.</p>
      
      <div style="margin-top: 25px; padding-top: 20px; border-top: 1px solid #e0e0e0;">
        <p style="color: #4a7c59; font-weight: bold; margin-bottom: 5px;">The ReGen Civics Team</p>
      </div>
    `,
  }),
  
  followUp: (recipientName: string) => ({
    subject: 'Following Up on Your ReGen Civics Inquiry',
    html: `
      <h2 style="color: #1a472a; margin-top: 0;">Hello ${textForEmail(recipientName)},</h2>
      <p style="color: #333; line-height: 1.6;">Thank you for your interest in ReGen Civics. We wanted to follow up on your inquiry and let you know we've received it.</p>
      
      <div style="background: #f0f7f0; padding: 20px; border-radius: 8px; margin: 20px 0;">
        <p style="color: #333; margin: 0;">We're here to support you in your regenerative work. If you have questions or want to learn more, join our community channels where our team and community members are active!</p>
      </div>
      
      <div style="margin-top: 25px; padding-top: 20px; border-top: 1px solid #e0e0e0;">
        <p style="color: #4a7c59; font-weight: bold; margin-bottom: 5px;">The ReGen Civics Team</p>
      </div>
    `,
  }),
  
  // `questions` is the admin HTML body. The name is escaped. The body stays HTML.
  requestMoreInfo: (recipientName: string, questions: string) => ({
    subject: 'Additional Information Needed for Your Application',
    html: `
      <h2 style="color: #1a472a; margin-top: 0;">Hello ${textForEmail(recipientName)},</h2>
      <p style="color: #333; line-height: 1.6;">Thank you for your application to ReGen Civics. To move forward with your review, we need some additional information:</p>
      
      <div style="background: #fff3e0; padding: 20px; border-left: 4px solid #d4a574; margin: 20px 0; border-radius: 0 8px 8px 0;">
        ${questions}
      </div>
      
      <p style="color: #333;">Please provide this information through our community channels or by updating your application.</p>
      
      <div style="margin-top: 25px; padding-top: 20px; border-top: 1px solid #e0e0e0;">
        <p style="color: #4a7c59; font-weight: bold; margin-bottom: 5px;">The ReGen Civics Team</p>
      </div>
    `,
  }),
  
  applicationReceived: (projectName: string, recipientName: string) => ({
    subject: `Application Received: ${textForSubject(projectName)}`,
    html: `
      <h2 style="color: #1a472a; margin-top: 0;">Thank You, ${textForEmail(recipientName)}!</h2>
      <p style="color: #333; line-height: 1.6;">We've received your application for <strong>${textForEmail(projectName)}</strong> to join ReGen Civics.</p>
      
      <div style="background: #f0f7f0; padding: 20px; border-radius: 8px; margin: 20px 0; text-align: center;">
        <p style="color: #1a472a; font-size: 18px; margin: 0;">Your application is now in our review queue</p>
      </div>
      
      <h3 style="color: #4a7c59;">What Happens Next?</h3>
      <ol style="color: #333; line-height: 1.8;">
        <li>Our team will review your application within 5-7 business days</li>
        <li>You'll receive an email update on your application status</li>
        <li>If selected, you'll be invited to join our onboarding process</li>
      </ol>
      
      <p style="color: #333;">In the meantime, we encourage you to join our community and connect with other regenerative projects!</p>
      
      <div style="margin-top: 25px; padding-top: 20px; border-top: 1px solid #e0e0e0;">
        <p style="color: #4a7c59; font-weight: bold; margin-bottom: 5px;">The ReGen Civics Team</p>
      </div>
    `,
  }),
  
  /**
   * Sent once, in reply to the old investor form (server/routes/investors.ts),
   * and offered as an admin template (server/routes/newsletter.ts). It is the
   * cooperative note now. The second argument stays so those callers compile,
   * and it is never rendered: echoing a stated investment range back to
   * someone is a pledge amount, which no surface may carry.
   */
  investorWelcome: (recipientName: string, _investmentRange?: string) => coopNote(recipientName),

  /** The same note, for any legacy form that still reaches the server (the old /loi pledge route). */
  coopInterestNote: (recipientName: string) => coopNote(recipientName),

  newsletterWelcome: (recipientName: string) => ({
    subject: 'Welcome to the ReGen Civics Newsletter!',
    html: `
      <h2 style="color: #1a472a; margin-top: 0;">Welcome in, ${textForEmail(recipientName || 'Friend')}!</h2>
      <p style="color: #333; line-height: 1.6;">You're now part of the ReGen Civics community. Get ready for updates on regenerative land projects, community events, and the infinite game of building a better world.</p>
      
      <div style="background-color: #f0f7f0; background: linear-gradient(135deg, #f0f7f0 0%, #f0f7f0 100%); padding: 25px; border-radius: 8px; margin: 20px 0; text-align: center;">
        <p style="color: #1a472a; font-size: 18px; margin: 0 0 10px 0; font-weight: bold;">What to Expect</p>
        <p style="color: #4a7c59; margin: 0;">Monthly updates, project spotlights, community stories, and invitations to participate in the ReGenerative Renaissance.</p>
      </div>
      
      <p style="color: #333;">While you wait for our next newsletter, join our community to connect with fellow regenerators!</p>
      
      <div style="margin-top: 25px; padding-top: 20px; border-top: 1px solid #e0e0e0;">
        <p style="color: #4a7c59; font-weight: bold; margin-bottom: 5px;">The ReGen Civics Team</p>
      </div>
    `,
  }),
  
  // ── Retired: the investor drip ──────────────────────────────────────────────
  // Nothing schedules these any more. server/routes/investors.ts stopped the
  // Day 3 / 7 / 14 / 30 sequence on 2026-09-27: it described the fund's
  // proposed terms and a distribution schedule, and it went out with no
  // unsubscribe link and no postal address. The four keys survive only because
  // scripts/fund-drip-refresh.ts still calls them to re-render rows already
  // queued in scheduled_emails. Those rows should be cancelled rather than
  // re-rendered; once they are, delete these keys together with that script.
  /** @deprecated Retired 2026-09-27; renders the cooperative note. */
  investorDripDay3: (recipientName: string) => coopNote(recipientName),
  /** @deprecated Retired 2026-09-27; renders the cooperative note. */
  investorDripDay7: (recipientName: string) => coopNote(recipientName),
  /** @deprecated Retired 2026-09-27; renders the cooperative note. */
  investorDripDay14: (recipientName: string) => coopNote(recipientName),
  /** @deprecated Retired 2026-09-27; renders the cooperative note. */
  investorDripDay30: (recipientName: string) => coopNote(recipientName),

  // ── Crowdpool contributions (people who contributed WITHOUT an account) ────
  // Account holders hear about these through the notification spine instead
  // (server/lib/campaign-notify.ts). Every interpolated value goes through
  // textForEmail: campaign fields are stored sanitized (entities), and a
  // steward's note or a contributor's name must never inject markup.
  contributionAccepted: (a: ContributionEmailArgs) => {
    const hours = a.hoursPerWeek && a.roleTitle
      ? `<p style="color: #333; line-height: 1.6;">You're in for ${Number(a.hoursPerWeek)} hours a week as ${textForEmail(a.roleTitle)}.</p>`
      : '';
    // The arrival note rides inside this email (ruling 2026-09-27, question 3).
    const arrival = arrivalBlock(a.arrivalLines);
    return {
      subject: `${decodeBasicEntities(a.projectName)} accepted your offer`,
      html: `
      <h2 style="color: #1a472a; margin-top: 0;">Good news, ${textForEmail(a.recipientName)}</h2>
      <p style="color: #333; line-height: 1.6;">The stewards of ${textForEmail(a.projectName)} accepted <strong>"${textForEmail(a.contributionTitle)}"</strong> for ${textForEmail(a.campaignTitle)}.</p>
      ${hours}
      ${arrival
        ? `<p style="color: #333; line-height: 1.6;">Here's what the stewards want you to know before you arrive.</p>
      ${arrival}`
        : ''}
      ${stewardNoteBlock('A note from the stewards', a.ownerNotes)}
      ${arrival ? '' : '<p style="color: #333; line-height: 1.6;">The stewards will reach out to sort out the details.</p>'}
      ${a.statusUrl ? emailButton(a.statusUrl, 'Check your offer') : ''}
      ${emailButton(a.projectUrl, 'See the project')}
      ${accountNudgeBlock(a.signUpUrl)}
      ${teamSignoff()}
    `,
    };
  },

  contributionRejected: (a: ContributionEmailArgs) => ({
    subject: `An update on your offer to ${decodeBasicEntities(a.projectName)}`,
    html: `
      <h2 style="color: #1a472a; margin-top: 0;">Hello ${textForEmail(a.recipientName)},</h2>
      <p style="color: #333; line-height: 1.6;">The stewards of ${textForEmail(a.projectName)} can't take <strong>"${textForEmail(a.contributionTitle)}"</strong> right now.</p>
      ${stewardNoteBlock('A note from the stewards', a.ownerNotes)}
      ${a.statusUrl
        ? `<p style="color: #333; line-height: 1.6;">Check this offer any time: <a href="${textForEmail(a.statusUrl)}" style="color: #1a472a; font-weight: bold;">Check your offer</a></p>`
        : ''}
      <p style="color: #333; line-height: 1.6;">Plenty of land projects need what you offered. Have a look at the live campaigns.</p>
      ${emailButton(a.browseUrl ?? toAbsoluteUrl('/campaigns', { campaign: 'contribution-status' }), 'Browse campaigns')}
      ${accountNudgeBlock(a.signUpUrl)}
      ${teamSignoff()}
    `,
  }),

  contributionFulfilled: (a: ContributionEmailArgs) => ({
    subject: `Your contribution to ${decodeBasicEntities(a.projectName)} is delivered`,
    html: `
      <h2 style="color: #1a472a; margin-top: 0;">Thank you, ${textForEmail(a.recipientName)}</h2>
      <p style="color: #333; line-height: 1.6;"><strong>"${textForEmail(a.contributionTitle)}"</strong> is marked delivered. Thank you for showing up for this land.</p>
      ${stewardNoteBlock('A note from the stewards', a.ownerNotes)}
      ${emailButton(a.projectUrl, 'See the project')}
      ${accountNudgeBlock(a.signUpUrl)}
      ${teamSignoff()}
    `,
  }),

  campaignCancelled: (a: CampaignCancelledEmailArgs) => {
    const suggestions = (a.suggestions ?? []).slice(0, 3);
    const reason = a.reason ?? 'cancelled';
    if (reason !== 'cancelled') {
      // The close (closed, or completed while the offer waited). The
      // suggestions are other open needs: title, project as the place, link.
      const needList = suggestions.length > 0
        ? `<p style="color: #333; line-height: 1.6;">These could use your help now:</p>
      <ul style="color: #333; line-height: 1.8; padding-left: 20px;">
        ${suggestions.map((s) => `<li><a href="${textForEmail(s.url)}" style="color: #1a472a; font-weight: bold;">${textForEmail(s.title)}</a>${s.place ? `, ${textForEmail(s.place)}` : ''}</li>`).join('')}
      </ul>`
        : `<p style="color: #333; line-height: 1.6;">Have a look at the live campaigns.</p>`;
      const campaign = textForEmail(a.campaignTitle);
      const project = textForEmail(a.projectName);
      const lead = reason === 'closed'
        ? `Crowdpooling for ${campaign} from ${project} closed${a.closedOn ? ` on ${textForEmail(a.closedOn)}` : ''} without completing.`
        : `${campaign} from ${project} completed before the stewards answered your offer, so it's closed with our thanks.`;
      const lines = reason === 'closed'
        ? (a.lines ?? []).filter((l) => l && l.trim()).map((l) => `<p style="color: #333; line-height: 1.6;">${textForEmail(l)}</p>`).join('\n      ')
        : '';
      return {
        subject: reason === 'closed'
          ? `${decodeBasicEntities(a.campaignTitle)} closed without completing`
          : `${decodeBasicEntities(a.campaignTitle)} is complete`,
        html: `
      <h2 style="color: #1a472a; margin-top: 0;">Hello ${textForEmail(a.recipientName)},</h2>
      <p style="color: #333; line-height: 1.6;">${lead}</p>
      ${lines}
      ${needList}
      ${emailButton(a.browseUrl, 'Browse campaigns')}
      ${accountNudgeBlock(a.signUpUrl)}
      ${teamSignoff()}
    `,
      };
    }
    const list = suggestions.length > 0
      ? `<p style="color: #333; line-height: 1.6;">These campaigns could use your energy right now:</p>
      <ul style="color: #333; line-height: 1.8; padding-left: 20px;">
        ${suggestions.map((s) => `<li><a href="${textForEmail(s.url)}" style="color: #1a472a; font-weight: bold;">${textForEmail(s.title)}</a>${s.place ? `, ${textForEmail(s.place)}` : ''}</li>`).join('')}
      </ul>`
      : `<p style="color: #333; line-height: 1.6;">Have a look at the live campaigns.</p>`;
    return {
      subject: `${decodeBasicEntities(a.campaignTitle)} has been cancelled`,
      html: `
      <h2 style="color: #1a472a; margin-top: 0;">Hello ${textForEmail(a.recipientName)},</h2>
      <p style="color: #333; line-height: 1.6;">${a.cancelledBy === 'stewards'
        ? `The stewards of ${textForEmail(a.projectName)} have cancelled ${textForEmail(a.campaignTitle)}.`
        : `${textForEmail(a.campaignTitle)} from ${textForEmail(a.projectName)} has been cancelled.`} Anything you offered that was still waiting or accepted is closed, and nothing more is expected from you.</p>
      ${stewardNoteBlock(a.cancelledBy === 'team' ? 'From the ReGen Civics team' : 'From the stewards', a.message)}
      ${list}
      ${emailButton(a.browseUrl, 'Browse campaigns')}
      ${accountNudgeBlock(a.signUpUrl)}
      ${teamSignoff()}
    `,
    };
  },
};
