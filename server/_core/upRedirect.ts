/**
 * Where sign-in lands when it started in the United Planet app (ADR-81).
 *
 * Google, Apple and the email link all call back to regencivics.earth, and
 * normalizeReturnTo only keeps same-site paths, so a sign-in from the UP app
 * carries a /up/... return path. On the main host that path renders the UP
 * app already. When UP_SITE_ORIGIN is set, the person goes to the UP host
 * instead: one fixed origin from the environment, never a value from the
 * request, so this cannot become an open redirect.
 */

import { isUpBasePath, UP_PATH_BASE } from "@shared/upRoutes";
import { ENV } from "./env";

export function postLoginRedirect(returnTo: string | null, fallback: string, upSiteOrigin: string = ENV.upSiteOrigin): string {
  const target = returnTo ?? fallback;
  if (!upSiteOrigin) return target;
  const pathOnly = target.split(/[?#]/)[0] ?? "";
  if (!isUpBasePath(pathOnly)) return target;
  const rest = target.slice(UP_PATH_BASE.length);
  return upSiteOrigin + (rest.startsWith("/") ? rest : "/" + rest);
}
