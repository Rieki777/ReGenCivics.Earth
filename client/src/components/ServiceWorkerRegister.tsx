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
 * reloaded away when someone came back to the tab after a deploy. The rule
 * is in serviceWorkerReload.ts; scripts/check-sw-upgrade.mjs runs it in a
 * real browser.
 *
 * Registration is navigator.serviceWorker.register("/sw.js"). The Vite PWA
 * plugin is set to injectRegister: false so it does not also inject
 * registerSW.js, which reloads on every update and would skip this hold.
 * Importing virtual:pwa-register pulls workbox-window into the app bundle
 * and the production build cannot resolve it.
 */

import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { afterPageIdle } from "@/lib/pageIdle";
import { dictationListening, hasUnsentWords, writingFieldFocused } from "@/lib/unsentWords";
import {
  controllerReloadAction,
  quietMomentReload,
  SW_REFRESH_LABEL,
  UPDATE_READY_EVENT,
  type Holding,
} from "./serviceWorkerReload";

const holding = (): Holding => ({
  fieldFocused: writingFieldFocused(),
  dictationListening: dictationListening(),
  unsentWords: hasUnsentWords(),
});

let refreshing = false;
function reload() {
  if (refreshing) return;
  refreshing = true;
  window.location.reload();
}

/**
 * The offer of the new version. It sits at the top, under the header, clear
 * of the phone's tab bar and the cookie strip at the bottom. The wrapper is
 * fixed, not the button: the hub's touch rule makes every button relative.
 */
export function UpdateReadyButton({ onRefresh }: { onRefresh: () => void }) {
  return (
    <div
      role="status"
      className="fixed inset-x-0 z-[100001] flex justify-center px-4 pointer-events-none top-[calc(env(safe-area-inset-top,0px)+4.5rem)]"
    >
      <button
        type="button"
        onClick={onRefresh}
        className="pointer-events-auto min-h-11 rounded-xl border-2 border-[#7dd87d] bg-[#0a1f14] px-4 py-2 text-[15px] font-extrabold leading-snug text-[#f0ebe3] shadow-lg outline-none focus-visible:ring-4 focus-visible:ring-[#ffd700] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a1f14]"
        style={{ fontFamily: "Nunito, system-ui, sans-serif" }}
      >
        {SW_REFRESH_LABEL}
      </button>
    </div>
  );
}

export function ServiceWorkerRegister() {
  const [updateReady, setUpdateReady] = useState(false);
  const [location] = useLocation();
  const firstLocation = useRef(location);

  useEffect(() => {
    // A piece of the page that failed to load after a deploy (main.tsx) asks
    // for the same offer when reloading would cost someone their words.
    const onReady = () => setUpdateReady(true);
    window.addEventListener(UPDATE_READY_EVENT, onReady);

    if (import.meta.env.MODE !== "production" && !import.meta.env.VITE_ENABLE_SW) {
      if (import.meta.env.DEV) console.log("[SW] Service worker registration disabled in development");
      return () => window.removeEventListener(UPDATE_READY_EVENT, onReady);
    }

    if (!("serviceWorker" in navigator)) {
      if (import.meta.env.DEV) console.log("[SW] Service workers not supported");
      return () => window.removeEventListener(UPDATE_READY_EVENT, onReady);
    }

    const hadController = !!navigator.serviceWorker.controller;
    let held = false;
    let timer = 0;
    let cancelled = false;
    const cleanups: Array<() => void> = [() => window.removeEventListener(UPDATE_READY_EVENT, onReady)];

    const onChange = () => {
      const now = holding();
      const action = controllerReloadAction({ hadController, refreshing: refreshing || held, ...now });
      if (action === "skip") return;
      // An update that lands while the tab is hidden: a field left focused
      // there costs nothing, its words do.
      if (action === "hold" && !(document.visibilityState === "hidden" && quietMomentReload("hidden", now))) {
        held = true;
        setUpdateReady(true);
        return;
      }
      reload();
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

  // While an update waits: a hidden tab with nothing unsent takes it.
  useEffect(() => {
    if (!updateReady) return;
    const onHide = () => {
      if (document.visibilityState === "hidden" && quietMomentReload("hidden", holding())) reload();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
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

  if (!updateReady) return null;
  return <UpdateReadyButton onRefresh={reload} />;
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
