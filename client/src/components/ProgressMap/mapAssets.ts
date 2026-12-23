// Map illustration assets with responsive variants
// sm = 640px (mobile), md = 1024px (tablet), lg = original (desktop)

interface ResponsiveAsset {
  sm: string;
  md: string;
  lg: string;
}

export const MAP_ASSETS: Record<string, ResponsiveAsset> = {
  /** New solarpunk village canvas (Sprint Fix 5, 2026-04-11) */
  village_canvas: {
    sm: "/map/village-canvas-lg.webp",
    md: "/map/village-canvas-lg.webp",
    lg: "/map/village-canvas-lg.webp",
  },
  hero: {
    sm: "/map/progress-map-full-sm.webp",
    md: "/map/progress-map-full-md.webp",
    lg: "/map/progress-map-full-lg.webp",
  },
  earth: {
    sm: "/map/zone-earth-land-sm.webp",
    md: "/map/zone-earth-land-md.webp",
    lg: "/map/zone-earth-land-lg.webp",
  },
  water: {
    sm: "/map/zone-water-ally-sm.webp",
    md: "/map/zone-water-ally-md.webp",
    lg: "/map/zone-water-ally-lg.webp",
  },
  air: {
    sm: "/map/zone-air-play-sm.webp",
    md: "/map/zone-air-play-md.webp",
    lg: "/map/zone-air-play-lg.webp",
  },
  fire: {
    sm: "/map/zone-fire-fund-sm.webp",
    md: "/map/zone-fire-fund-md.webp",
    lg: "/map/zone-fire-fund-lg.webp",
  },
  tree: {
    sm: "/map/regen-tree-center-sm.webp",
    md: "/map/regen-tree-center-md.webp",
    lg: "/map/regen-tree-center-lg.webp",
  },
  village: {
    sm: "/map/village-endgame-sm.webp",
    md: "/map/village-endgame-md.webp",
    lg: "/map/village-endgame-lg.webp",
  },
} as const;

/** Get the right image size for the current viewport */
export function getMapSrc(asset: ResponsiveAsset): string {
  if (typeof window === "undefined") return asset.lg;
  const w = window.innerWidth;
  if (w < 768) return asset.sm;
  if (w < 1280) return asset.md;
  return asset.lg;
}

/**
 * The landmarks that have an illustration of their own (client/public/map/
 * landmarks). The Bounty Board (play-7) has none yet: every map asked for its
 * picture and got a 404, so it draws a plain disc in its path's colour until
 * one is made (UI audit, 2026-12-23). mapAssets.test.ts keeps this list and
 * the folder in step.
 */
export const LANDMARK_PICTURES: ReadonlySet<string> = new Set([
  "ally-1", "ally-2", "ally-3", "ally-4", "ally-5",
  "fund-1", "fund-2", "fund-3", "fund-4", "fund-5", "fund-6", "fund-7",
  "land-1", "land-2", "land-3", "land-4", "land-5",
  "play-1", "play-2", "play-3", "play-4", "play-5", "play-6",
]);

/** A landmark's illustration, keyed by mapData node id (Fix 5), or null when it has none yet. */
export function getLandmarkSrc(nodeId: string): string | null {
  return LANDMARK_PICTURES.has(nodeId) ? `/map/landmarks/${nodeId}.webp` : null;
}
