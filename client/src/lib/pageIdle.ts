/**
 * "Once the page is up": the moment to load chrome nobody sees until they
 * act (menus, dialogs, panels, the footer, ambient layers).
 *
 * On a phone on a slow network every chunk that downloads during the first
 * seconds competes with the page's own chunk, its data and its hero image.
 * These wait for the window's load event, for the page itself, and then for an
 * idle moment. They also start at the first tap or key press, since a person
 * reaching for the page may be heading for one of them, and after 6 seconds at
 * the latest, so a slow image never holds them back for long (2026-12-17).
 *
 * The page itself, because the load event comes before a page's own code has
 * been asked for, and waiting for it on a slow line is an idle moment: about
 * 35 files of menus went ahead of /season2, whose 24 KB took two seconds
 * (2026-12-25).
 */
import { useEffect, useState } from "react";
import { firstPaintGone } from "@/lib/firstPaint";

const LATEST_MS = 6000;
let ready: Promise<void> | null = null;

let arrive: () => void = () => {};
const pageHere = new Promise<void>((resolve) => { arrive = resolve; });

/** The first page of the visit is on screen (components/PageIsHere.tsx). */
export function pageArrived(): void {
  arrive();
}

export function afterPageIdle(): Promise<void> {
  if (ready) return ready;
  // Also after the server's first paint (ADR-89) has handed over to the page.
  ready = Promise.all([idleOrTap(), firstPaintGone()]).then(() => undefined);
  return ready;
}

function idleOrTap(): Promise<void> {
  return new Promise<void>((resolve) => {
    if (typeof window === "undefined") {
      resolve();
      return;
    }
    let done = false;
    const cleanups: Array<() => void> = [];
    const finish = () => {
      if (done) return;
      done = true;
      cleanups.forEach((c) => c());
      resolve();
    };
    const whenIdle = async () => {
      await pageHere;
      if (done) return;
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(finish, { timeout: 1500 });
      } else {
        setTimeout(finish, 200);
      }
    };
    if (document.readyState === "complete") {
      whenIdle();
    } else {
      window.addEventListener("load", whenIdle, { once: true });
      cleanups.push(() => window.removeEventListener("load", whenIdle));
    }
    const timer = setTimeout(finish, LATEST_MS);
    cleanups.push(() => clearTimeout(timer));
    for (const type of ["pointerdown", "keydown"] as const) {
      window.addEventListener(type, finish, { capture: true, passive: true });
      cleanups.push(() => window.removeEventListener(type, finish, { capture: true }));
    }
  });
}

/** False until afterPageIdle() resolves, then true for good. */
export function usePageIdle(): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let alive = true;
    afterPageIdle().then(() => {
      if (alive) setIdle(true);
    });
    return () => {
      alive = false;
    };
  }, []);
  return idle;
}
