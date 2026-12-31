/**
 * The newest Village OS release, for the download links on /village-os
 * (Rye, 2026-12-31: the download follows the newest release; ADR-104).
 *
 * GitHub is asked at start and once an hour, never while somebody waits: the
 * links read what was last heard, and before that the release this code was
 * reviewed with (VILLAGE_OS_RELEASE). A release counts only when its number is
 * plain (1.2.3), it is not older than that one, and it carries its starter
 * kit. The setup prompt a founder pastes into an AI assistant does NOT follow:
 * it is read by commit, because it lands where commands can be run.
 */
import { VILLAGE_OS_RELEASE } from "@shared/villageOsOffer";
import { logger } from "../_core/logger";

const log = logger("village-os-release");

const LATEST_URL = "https://api.github.com/repos/ReGen-Civics/village-os/releases/latest";
const EVERY_MS = 60 * 60 * 1000;

let heard: string | null = null;

/** The release the links lead to. */
export const newestVillageOsRelease = (): string => heard ?? VILLAGE_OS_RELEASE;

const numbers = (v: string) => v.split(".").map(Number);
const older = (a: string, b: string) => {
  const [x, y] = [numbers(a), numbers(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i];
  return false;
};

/** The release number in GitHub's answer, or null when it isn't one the links may lead to. */
export function releaseFrom(answer: unknown): string | null {
  const a = answer as { tag_name?: unknown; draft?: unknown; prerelease?: unknown; assets?: unknown } | null;
  const version = typeof a?.tag_name === "string" ? /^v(\d{1,4}\.\d{1,4}\.\d{1,4})$/.exec(a.tag_name)?.[1] : undefined;
  if (!version || a?.draft || a?.prerelease || older(version, VILLAGE_OS_RELEASE)) return null;
  const kit = `village-os-starter-${version}.zip`;
  return Array.isArray(a?.assets) && a.assets.some((f) => (f as { name?: unknown } | null)?.name === kit) ? version : null;
}

export async function askForNewestRelease(fetcher: typeof fetch = fetch): Promise<void> {
  try {
    const res = await fetcher(LATEST_URL, {
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: { accept: "application/vnd.github+json", "user-agent": "ReGenCivicsVillageOs/1.0" },
    });
    const version = res.ok ? releaseFrom(await res.json()) : null;
    if (version) heard = version;
    else log.warn("no usable release in GitHub's answer; the links keep the last one", { status: res.status, release: newestVillageOsRelease() });
  } catch (err) {
    log.warn("GitHub did not answer; the links keep the last release", { error: String(err), release: newestVillageOsRelease() });
  }
}

/** Called once, when the server starts. */
export function followVillageOsReleases(): void {
  void askForNewestRelease();
  setInterval(() => void askForNewestRelease(), EVERY_MS).unref();
}
