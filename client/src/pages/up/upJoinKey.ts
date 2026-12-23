/**
 * Where a personal invitation code (/join/...) waits until its visitor signs in
 * (ADR-81). It decides who is credited with inviting them, so it keeps for an
 * hour and is read once: it had no end until 2026-12-23, and on a shared tablet
 * the next person to sign in was credited to someone they had never met.
 */
export const UP_JOIN_KEY = "up:join-code";
const KEEP_MS = 60 * 60 * 1000;
const CODE_RE = /^[A-Za-z0-9_-]{6,24}$/;

export const isJoinCode = (code: unknown): code is string => typeof code === "string" && CODE_RE.test(code);

export function rememberJoinCode(code: string, now: number = Date.now()): void {
  if (!isJoinCode(code)) return;
  try {
    localStorage.setItem(UP_JOIN_KEY, JSON.stringify({ code, at: now }));
  } catch {
    /* storage blocked: the code is recorded only if they sign in on this page */
  }
}

/** The waiting code, once. A code kept before the limit has no time on it, so it is dropped. */
export function takeJoinCode(now: number = Date.now()): string | null {
  try {
    const raw = localStorage.getItem(UP_JOIN_KEY);
    if (raw === null) return null;
    localStorage.removeItem(UP_JOIN_KEY);
    const kept = JSON.parse(raw) as { code?: unknown; at?: unknown } | null;
    if (!kept || !isJoinCode(kept.code) || typeof kept.at !== "number") return null;
    const age = now - kept.at;
    return age >= 0 && age <= KEEP_MS ? kept.code : null;
  } catch {
    return null;
  }
}
