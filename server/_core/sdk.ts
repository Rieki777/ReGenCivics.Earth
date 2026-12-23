import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { ForbiddenError } from "@shared/_core/errors";
/** Inline cookie parser, avoids CJS/ESM interop issues with the `cookie` package. */
function parseCookieHeader(str: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!str) return result;
  for (const pair of str.split(";")) {
    const idx = pair.indexOf("=");
    if (idx < 0) continue;
    const key = pair.substring(0, idx).trim();
    let val = pair.substring(idx + 1).trim();
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    try { result[key] = decodeURIComponent(val); } catch { result[key] = val; }
  }
  return result;
}
import type { Request } from "express";
import { SignJWT, jwtVerify } from "jose";
import type { User } from "../../drizzle/schema";
import * as db from "../db";
import { ENV } from "./env";

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

export type SessionPayload = {
  openId: string;
  appId: string;
  name: string;
};

class SDKServer {
  private parseCookies(cookieHeader: string | undefined) {
    if (!cookieHeader) return new Map<string, string>();
    const parsed = parseCookieHeader(cookieHeader);
    return new Map(Object.entries(parsed));
  }

  private getSessionSecret() {
    const secret = ENV.cookieSecret;
    return new TextEncoder().encode(secret);
  }

  async createSessionToken(
    openId: string,
    options: { expiresInMs?: number; name?: string } = {}
  ): Promise<string> {
    return this.signSession(
      { openId, appId: ENV.appId, name: options.name || "" },
      options
    );
  }

  async signSession(
    payload: SessionPayload,
    options: { expiresInMs?: number } = {}
  ): Promise<string> {
    const issuedAt = Date.now();
    const expiresInMs = options.expiresInMs ?? ONE_YEAR_MS;
    const expirationSeconds = Math.floor((issuedAt + expiresInMs) / 1000);
    const secretKey = this.getSessionSecret();

    return new SignJWT({
      openId: payload.openId,
      appId: payload.appId,
      name: payload.name,
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setExpirationTime(expirationSeconds)
      .sign(secretKey);
  }

  async verifySession(
    cookieValue: string | undefined | null
  ): Promise<{ openId: string; appId: string; name: string } | null> {
    if (!cookieValue) {
      console.warn("[Auth] Missing session cookie");
      return null;
    }

    try {
      const secretKey = this.getSessionSecret();
      const { payload } = await jwtVerify(cookieValue, secretKey, {
        algorithms: ["HS256"],
      });
      const { openId, appId, name } = payload as Record<string, unknown>;

      // Only `openId` is the actual authentication identifier. `appId` and
      // `name` are JWT payload metadata that nothing downstream consumes —
      // gating sign-in on either of them silently rejected every session
      // when VITE_APP_ID wasn't set on Railway. This was the bug Rye flagged
      // as "Sign in still broken!" on 2026-04-24: returning users had a
      // valid cookie but verifySession was throwing it away because
      // appId was the empty string.
      if (!isNonEmptyString(openId)) {
        console.warn("[Auth] Session payload missing openId");
        return null;
      }

      return {
        openId,
        appId: typeof appId === "string" ? appId : "",
        name: typeof name === "string" ? name : "",
      };
    } catch (error) {
      console.warn("[Auth] Session verification failed", String(error));
      return null;
    }
  }

  async authenticateRequest(req: Request): Promise<User> {
    const cookies = this.parseCookies(req.headers.cookie);
    const sessionCookie = cookies.get(COOKIE_NAME);
    const session = await this.verifySession(sessionCookie);

    if (!session) {
      throw ForbiddenError("Invalid session cookie");
    }

    const user = await db.getUserByOpenId(session.openId);

    if (!user) {
      throw ForbiddenError("User not found");
    }

    noteSeen(user);
    return user;
  }
}

const SEEN_EVERY_MS = 10 * 60 * 1000;
const seenAt = new Map<number, number>();

/**
 * Writes down that this person is here, at most every ten minutes, and nobody
 * waits for it. It used to be written, and waited for, on every single request.
 */
function noteSeen(user: User, now = Date.now()): void {
  if (now - (seenAt.get(user.id) ?? 0) < SEEN_EVERY_MS) return;
  seenAt.set(user.id, now);
  // Started from a promise, so whatever goes wrong here stays here.
  void Promise.resolve()
    .then(() => db.upsertUser({ openId: user.openId, lastSignedIn: new Date(now) }))
    .catch((err) => {
      seenAt.delete(user.id);
      console.error("[Auth] could not note when someone was last here:", err);
    });
}

export const sdk = new SDKServer();
