/**
 * Outside companies: which ones a page asks for something before anybody
 * presses anything. Asking tells them who is looking and lets them set
 * cookies, so it waits for a press.
 *
 * What slipped past before (24 Dec 2026): /land and /play each ran a hidden
 * YouTube player just to print a film's length, /blog opened one outright, and
 * /quest asked a location service where it was read. Each page passed every
 * check, because nothing here looked at who it talked to.
 *
 * Call watchOutsideHosts(page) before the page loads and outsideContacts(page)
 * once it is measured, scrolling included: a player that starts when its film
 * comes near is only heard on the way down. What a page asks for after a press
 * (a click, a tap, Enter or Space) was asked for by the visitor, so it is not
 * counted.
 */

/** Hosts a page may ask on its own, each with the reason. Keep it short. */
const ALLOWED = [
  { host: "regencivics.earth", why: "ours, with every address under it" },
  { host: "i.ytimg.com", why: "a film's still picture; it sets no cookie" },
  { host: "img.youtube.com", why: "the same still pictures, at an older address" },
  { host: "server.arcgisonline.com", why: "the satellite tiles under our maps" },
  { host: "zeffy.com", why: "the church's giving form, on the one page people open to give (ADR-19)" },
];

const allowed = (host) => ALLOWED.some((a) => host === a.host || host.endsWith(`.${a.host}`));
const watched = new WeakMap();

function addressOf(url) {
  try {
    const u = new URL(url);
    return /^(https?|wss?):$/.test(u.protocol) ? u : null; // not data:, blob: or about:
  } catch {
    return null;
  }
}

function loadsThePage(req, page) {
  try {
    return req.isNavigationRequest() && req.frame() === page.mainFrame();
  } catch {
    return false; // a frame that is still being made
  }
}

export async function watchOutsideHosts(page) {
  const w = { own: null, pressed: false, hosts: new Map() };
  watched.set(page, w);
  const heard = (url, what) => {
    const at = addressOf(url);
    if (!at || w.pressed || at.hostname === w.own || allowed(at.hostname) || w.hosts.has(at.hostname)) return;
    w.hosts.set(at.hostname, `${what} ${at.pathname}`.slice(0, 80));
  };
  page.on("request", (req) => {
    if (loadsThePage(req, page)) {
      // A fresh load is a page nobody has pressed yet.
      w.own = addressOf(req.url())?.hostname ?? null;
      w.pressed = false;
      return;
    }
    heard(req.url(), req.resourceType());
  });
  page.on("websocket", (socket) => heard(socket.url(), "websocket"));
  await page.exposeFunction("__auditPressed", () => { w.pressed = true; });
  await page.addInitScript(() => {
    // Capture, on the window: heard before the page's own handlers act on it.
    const heardPress = (e) => {
      if (e.isTrusted && (e.type === "pointerdown" || e.key === "Enter" || e.key === " ")) window.__auditPressed();
    };
    window.addEventListener("pointerdown", heardPress, true);
    window.addEventListener("keydown", heardPress, true);
  });
}

/** Each outside company asked before a press, as findings. */
export async function outsideContacts(page) {
  const w = watched.get(page);
  if (!w) return [];
  // A preconnect asks for nothing and still opens a line to the company, and
  // the browser reports no request for it.
  const hints = await page.evaluate(() => [...document.querySelectorAll('link[rel~="preconnect"]')].map((l) => l.href));
  for (const href of hints) {
    const at = addressOf(href);
    if (at && at.hostname !== w.own && !allowed(at.hostname) && !w.hosts.has(at.hostname)) w.hosts.set(at.hostname, "a preconnect");
  }
  return [...w.hosts].map(([host, what]) => `outside company: ${host} hears from this page before anybody presses anything (${what})`);
}
