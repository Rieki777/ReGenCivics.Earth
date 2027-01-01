/** Where the walk's site, mailbox and pictures live. All on this machine. */
import path from "node:path";
import { fileURLToPath } from "node:url";

export const BASE = "http://localhost:3999";
export const MAIL = "http://127.0.0.1:3998";
/** What people upload (storage.mjs). */
export const STORAGE = "http://127.0.0.1:3996";
/** Signs the walk's own sessions. It protects nothing: the site it opens lives for one run. */
export const SECRET = process.env.JWT_SECRET || "ci-test-secret";
export const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "out");

/** A step slower than this fails: it is about when a person starts to wonder. */
export const SLOW_MS = 5000;

export const SCREENS = {
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
  // The same phone with its browser's bars showing, which is how most people
  // see a page. A quest's window that held on the tall one had 64 pixels left
  // for the quest's own words here (2026-12-23).
  short: { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
  computer: { viewport: { width: 1280, height: 850 } },
};
/** What people read for each. */
export const SCREEN_NAMES = { phone: "Phone", short: "Phone, browser bars showing", computer: "Computer" };

/** Read for its public pictures only (serve.mjs). */
export const LIVE_SITE = "https://regencivics.earth";

/**
 * A database made for walks: on this machine, and named for it. The address
 * alone is not enough. A tunnel to the live database also answers here, and so
 * does the scratch database other people's work lives in.
 */
export function madeForWalks(url) {
  try {
    const { hostname, pathname } = new URL(url);
    return ["127.0.0.1", "localhost", "[::1]"].includes(hostname) && /^\/(regen_ci|\w*walk\w*)$/.test(pathname);
  } catch {
    return false;
  }
}
