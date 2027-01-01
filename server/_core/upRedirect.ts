/**
 * Where sign-in lands when it started in the United Planet app (ADR-81) or on
 * the church's site.
 *
 * Google, Apple and the email link all call back to regencivics.earth, and
 * normalizeReturnTo only keeps same-site paths, so a sign-in from the UP app
 * carries a /up/... return path. On the main host that path renders the UP
 * app already. When UP_SITE_ORIGIN is set, the person goes to the UP host
 * instead: one fixed origin from the environment, never a value from the
 * request, so this cannot become an open redirect.
 *
 * The church's site (core.regencivics.earth) carries /church/... the same way,
 * and its origin is a constant. The hub has no pages under /church, so that one
 * always goes to the church's host.
 */

import { CHURCH_ORIGIN, CHURCH_PATH_BASE, normalizeReturnTo } from "@shared/oauthReturnTo";
import { isUpBasePath, UP_PATH_BASE } from "@shared/upRoutes";
import { ENV } from "./env";

/**
 * The same page on the other host, with the base taken off. What is left is a
 * new path, so it is checked again: /church/api/... must not reach /api/... over
 * there. A path that fails opens that host's home page.
 */
function onHost(origin: string, base: string, target: string): string {
  const rest = target.slice(base.length);
  return origin + (normalizeReturnTo(rest.startsWith("/") ? rest : "/" + rest) ?? "/");
}

export function postLoginRedirect(returnTo: string | null, fallback: string, upSiteOrigin: string = ENV.upSiteOrigin): string {
  const target = returnTo ?? fallback;
  const pathOnly = target.split(/[?#]/)[0] ?? "";
  if (pathOnly === CHURCH_PATH_BASE || pathOnly.startsWith(CHURCH_PATH_BASE + "/")) {
    return onHost(CHURCH_ORIGIN, CHURCH_PATH_BASE, target);
  }
  if (!upSiteOrigin || !isUpBasePath(pathOnly)) return target;
  return onHost(upSiteOrigin, UP_PATH_BASE, target);
}
