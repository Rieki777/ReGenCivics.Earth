/**
 * Where the United Planet app answers, and its route table (ADR-81).
 *
 * The app mounts at the root of up.regencivics.earth (any host starting
 * "up."), and under /up on every other host, so regencivics.earth/up works
 * before the up. DNS record exists and is where sign-in returns. The client
 * (client/src/App.tsx) and the server (server/_core/vite.ts) both read this
 * file, so the two can never disagree about what is a UP page.
 *
 * Patterns are wouter syntax relative to the UP root. Data only.
 */

import { pictureAddress } from "./pictureAddress";

export const UP_PATH_BASE = "/up";

/**
 * United Planet's own address. The same pages also answer under
 * regencivics.earth/up, where sign-in returns, so every page names this one as
 * the address to list and share.
 */
export const UP_ORIGIN = "https://up.regencivics.earth";

const UP_BRAND_ASSETS = "https://assets.regencivics.earth/up/brand/";

/** A brand image from R2 at the width it shows (ADR-95). */
export function upBrandImg(file: string, width: number): string {
  return pictureAddress(UP_BRAND_ASSETS + file, width) ?? UP_BRAND_ASSETS + file;
}

/** The nav's links, in order. The app's nav and the server's first paint both read this. */
export const UP_NAV: readonly { href: string; label: string }[] = [
  { href: "/quests", label: "Quests" },
  { href: "/games", label: "Games" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/embassies", label: "Embassies" },
];

export const UP_ROUTE_PATTERNS: readonly string[] = [
  "/",
  "/quests",
  "/quests/:slug",
  "/quests/:slug/council",
  "/leagues/:league",
  "/upgrades/:slug",
  "/games",
  "/how-it-works",
  "/embassies",
  "/passport",
  "/invite/:token",
  "/join/:code",
  "/curate",
  "/contributions",
  "/council-invitation",
  "/partner",
] as const;

/** True for up.regencivics.earth, up.localhost and any host starting "up.". Ports ignored. */
export function isUpHostname(host: string | null | undefined): boolean {
  if (!host) return false;
  const hostname = String(host).split(":")[0]!.trim().toLowerCase();
  return hostname.startsWith("up.");
}

/** True when a path on a non-UP host belongs to the UP app (/up or /up/...). */
export function isUpBasePath(path: string): boolean {
  return path === UP_PATH_BASE || path.startsWith(UP_PATH_BASE + "/");
}

/**
 * The path inside the UP app for a request, or null when the request is not
 * for the UP app at all.
 */
export function upAppPath(host: string | null | undefined, path: string): string | null {
  const clean = path.split("?")[0]!.split("#")[0]!;
  if (isUpHostname(host)) return clean.replace(/\/$/, "") || "/";
  if (isUpBasePath(clean)) return clean.slice(UP_PATH_BASE.length).replace(/\/$/, "") || "/";
  return null;
}

function patternToRegex(pattern: string): RegExp {
  if (pattern === "/") return /^\/$/;
  const source = pattern
    .split("/")
    .map((seg) => (seg.startsWith(":") ? "[^/]+" : seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
    .join("/");
  return new RegExp(`^${source}$`);
}

const COMPILED = UP_ROUTE_PATTERNS.map(patternToRegex);

/** Does the UP app have a page at this path (relative to the UP root)? */
export function matchesUpRoute(appPath: string): boolean {
  return COMPILED.some((re) => re.test(appPath));
}
