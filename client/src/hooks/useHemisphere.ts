/**
 * useHemisphere: which half of the Earth the visitor is probably in, and the
 * season there now. Worked out on this device from the browser's own time zone
 * (lib/hemisphere.ts), so the first render already has the answer.
 *
 * It used to send every visitor's address to an outside location service, and
 * kept "northern" for the whole visit when that didn't answer (24 Dec 2026).
 *
 * Somebody who says otherwise is right: setHemisphereOverride keeps their
 * choice for the visit, and everything on the page follows at once.
 */

import { useSyncExternalStore } from "react";
import { hemisphereOf, type Hemisphere } from "@/lib/hemisphere";

export type { Hemisphere };
export type Season = "spring" | "summer" | "fall" | "winter";

const OVERRIDE_KEY = "regen_hemisphere_override";

/** The choice, kept here too for browsers that block storage. */
let chosen: Hemisphere | null = null;
const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => void listeners.delete(onChange);
}

function current(): Hemisphere {
  try {
    const kept = sessionStorage.getItem(OVERRIDE_KEY);
    if (kept === "northern" || kept === "southern") return kept;
  } catch {
    /* storage blocked */
  }
  return chosen ?? hemisphereOf(Intl.DateTimeFormat().resolvedOptions().timeZone);
}

/** Season by the month, 0 for January. */
function seasonIn(hemisphere: Hemisphere, month: number): Season {
  const northern: Season[] = ["winter", "spring", "summer", "fall"];
  // December, January and February share a quarter; the south is half a year on.
  const quarter = Math.floor(((month + 1) % 12) / 3);
  return northern[(quarter + (hemisphere === "southern" ? 2 : 0)) % 4];
}

export function useHemisphere(): { hemisphere: Hemisphere; currentSeason: Season } {
  const hemisphere = useSyncExternalStore(subscribe, current, () => "northern" as const);
  return { hemisphere, currentSeason: seasonIn(hemisphere, new Date().getMonth()) };
}

/** What the visitor says about where they are. */
export function setHemisphereOverride(hemisphere: Hemisphere) {
  chosen = hemisphere;
  try {
    sessionStorage.setItem(OVERRIDE_KEY, hemisphere);
  } catch {
    /* storage blocked: it holds until the page is left */
  }
  listeners.forEach((tell) => tell());
}
