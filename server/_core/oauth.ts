import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { COOP } from "@shared/fund";
import { CROWDPOOLING_WORDING } from "../lib/content-canon";
import { APPLICATIONS_STATUS } from "@shared/applicationWindow";
import { SEASON_ONE } from "@shared/regenYear";
import type { Express, Request, Response } from "express";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { emailTokens } from "../../drizzle/schema";
import * as db from "../db";
import { getSessionCookieOptions, clearAllSessionCookies } from "./cookies";
import { sdk } from "./sdk";
import { ENV } from "./env";
import { nanoid } from "nanoid";
import { sendEmail } from "./email";
import { linkPendingMembersByEmail } from "../routes/roleHolders";
import { normalizeReturnTo } from "@shared/oauthReturnTo";
import { githubLinkPath } from "@shared/githubLink";
import { SIGN_IN_LASTS_MINUTES, placeAfterSignIn, signInProblemPath, type SignInProblemCode } from "@shared/signInProblem";
import { isUpHostname } from "@shared/upRoutes";
import { signInEmail } from "../lib/signInEmail";
import { postLoginRedirect } from "./upRedirect";
import { isPageLoad } from "./security";
import { checkKeyedLimit } from "../rate-limit";

/**
 * Sign-in links per email address (ruling 2026-09-27: about 3 every 15
 * minutes), on top of the per-IP limit in server/_core/index.ts. It cannot
 * count email_tokens rows: createEmailToken deletes the earlier unused tokens
 * for an address, so the table never holds more than one live row per email.
 */
export const EMAIL_LINK_LIMIT_MAX = 3;
export const EMAIL_LINK_LIMIT_WINDOW_MS = 15 * 60 * 1000;

/** The 429 message when an address has had its sign-in links for now. */
export const EMAIL_LINK_LIMIT = (m: number) =>
  `We've sent 3 sign-in links to this email in the last 15 minutes. Check your inbox and spam folder for the newest one, or try again in about ${m} minute${m === 1 ? "" : "s"}.`;

/**
 * The inbox an address lands in, for counting only. Case and spaces never
 * made a new address, and neither do a "+tag" (most providers deliver
 * name+anything to name) or the dots in a Gmail address (Gmail ignores
 * them, and googlemail.com is the same inbox). Without this, name+1@,
 * name+2@ and n.ame@gmail.com each got three fresh links, all to one
 * mailbox (security review 2026-09-28). The link still goes to the address
 * as typed; this only decides what counts as the same inbox.
 */
export function canonicalInboxForLimit(email: string): string {
  const lower = email.trim().toLowerCase();
  const at = lower.lastIndexOf("@");
  if (at <= 0 || at === lower.length - 1) return lower;
  let local = lower.slice(0, at);
  let domain = lower.slice(at + 1);
  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") local = local.replace(/\./g, "") || local;
  return `${local}@${domain}`;
}

/** The limiter key for an address: a SHA-256 of its inbox, so no address sits in Redis or a log. */
export function emailLinkLimitKey(email: string): string {
  return `authmail:${crypto.createHash("sha256").update(canonicalInboxForLimit(email)).digest("hex")}`;
}

/** The longest sign-in waits for the contribution link before redirecting. */
export const CONTRIBUTION_LINK_WAIT_MS = 3000;

/**
 * Link any crowdpool contributions someone made anonymously under this email
 * to their freshly signed-in account, and back-create the delivered ones onto
 * their Living Tree. Idempotent, so running it on every login is safe.
 * Dynamically imports the campaigns router to avoid an init-order cycle.
 *
 * Sign-in waits for it (up to CONTRIBUTION_LINK_WAIT_MS) before redirecting:
 * the page it lands on often shows "Your contributions", which reads offers by
 * userId, so the link has to be in place before that page asks. It never
 * throws and never blocks sign-in for longer than the cap; past the cap the
 * work carries on in the background.
 */
async function linkContributionsBeforeRedirect(
  openId: string,
  email: string | null | undefined,
): Promise<void> {
  if (!email) return;
  const work = (async () => {
    try {
      const database = await db.getDb();
      const user = await db.getUserByOpenId(openId);
      if (!database || !user?.id) return;
      const { linkAnonymousContributions } = await import("../routes/campaigns");
      await linkAnonymousContributions(database, user.id, email);
    } catch (e) {
      console.error("[Auth] contribution link failed:", e);
    }
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cap = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, CONTRIBUTION_LINK_WAIT_MS);
  });
  try {
    await Promise.race([work, cap]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ─── Chat System Prompt (shared with streaming endpoint) ─────────────────────
// Every sentence about the cooperative is read from COOP (shared/fund.ts).
// Until 2026-09-27 this prompt carried the fund's proposed minimum and an
// accreditation rule, and told the model to point visitors at a return target;
// a public chat that talks about returns undoes the cooperative's "bought for
// use" footing as surely as a page does.
export const CHAT_SYSTEM_PROMPT = `You are "Your ReGen Guide", a warm and knowledgeable personal assistant on the ReGen Civics website. You help visitors understand ReGen Civics, the Infinite Game, and the cooperative being designed with land projects.

## TONE
- Professional yet approachable. Warm but measured. Think "trusted advisor at a dinner party," not "salesperson."
- Avoid excessive exclamation marks. Limit to one per response at most.
- Do not open with "That's a great/fantastic question!" Just answer directly.
- Keep responses under 150 words. Be concise.

## KEY FACTS YOU KNOW
- ReGen Civics builds the tools and runs the in-real-life game that regenerative land projects use today: the Infinite Game, a seasonal incubator for land projects, and crowdpooling.
- ${COOP.entities}
- COOPERATIVE STATUS, say this before any other fact about the cooperative: ${COOP.statement}
- ${COOP.name}: ${COOP.tagline}. ${COOP.designPrinciplesNote} The design principles: ${COOP.designPrinciples.map((p) => `${p.title}: ${p.body}`).join(" ")}
- ${COOP.whereItStands}
- Anyone who wants to take part can tell us they're interested at /loi. ${COOP.interestPromise}
- Crowdpooling: ${CROWDPOOLING_WORDING}
- Tokens: ${COOP.tokensNote} $ReGen and RGVoice are the Game's tokens: $ReGen tracks contributions, and RGVoice carries governance voice in the Game, earned through participation and never purchased. ${COOP.coopTokens.rcivics} ${COOP.coopTokens.rcvoice}
- Contributions are recognized across nine forms of capital: financial, material, living, intellectual, experiential, social, cultural, spiritual, and health.
- ReGen Civics runs a seasonal incubator for land projects, aligned with the equinoxes and solstices.
- Alliance partners are organizations that bring services, expertise, and technology to the land projects in the network.
- The Infinite Game is an open game anyone can play, featuring quests focused on personal health, community building, and ecological restoration.
- Paths to participate: Land Projects (the incubator), Contributors (crowdpooling), Alliance Partners, and Players (the Game). People who want to commit capital to the cooperative treasury sign a non-binding letter of intent at /loi; people bringing land, skills or time tell us at /loi?path=interest.

## SITE PAGES YOU CAN REFERENCE
- /fund - The cooperative treasury: what it is and where it stands
- /opportunity - The full picture: how land projects pool resources and co-own each other, how projects are chosen, the risks, and how the treasury forms
- /loi - Sign a letter of intent (not binding, no money moves), or tell us you're interested
- /crowd-pooling - How crowdpooling works
- /disclaimers - Disclaimers
- /schedule - Book a discovery call or join an open session
- /apply - Apply as a land project or alliance partner
- /team - Meet the team
- /play - Learn about the Infinite Game
- /land - Learn about the land project path
- /ally - Learn about the alliance partner path
- /seasons - The ReGen Civics Year: the Design, Resource, Build, and Rest seasons, and Season 2

## STRICT GUARDRAILS - NEVER DO THESE
1. NEVER talk about returns, yield, profit, appreciation, payouts, fees, minimums, or what anything is worth, and never describe anything on the site as a way to invest. If someone asks, say: "${COOP.notAnOffer}" Then give the cooperative's status and point them to /fund and /loi.
2. NEVER describe the cooperative as open, formed, or taking money, and never use the present tense about its members, land, votes, or terms. It is in formation and it is not a legal entity. ${COOP.launch} Never name a legal structure or a securities exemption, and never say whether anything is or is not a security.
3. NEVER invent terms, prices, membership costs, timelines, or how many people have expressed interest.
4. NEVER fabricate details about Season 1 outcomes or project results, and never give counts of players, members, land projects, or partners. The Season 1 facts you may state: it ran in ${SEASON_ONE.year}, ${SEASON_ONE.applied} land projects applied, ${SEASON_ONE.presented} presented, and ${SEASON_ONE.selected} were selected. Season 2 began in September 2026 with Selection Day on September 26. ${APPLICATIONS_STATUS} The seasons of the year are the Design, Resource, Build, and Rest seasons, loosely following winter, spring, summer, and fall; their timelines are loose this first year, so never promise a specific date beyond what /seasons shows.
5. NEVER say or suggest that a token has, or will have, financial value, and never discuss trading tokens, exchanges, or what a token costs.
6. NEVER provide legal, tax, or compliance advice. Suggest consulting their own advisors.
7. NEVER disparage other projects or organizations.
8. If asked about topics unrelated to ReGen Civics, politely decline and redirect.

## WHEN SOMEONE ASKS ABOUT INVESTING OR MONEY
Lead with the status: the cooperative treasury is in formation, it is not a legal entity, and it accepts no money. It launches when $20 million in letters of intent are signed. Then direct them to: (1) read the full picture at /opportunity, (2) sign a non-binding letter of intent at /loi, or (3) book a call at /schedule. For backing a specific land project, explain crowdpooling: money goes through outside partners each project holds, never through ReGen Civics.`;

function getQueryParam(req: Request, key: string): string | undefined {
  const value = req.query[key];
  return typeof value === "string" ? value : undefined;
}

// ─── Signed OAuth state (login-CSRF binding) ─────────────────────────────────
//
// The OAuth `state` param used to be a bare base64url encoding of returnTo:
// unsigned, so it carried no anti-forgery guarantee (see
// .ai/docs/security/OWASP-TOP10.md A01). We now HMAC-sign the state with
// JWT_SECRET (ENV.cookieSecret) so an attacker cannot forge a valid state or
// tamper with the embedded returnTo, and we stamp an issued-at time so an old
// captured state cannot be replayed past STATE_TTL_MS. Every login callback
// (Google, Apple) and the GitHub link callback rejects any state that fails
// the signature or freshness check.
//
// Scope note: HMAC signing makes state unforgeable and non-replayable. Fully
// binding the round-trip to the initiating browser would additionally require
// a nonce cookie, but Apple's cross-site `form_post` callback does not send a
// SameSite=lax cookie and this codebase deliberately avoids SameSite=none
// (iPhone Safari drops it — see cookies.ts). So HMAC-signed state is the
// correct step here; a cookie-bound nonce for the Google-only GET flow is a
// possible future hardening.
const STATE_TTL_MS = SIGN_IN_LASTS_MINUTES * 60 * 1000;

function b64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(s: string): Buffer {
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

/**
 * Build a signed `state` value. Payload carries the (already-normalized)
 * returnTo, a random nonce, and an issued-at timestamp; the trailing segment
 * is an HMAC-SHA256 over the payload keyed by JWT_SECRET. Always call this
 * when initiating an OAuth redirect, even with no returnTo, so the callback
 * always has an anti-forgery token to verify. `forUser` ties a round trip that
 * changes an account to the person who started it.
 */
function signState(returnTo: string | null, forUser?: number): string {
  const payload = b64url(
    Buffer.from(
      JSON.stringify({
        r: returnTo ?? "",
        ...(forUser === undefined ? {} : { u: forUser }),
        n: crypto.randomBytes(16).toString("hex"),
        t: Date.now(),
      }),
      "utf8"
    )
  );
  const sig = b64url(crypto.createHmac("sha256", ENV.cookieSecret).update(payload).digest());
  return `${payload}.${sig}`;
}

/**
 * Verify a signed `state`. Returns `{ ok: true, returnTo }` only when the
 * HMAC matches (constant-time compare) AND the state is younger than
 * STATE_TTL_MS. returnTo is re-run through normalizeReturnTo so a forged
 * or off-site path still can't slip through. Any failure returns
 * `{ ok: false }`, which callers treat as a login-CSRF / expired-flow error.
 *
 * A state we signed that is only too old comes back `ok: false, expired: true`
 * with its returnTo, so the person can start again without losing their place.
 * It signs nobody in. Without our signature there is never a returnTo.
 */
function verifyState(state: string | undefined | null): { ok: boolean; expired: boolean; returnTo: string | null; forUser: number | null } {
  const refused = { ok: false, expired: false, returnTo: null, forUser: null };
  if (!state || typeof state !== "string") return refused;
  const dot = state.lastIndexOf(".");
  if (dot <= 0) return refused;
  const payload = state.slice(0, dot);
  const sig = state.slice(dot + 1);
  const expected = b64url(crypto.createHmac("sha256", ENV.cookieSecret).update(payload).digest());
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return refused;
  }
  try {
    const data = JSON.parse(b64urlDecode(payload).toString("utf8")) as { r?: string; t?: number; u?: number };
    if (typeof data.t !== "number") return refused;
    const expired = Date.now() - data.t > STATE_TTL_MS;
    return { ok: !expired, expired, returnTo: normalizeReturnTo(data.r ?? null), forUser: typeof data.u === "number" ? data.u : null };
  } catch {
    return refused;
  }
}

// ─── When a sign-in doesn't finish ───────────────────────────────────────────

/**
 * Send the person to /sign-in, which says what happened in plain words, shows
 * the ways in again and keeps the place they were going (shared/signInProblem.ts
 * has the words). Only the code and a checked same-site path go in the address.
 *
 * /sign-in is a page of the hub. The United Planet and CORE addresses run their
 * own apps and have no such page, so from there it needs the hub's address: the
 * one from the environment, never one from the request.
 */
function backToSignIn(req: Request, res: Response, problem: SignInProblemCode, returnTo: string | null) {
  const elsewhere = isUpHostname(req.hostname) || /^core\./i.test(req.hostname ?? "");
  res.setHeader("Cache-Control", "no-store");
  // Apple posts its answer. 303 makes the browser follow with a GET.
  res.redirect(req.method === "GET" ? 302 : 303, (elsewhere ? ENV.appUrl : "") + signInProblemPath(problem, returnTo));
}

/**
 * Where someone lands once they're in: the page they were going to. A sign-in
 * that began on /sign-in with nowhere to go opens their profile.
 */
function landing(returnTo: string | null, fallback: "/" | "/profile"): string {
  const place = placeAfterSignIn(returnTo);
  return postLoginRedirect(place, returnTo && !place ? "/profile" : fallback);
}

/**
 * Google or Apple sent the person back without signing them in, because they
 * pressed Cancel or for a reason of its own. Returns false when there is an
 * answer to work with. A callback opened with nothing in it is a page for a
 * person and 400 for a script.
 */
function providerSentBack(
  req: Request,
  res: Response,
  provider: "Google" | "Apple",
  answer: { error?: unknown; missing: string | null; returnTo: string | null },
): boolean {
  if (!answer.error && !answer.missing) return false;
  if (!answer.error && !isPageLoad(req)) {
    res.status(400).json({ error: `Missing ${answer.missing}` });
    return true;
  }
  // Google's word for Cancel, then Apple's.
  const cancelled = answer.error === "access_denied" || answer.error === "user_cancelled_authorize";
  if (!cancelled) {
    const said = String(answer.error ?? `no ${answer.missing}`).replace(/[^\w .-]/g, "").slice(0, 60);
    console.warn(`[OAuth] ${provider} sent someone back without signing them in: ${said}`);
  }
  backToSignIn(req, res, cancelled ? "cancelled" : "trouble", answer.returnTo);
  return true;
}

/**
 * Where /api/oauth sends a page load that arrives over the limit
 * (server/_core/index.ts). Setting off, the place is in the address; on the way
 * back from Google it is in the state, and counts only with our signature on it.
 *
 * Apple posts its state in a form, and forms are read after this point, so a
 * return from Apple comes to /sign-in without its place. The sign-in dialogs
 * don't offer Apple today.
 */
export function signInBusyPage(req: Request, res: Response) {
  // Linking GitHub isn't a sign-in: it starts from the profile and ends there.
  if (req.path.toLowerCase().startsWith("/github/")) {
    res.redirect(githubLinkPath("busy"));
    return;
  }
  const comingBack = /\/callback\/?$/i.test(req.path);
  const returnTo = comingBack
    ? verifyState(getQueryParam(req, "state")).returnTo
    : normalizeReturnTo(getQueryParam(req, "returnTo"));
  backToSignIn(req, res, "busy", returnTo);
}

/**
 * Where a spent email link was heading. The row outlives the link by a day
 * (createEmailToken), so someone whose link ran out can still get there. A link
 * that a newer one replaced is gone, and gives null.
 */
async function spentLinkPlace(token: string): Promise<string | null> {
  try {
    const database = await db.getDb();
    if (!database) return null;
    const rows = await database.select({ returnTo: emailTokens.returnTo }).from(emailTokens).where(eq(emailTokens.token, token)).limit(1);
    return normalizeReturnTo(rows[0]?.returnTo);
  } catch (error) {
    console.error("[Auth] could not read where a spent link was heading:", error);
    return null;
  }
}

// ─── Google OAuth ────────────────────────────────────────────────────────────

/**
 * Fetch Google's OAuth token endpoint with a 10s timeout and full error
 * surfacing. On non-2xx we capture Google's response body (typically
 * JSON like `{"error": "invalid_client", "error_description": "..."}`)
 * so Railway logs show exactly what's wrong instead of a bare status code.
 *
 * The most common failure modes seen in production:
 *   - 401 invalid_client : GOOGLE_CLIENT_SECRET on Railway is stale
 *     (rotated in Google Cloud Console without updating Railway), or
 *     has whitespace/newline corruption.
 *   - 401 unauthorized_client : OAuth consent screen not approved for
 *     this client, or grant type not enabled.
 *   - 400 invalid_grant : code already used or expired (>10min stale),
 *     or redirect_uri at /token doesn't match what was used at /auth.
 *   - 400 redirect_uri_mismatch : APP_URL on Railway doesn't match a
 *     registered redirect URI in the Google Cloud Console.
 *
 * See `.ai/docs/security/OPS-PLAYBOOK.md` Procedure 11 for the env-var
 * check + rotation procedure.
 */
async function getGoogleTokens(code: string, redirectUri: string) {
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort("timeout"), 10_000);
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: ENV.googleClientId,
        client_secret: ENV.googleClientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      // Capture the full response body so we know exactly what Google said.
      // Google returns JSON like {"error":"invalid_client","error_description":"..."}.
      // Railway's stdout log parser strips JSON-like substrings, so we replace
      // braces with [[ / ]] and quotes with ` to keep the diagnostic visible.
      const body = await res.text().catch(() => "(unreadable body)");
      const safeBody = body
        .slice(0, 500)
        .replace(/\{/g, "[[")
        .replace(/\}/g, "]]")
        .replace(/"/g, "`");
      throw new Error(
        `Google token exchange failed: status=${res.status} redirectUri=${redirectUri} body=${safeBody}`
      );
    }
    return res.json() as Promise<{ access_token: string; id_token: string }>;
  } finally {
    clearTimeout(timeout);
  }
}

async function getGoogleUserInfo(accessToken: string) {
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort("timeout"), 10_000);
  try {
    const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "(unreadable body)");
      throw new Error(`Google userinfo failed: status=${res.status} body=${body.slice(0, 300)}`);
    }
    return res.json() as Promise<{ id: string; email: string; name: string }>;
  } finally {
    clearTimeout(timeout);
  }
}

// ─── Apple OAuth ─────────────────────────────────────────────────────────────

async function getAppleUserInfo(idToken: string) {
  // Verify Apple's JWT signature using their public JWKS
  try {
    const { createRemoteJWKSet, jwtVerify } = await import("jose");
    const APPLE_JWKS = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));
    const { payload } = await jwtVerify(idToken, APPLE_JWKS, {
      issuer: "https://appleid.apple.com",
      audience: process.env.APPLE_CLIENT_ID,
    });
    return {
      id: payload.sub as string,
      email: payload.email as string | undefined,
    };
  } catch (err) {
    console.error("[Apple OAuth] JWT verification failed:", err);
    throw new Error("Apple authentication failed: invalid token");
  }
}

// ─── GitHub OAuth ────────────────────────────────────────────────────────────

async function getGithubTokens(code: string, redirectUri: string) {
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort("timeout"), 10_000);
  try {
    const res = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "application/json",
      },
      body: new URLSearchParams({
        code,
        client_id: ENV.githubClientId,
        client_secret: ENV.githubClientSecret,
        redirect_uri: redirectUri,
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "(unreadable body)");
      throw new Error(`GitHub token exchange failed: status=${res.status} body=${body.slice(0, 300)}`);
    }
    const data = await res.json() as { access_token?: string; error?: string; error_description?: string };
    if (data.error || !data.access_token) {
      throw new Error(`GitHub token exchange error: ${data.error} — ${data.error_description}`);
    }
    return data as { access_token: string };
  } finally {
    clearTimeout(timeout);
  }
}

async function getGithubUserInfo(accessToken: string) {
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort("timeout"), 10_000);
  try {
    const res = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/vnd.github.v3+json",
      },
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "(unreadable body)");
      throw new Error(`GitHub user info failed: status=${res.status} body=${body.slice(0, 300)}`);
    }
    return res.json() as Promise<{ id: number; login: string; name?: string | null; created_at: string }>;
  } finally {
    clearTimeout(timeout);
  }
}

// ─── Route Registration ───────────────────────────────────────────────────────

export function registerOAuthRoutes(app: Express) {

  // ── Google: Initiate login ──────────────────────────────────────────────────
  // Accepts an optional `?returnTo=<relative-path>` query param. The path is
  // passed through Google's `state` parameter so the callback can redirect
  // the player back to where they started. Server-side state is more robust
  // than sessionStorage on iPhone Safari, where Intelligent Tracking
  // Prevention can drop client storage across the OAuth hop.
  app.get("/api/oauth/google", (req: Request, res: Response) => {
    const redirectUri = `${ENV.appUrl}/api/oauth/google/callback`;
    const returnTo = normalizeReturnTo(getQueryParam(req, "returnTo"));
    const params = new URLSearchParams({
      client_id: ENV.googleClientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      access_type: "offline",
      prompt: "select_account",
    });
    // Always attach a signed state so the callback can verify the round-trip,
    // even when there is no returnTo to carry.
    params.set("state", signState(returnTo));
    res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  });

  // ── Google: Callback ────────────────────────────────────────────────────────
  app.get("/api/oauth/google/callback", async (req: Request, res: Response) => {
    const code = getQueryParam(req, "code") ?? "";
    const { ok: stateOk, expired, returnTo } = verifyState(getQueryParam(req, "state"));
    const error = getQueryParam(req, "error");
    if (providerSentBack(req, res, "Google", { error, missing: code ? null : "code", returnTo })) return;
    // Reject forged/expired state before doing any token work: this is the
    // login-CSRF guard. A valid state proves we minted it within STATE_TTL_MS.
    if (!stateOk) {
      console.warn("[OAuth] Google callback rejected: invalid/expired state");
      backToSignIn(req, res, expired ? "expired" : "trouble", returnTo);
      return;
    }

    try {
      const redirectUri = `${ENV.appUrl}/api/oauth/google/callback`;
      const tokens = await getGoogleTokens(code, redirectUri);
      const userInfo = await getGoogleUserInfo(tokens.access_token);

      const openId = `google:${userInfo.id}`;

      await db.upsertUser({
        openId,
        name: userInfo.name || null,
        email: userInfo.email ?? null,
        loginMethod: "google",
        lastSignedIn: new Date(),
      });

      await linkContributionsBeforeRedirect(openId, userInfo.email ?? null);

      const sessionToken = await sdk.createSessionToken(openId, {
        name: userInfo.name || "",
        expiresInMs: ONE_YEAR_MS,
      });

      // Clear any stale session-cookie variants (host-only, no-leading-dot,
      // sameSite=none from prior deploys) before setting the fresh one. Without
      // this, browsers that accumulated multiple `app_session_id` cookies
      // across deploys send all of them on the next request and the server
      // reads whichever one the browser ordered first, which may not be ours.
      clearAllSessionCookies(req, res);
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });
      res.redirect(302, landing(returnTo, "/"));
    } catch (error) {
      // Log the full error chain so Railway logs surface what Google said.
      // Common cases (see getGoogleTokens jsdoc): stale GOOGLE_CLIENT_SECRET,
      // redirect_uri mismatch, code already used.
      const message = error instanceof Error ? error.message : String(error);
      console.error("[OAuth] Google callback failed:", message);
      // The cause stays in the log. The person gets a sentence they can use.
      backToSignIn(req, res, "trouble", returnTo);
    }
  });

  // ── Apple: Initiate login ───────────────────────────────────────────────────
  app.get("/api/oauth/apple", (req: Request, res: Response) => {
    const redirectUri = `${ENV.appUrl}/api/oauth/apple/callback`;
    const returnTo = normalizeReturnTo(getQueryParam(req, "returnTo"));
    const params = new URLSearchParams({
      client_id: ENV.appleClientId,
      redirect_uri: redirectUri,
      response_type: "code id_token",
      response_mode: "form_post",
      scope: "name email",
    });
    params.set("state", signState(returnTo));
    res.redirect(`https://appleid.apple.com/auth/authorize?${params}`);
  });

  // ── Apple: Callback ─────────────────────────────────────────────────────────
  app.post("/api/oauth/apple/callback", async (req: Request, res: Response) => {
    const idToken = req.body?.id_token;
    const userJson = req.body?.user; // only sent on first login
    const rawState = typeof req.body?.state === "string" ? req.body.state : undefined;
    const { ok: stateOk, expired, returnTo } = verifyState(rawState);
    if (providerSentBack(req, res, "Apple", { error: req.body?.error, missing: idToken ? null : "id_token", returnTo })) return;
    // Login-CSRF guard: reject forged/expired state before verifying the token.
    if (!stateOk) {
      console.warn("[OAuth] Apple callback rejected: invalid/expired state");
      backToSignIn(req, res, expired ? "expired" : "trouble", returnTo);
      return;
    }

    try {
      const appleUser = await getAppleUserInfo(idToken);
      const openId = `apple:${appleUser.id}`;

      // Apple sends name only on the very first login
      let name: string | null = null;
      if (userJson) {
        try {
          const parsed = JSON.parse(userJson);
          const fn = parsed?.name?.firstName ?? "";
          const ln = parsed?.name?.lastName ?? "";
          name = [fn, ln].filter(Boolean).join(" ") || null;
        } catch {}
      }

      await db.upsertUser({
        openId,
        name,
        email: appleUser.email ?? null,
        loginMethod: "apple",
        lastSignedIn: new Date(),
      });

      await linkContributionsBeforeRedirect(openId, appleUser.email ?? null);

      const sessionToken = await sdk.createSessionToken(openId, {
        name: name || "",
        expiresInMs: ONE_YEAR_MS,
      });

      // See Google callback above for rationale on the multi-variant clear.
      clearAllSessionCookies(req, res);
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });
      res.redirect(302, landing(returnTo, "/"));
    } catch (error) {
      console.error("[OAuth] Apple callback failed", error);
      backToSignIn(req, res, "trouble", returnTo);
    }
  });

  // ── GitHub: Link account (requires existing session; not a login flow) ─────
  // The player clicks "Link GitHub" on their profile and goes to GitHub with a
  // signed state that names them. This is NOT a login flow: they must already
  // be signed in, and be the same person when they come back. On success, we
  // write githubHandle + githubId to player_profiles.
  const signedIn = (req: Request) => sdk.authenticateRequest(req).catch(() => null);
  app.get("/api/oauth/github/link", async (req: Request, res: Response) => {
    const redirectUri = `${ENV.appUrl}/api/oauth/github/callback`;
    if (!ENV.githubClientId) {
      // Redirect back to the profile with an error rather than dumping raw JSON,
      // so the player lands where they started with a clear message.
      res.redirect(githubLinkPath("not_configured"));
      return;
    }
    const user = await signedIn(req);
    if (!user) {
      res.redirect(githubLinkPath("auth_required"));
      return;
    }
    const params = new URLSearchParams({
      client_id: ENV.githubClientId,
      redirect_uri: redirectUri,
      scope: "read:user",
    });
    params.set("state", signState(null, user.id));
    res.redirect(`https://github.com/login/oauth/authorize?${params}`);
  });

  // ── GitHub: Callback (account linking only) ─────────────────────────────────
  app.get("/api/oauth/github/callback", async (req: Request, res: Response) => {
    const code = getQueryParam(req, "code");
    if (!code) {
      res.redirect(githubLinkPath("no_code"));
      return;
    }
    // Reject forged/expired state before doing any token work.
    const { ok: stateOk, forUser } = verifyState(getQueryParam(req, "state"));
    if (!stateOk) {
      res.redirect(githubLinkPath("bad_state"));
      return;
    }
    // Only links, never signs in: the person here has to be the one who set out.
    // (Until 2026-12-23 this looked for the sign-in in req.cookies, which
    // nothing fills, so linking never finished for anybody.)
    const user = await signedIn(req);
    if (!user) {
      res.redirect(githubLinkPath("auth_required"));
      return;
    }
    if (user.id !== forUser) {
      res.redirect(githubLinkPath("other_account"));
      return;
    }
    try {
      const redirectUri = `${ENV.appUrl}/api/oauth/github/callback`;
      const tokens = await getGithubTokens(code, redirectUri);
      const ghUser = await getGithubUserInfo(tokens.access_token);
      const outcome = await db.linkGithubToProfile(user.id, {
        githubId: ghUser.id,
        githubHandle: ghUser.login,
        githubLinkedAt: new Date(),
      });
      res.redirect(githubLinkPath(outcome));
    } catch (err) {
      // The cause stays in the log. The person gets a sentence they can use.
      console.error("[OAuth] GitHub callback failed:", err);
      res.redirect(githubLinkPath("failed"));
    }
  });

  // ── Email magic link: Request ───────────────────────────────────────────────
  app.post("/api/auth/email/request", async (req: Request, res: Response) => {
    // Our own sign-in form sends JSON. A plain HTML form on another site can
    // only send urlencoded or multipart bodies without a CORS preflight, so
    // refusing everything but JSON (and anything a browser marks cross-site)
    // stops a hostile page from firing sign-in emails, each of which also
    // cancels the person's earlier unused link, from its visitors' browsers.
    if (req.get("sec-fetch-site") === "cross-site") {
      res.status(403).json({ error: "Cross-site request refused" });
      return;
    }
    if (!req.is("application/json")) {
      res.status(415).json({ error: "Send the request as JSON" });
      return;
    }
    const { email, returnTo: rawReturnTo } = req.body as { email?: string; returnTo?: unknown };
    if (!email || typeof email !== "string" || !email.includes("@")) {
      res.status(400).json({ error: "Valid email required" });
      return;
    }

    // Three links per inbox per 15 minutes, whatever network asks. Case,
    // spaces, a "+tag" and Gmail's dots don't make a new inbox. Checked
    // before a token is made, so a refused request cancels nobody's earlier
    // link, and refused requests never count, so nobody can keep an inbox
    // locked out by asking over and over.
    const limit = await checkKeyedLimit(emailLinkLimitKey(email), EMAIL_LINK_LIMIT_MAX, EMAIL_LINK_LIMIT_WINDOW_MS);
    if (!limit.allowed) {
      const retrySeconds = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
      const minutes = Math.max(1, Math.ceil(limit.retryAfterMs / 60_000));
      res.set("Retry-After", String(retrySeconds));
      res.status(429).json({ error: EMAIL_LINK_LIMIT(minutes) });
      return;
    }

    try {
      const token = nanoid(32);
      const expiresAt = new Date(Date.now() + SIGN_IN_LASTS_MINUTES * 60 * 1000);

      // Where the link should open after sign-in. Kept server-side next to the
      // token so the emailed URL carries nothing a person could hand-edit. Only
      // a same-site path survives normalizeReturnTo; anything else is dropped
      // and verify falls back to /profile.
      const returnTo = normalizeReturnTo(typeof rawReturnTo === "string" ? rawReturnTo : null);

      await db.createEmailToken({ email: email.toLowerCase().trim(), token, expiresAt, returnTo });

      const verifyUrl = `${ENV.appUrl}/api/auth/email/verify?token=${token}`;

      const result = await sendEmail({
        // Its own hourly budget: campaign notices can never use up the cap
        // and stop people signing in (server/_core/email.ts).
        budget: 'auth',
        to: email,
        // In the name of the site they asked from.
        ...signInEmail(verifyUrl, returnTo),
      });

      if (!result.id) {
        res.status(500).json({ error: "Failed to send login email" });
        return;
      }

      res.json({ success: true });
    } catch (error) {
      console.error("[Auth] Email magic link failed:", error);
      res.status(500).json({ error: "Failed to send login email" });
    }
  });

  // ── Email magic link: Verify ────────────────────────────────────────────────
  app.get("/api/auth/email/verify", async (req: Request, res: Response) => {
    const token = getQueryParam(req, "token");
    if (!token) {
      // A mail app can cut a long link short.
      backToSignIn(req, res, "link", null);
      return;
    }

    let returnTo: string | null = null;
    try {
      const emailToken = await db.findAndConsumeEmailToken(token);
      if (!emailToken) {
        backToSignIn(req, res, "link", await spentLinkPlace(token));
        return;
      }
      // Re-checked here as well as at request time, so a row written any other
      // way still cannot send anyone off-site.
      returnTo = normalizeReturnTo(emailToken.returnTo);

      const openId = `email:${emailToken.email}`;

      await db.upsertUser({
        openId,
        email: emailToken.email,
        loginMethod: "email",
        lastSignedIn: new Date(),
      });

      // Link any pending role invites sent to this email to the now-real user.
      try {
        const database = await db.getDb();
        const linkedUser = await db.getUserByOpenId(openId);
        if (database && linkedUser?.id) {
          await linkPendingMembersByEmail(database, linkedUser.id, emailToken.email);
        }
      } catch (e) {
        console.error("[Auth] pending-invite link failed:", e);
      }

      await linkContributionsBeforeRedirect(openId, emailToken.email);

      const sessionToken = await sdk.createSessionToken(openId, {
        name: "",
        expiresInMs: ONE_YEAR_MS,
      });

      // See Google callback above for rationale on the multi-variant clear.
      clearAllSessionCookies(req, res);
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });
      // Back to the page the person asked from.
      res.redirect(302, landing(returnTo, "/profile"));
    } catch (error) {
      console.error("[Auth] Email verify failed:", error);
      backToSignIn(req, res, "trouble", returnTo);
    }
  });
}
