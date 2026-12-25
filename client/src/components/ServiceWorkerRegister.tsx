/**
 * Service Worker Registration Component
 * Registers the service worker and handles updates.
 *
 * The generated worker calls skipWaiting() and clientsClaim(), which fires
 * controllerchange on a brand-new visit too. That first claim is not an
 * update. A later claim, while a controller was already running, is one.
 *
 * An update reloads the page at once only when that costs nothing. While a
 * field has the focus, dictation is listening, or a field holds words the
 * person typed and hasn't sent (client/src/lib/unsentWords.ts), it waits: a
 * button offers the new version, and the page reloads by itself when the
 * person goes to another page, or hides the tab, with nothing unsent. Until
 * 2026-12-23 only the week board waited, and a half-written forum post was
 * reloaded away when someone came back to the tab after a deploy. Somebody who
 * is reading waits as well, without a button (`quiet`). The rule is in
 * serviceWorkerReload.ts; scripts/check-sw-upgrade.mjs runs it in a real
 * browser.
 *
 * Registration is navigator.serviceWorker.register("/sw.js"). The Vite PWA
 * plugin is set to injectRegister: false so it does not also inject
 * registerSW.js, which reloads on every update and would skip this hold.
 * Importing virtual:pwa-register pulls workbox-window into the app bundle
 * and the production build cannot resolve it.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { isReading } from "@/lib/keepPlace";
import { afterPageIdle } from "@/lib/pageIdle";
import { somethingPlays } from "@/lib/playing";
import { dictationListening, hasLosableWork, hasUnsentWords, writingFieldFocused } from "@/lib/unsentWords";
import {
  controllerReloadAction,
  offerCanLoseWork,
  quietMomentReload,
  SW_LATER_LABEL,
  SW_LOSE_LABEL,
  SW_REFRESH_LABEL,
  SW_UNSENT_LINE,
  UPDATE_READY_EVENT,
  PAGE_GONE_EVENT,
  mayReloadForMissingFile,
  reloadWouldCost,
  type Holding,
} from "./serviceWorkerReload";

const holding = (): Holding => ({
  fieldFocused: writingFieldFocused(),
  dictationListening: dictationListening(),
  unsentWords: hasUnsentWords(),
  losableWork: hasLosableWork(),
  playing: somethingPlays(),
});

/**
 * A dialog, sheet or drawer is open: the offer waits until it closes. Shown
 * over an open sheet, a tap on it counted as a tap outside the sheet, which
 * closed it and lost the note written there.
 */
const dialogOpen = () =>
  document.querySelector(
    '[data-slot="dialog-content"], [data-slot="alert-dialog-content"], [data-slot="sheet-content"], [data-slot="drawer-content"], [data-vaul-drawer], [role="alertdialog"], [aria-modal="true"]',
  ) !== null;

let refreshing = false;
/** False with no signal: the browser's own "no internet" would take the page's place. */
function reload(): boolean {
  if (!navigator.onLine) return false;
  if (refreshing) return true;
  refreshing = true;
  window.location.reload();
  return true;
}

/**
 * Where the offer appears: at the top, under the header, clear of the
 * phone's tab bar and the cookie strip at the bottom. It is always in the
 * page, empty until there is something to say, so screen readers announce
 * the sentence when it arrives. The wrapper is fixed, not the buttons: the
 * hub's touch rule makes every button relative.
 */
export function UpdateOfferRegion({ children }: { children?: ReactNode }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 z-[100001] flex justify-center px-4 pointer-events-none top-[calc(env(safe-area-inset-top,0px)+4.5rem)]"
    >
      {children}
    </div>
  );
}

const FOCUS = "outline-none focus-visible:ring-4 focus-visible:ring-[#ffd700] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a1f14]";

/**
 * The offer of the new version. With nothing to lose it is one tap. When
 * something is unsent it says so and takes two steps: Later folds it away
 * (the update then comes on the next page), and the refresh says what it
 * costs.
 */
export function UpdateOffer({ canLoseWork, onRefresh, onLater }: { canLoseWork: boolean; onRefresh: () => void; onLater: () => void }) {
  if (!canLoseWork) {
    return (
      <button
        type="button"
        onClick={onRefresh}
        className={`pointer-events-auto min-h-11 rounded-xl border-2 border-[#7dd87d] bg-[#0a1f14] px-4 py-2 text-[15px] font-extrabold leading-snug text-[#f0ebe3] shadow-lg ${FOCUS}`}
        style={{ fontFamily: "Nunito, system-ui, sans-serif" }}
      >
        {SW_REFRESH_LABEL}
      </button>
    );
  }
  return (
    <div
      className="pointer-events-auto max-w-md rounded-xl border-2 border-[#7dd87d] bg-[#0a1f14] px-4 py-3 text-[#f0ebe3] shadow-lg"
      style={{ fontFamily: "Nunito, system-ui, sans-serif" }}
    >
      <p className="text-[15px] font-bold leading-snug">{SW_UNSENT_LINE}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onLater}
          className={`min-h-11 rounded-lg bg-[#7dd87d] px-4 py-2 text-[15px] font-extrabold text-[#0a1f14] ${FOCUS}`}
        >
          {SW_LATER_LABEL}
        </button>
        <button
          type="button"
          onClick={onRefresh}
          className={`min-h-11 rounded-lg border-2 border-[#f0ebe3] px-4 py-2 text-[15px] font-bold text-[#f0ebe3] ${FOCUS}`}
        >
          {SW_LOSE_LABEL}
        </button>
      </div>
    </div>
  );
}

export function ServiceWorkerRegister() {
  const [updateReady, setUpdateReady] = useState(false);
  const [folded, setFolded] = useState(false);
  /** The update waits for a reader, who has nothing to finish: no button. */
  const [quiet, setQuiet] = useState(false);
  const [canLoseWork, setCanLoseWork] = useState(false);
  const [waitingOnDialog, setWaitingOnDialog] = useState(false);
  const [location] = useLocation();
  const firstLocation = useRef(location);

  // The page was replaced by the error screen because its file is gone:
  // reload as soon as nothing is held, once per page and half-minute, so a
  // page that can't load doesn't reload over and over. It is about that page
  // alone: tied to its path, because a flag cleared on every change of page was
  // cleared in the same breath when somebody opened a missing page twice.
  const pageGone = useRef<string | null>(null);
  useEffect(() => {
    const onGone = () => {
      pageGone.current = window.location.pathname;
      setUpdateReady(true);
    };
    window.addEventListener(PAGE_GONE_EVENT, onGone);
    return () => window.removeEventListener(PAGE_GONE_EVENT, onGone);
  }, []);
  useEffect(() => {
    // A piece of the page that failed to load after a deploy (main.tsx) asks
    // for the same offer when reloading would cost someone their words.
    const onReady = () => {
      setQuiet(false);
      setUpdateReady(true);
    };
    window.addEventListener(UPDATE_READY_EVENT, onReady);

    if (import.meta.env.MODE !== "production" && !import.meta.env.VITE_ENABLE_SW) {
      if (import.meta.env.DEV) console.log("[SW] Service worker registration disabled in development");
      return () => window.removeEventListener(UPDATE_READY_EVENT, onReady);
    }

    if (!("serviceWorker" in navigator)) {
      if (import.meta.env.DEV) console.log("[SW] Service workers not supported");
      return () => window.removeEventListener(UPDATE_READY_EVENT, onReady);
    }

    // A tab opened on someone's first visit, or after a hard refresh, has no
    // controller at first. The first claim is no update; every later one is.
    let hadController = !!navigator.serviceWorker.controller;
    let held = false;
    let timer = 0;
    let cancelled = false;
    const cleanups: Array<() => void> = [() => window.removeEventListener(UPDATE_READY_EVENT, onReady)];

    const onChange = () => {
      const now = holding();
      const action = controllerReloadAction({ hadController, refreshing: refreshing || held, reading: isReading(), ...now });
      hadController = true;
      if (action === "skip") return;
      if (action === "later") {
        held = true;
        setQuiet(true);
        setUpdateReady(true);
        return;
      }
      // An update that lands while the tab is hidden: a field left focused
      // there costs nothing, its words do.
      if (action === "hold" && !(document.visibilityState === "hidden" && quietMomentReload("hidden", now))) {
        held = true;
        setUpdateReady(true);
        return;
      }
      if (reload()) return;
      held = true;
      setUpdateReady(true);
    };
    navigator.serviceWorker.addEventListener("controllerchange", onChange);
    cleanups.push(() => navigator.serviceWorker.removeEventListener("controllerchange", onChange));

    // Register once the page is up. Installing the worker downloads its
    // precache list, and on a phone that competed with the page's own first
    // load (2026-12-17, ADR-83). The list was then about 750 files; it is now
    // the code for the next few pages (scripts/precacheList.ts, ADR-92).
    afterPageIdle().then(() => {
      if (cancelled) return;
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).then((registration) => {
        if (cancelled) return;
        const check = () => {
          registration.update().catch((e) => console.error("[SW] Update check failed:", e));
        };
        timer = window.setInterval(check, 6 * 60 * 60 * 1000);
        const onVis = () => {
          if (document.visibilityState === "visible") check();
        };
        document.addEventListener("visibilitychange", onVis);
        cleanups.push(() => document.removeEventListener("visibilitychange", onVis));
      }).catch((error) => {
        console.error("[SW] Service worker registration failed:", error);
      });
    });

    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
      for (const fn of cleanups) fn();
    };
  }, []);

  // While an update waits: keep the offer true to the page (is anything
  // unsent now, is a dialog open), and a hidden tab with nothing unsent takes
  // the update.
  useEffect(() => {
    if (!updateReady) return;
    const look = () => {
      const now = holding();
      setCanLoseWork(offerCanLoseWork(now));
      // With no signal a refresh would lose the page, so the offer waits as well.
      setWaitingOnDialog(dialogOpen() || !navigator.onLine);
      if (pageGone.current === window.location.pathname && !reloadWouldCost(now) && mayReloadForMissingFile(window.location.pathname)) reload();
    };
    look();
    const timer = window.setInterval(look, 1000);
    const onHide = () => {
      if (document.visibilityState === "hidden" && quietMomentReload("hidden", holding())) reload();
    };
    document.addEventListener("visibilitychange", onHide);
    // A tab put away without a signal takes the update once there is one.
    window.addEventListener("online", onHide);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("online", onHide);
    };
  }, [updateReady]);

  // While an update waits: so does the next page, once it is up and nothing
  // on it is unsent. The wait lets the page that was left unmount its fields.
  useEffect(() => {
    if (!updateReady) return;
    const path = location.split(/[?#]/)[0];
    if (path === firstLocation.current.split(/[?#]/)[0]) return;
    firstLocation.current = location;
    const t = window.setTimeout(() => {
      if (quietMomentReload("page", holding())) reload();
    }, 300);
    return () => window.clearTimeout(t);
  }, [updateReady, location]);

  // The page the update was offered on is the one to leave.
  useEffect(() => {
    if (!updateReady) firstLocation.current = location;
  }, [updateReady, location]);

  const show = updateReady && !folded && !waitingOnDialog && !quiet;
  return (
    <UpdateOfferRegion>
      {show && <UpdateOffer canLoseWork={canLoseWork} onRefresh={reload} onLater={() => setFolded(true)} />}
    </UpdateOfferRegion>
  );
}

/**
 * Force update service worker
 */
export async function forceUpdateServiceWorker(): Promise<void> {
  if (!("serviceWorker" in navigator)) {
    throw new Error("Service workers not supported");
  }

  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) {
    throw new Error("No service worker registered");
  }

  if (registration.waiting) {
    registration.waiting.postMessage({ type: "SKIP_WAITING" });
    return;
  }

  await registration.update();
}

/**
 * Clear all service worker caches
 */
export async function clearServiceWorkerCache(): Promise<void> {
  if (!("serviceWorker" in navigator)) {
    throw new Error("Service workers not supported");
  }

  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) {
    throw new Error("No service worker registered");
  }

  if (registration.active) {
    registration.active.postMessage({ type: "CLEAR_CACHE" });
  }

  const cacheNames = await caches.keys();
  await Promise.all(
    cacheNames
      .filter((cacheName) => cacheName.startsWith("regen-civics-"))
      .map((cacheName) => caches.delete(cacheName))
  );
}
