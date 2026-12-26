/**
 * The tall paintings behind /land, /play and /ally, and the top of each, which
 * a page shows until the whole one is there (scripts/cut-painting-tops.mjs).
 * client/index.html preloads the same cuts.
 *
 * The share is the rows in the cut over the rows in the painting. PageBackground
 * needs it to lay the cut exactly where the painting will be. All six were drawn
 * to two measures; the two short pages have taller cuts.
 */
import { cdnImg } from "@/lib/utils";

const painting = (page: string, wide: string, tall: string, rows: { computer: number; phone: number }, version = "") => ({
  backgroundImage: cdnImg(`https://assets.regencivics.earth/${wide}.webp`, 1920),
  // 640 across is soft enough behind a tint, and a third lighter than the full
  // 750 (land: 615 KB, not 941).
  mobileBackgroundImage: cdnImg(`https://assets.regencivics.earth/${tall}.webp`, 640),
  topImage: `/images/backgrounds/${page}-desktop-top.webp${version}`,
  topImageShare: rows.computer / 4939,
  mobileTopImage: `/images/backgrounds/${page}-mobile-top.webp${version}`,
  mobileTopImageShare: rows.phone / 6425,
});

/** Spread one on a PageBackground. */
export const PATH_PAINTINGS = {
  land: painting("land", "UfviEsVKlfgomHkn", "qpgHkSSnOsTrFhXQ", { computer: 1000, phone: 960 }),
  play: painting("play", "MjNNpKCrJVSfNhoW", "ZokDJKuGchcGPgoK", { computer: 1200, phone: 1500 }, "?v=2"),
  ally: painting("ally", "eXNPGpLcSCSGimHX", "koFosXIQDWqRuiaq", { computer: 1400, phone: 1500 }, "?v=2"),
};

/** What HeroPageLoader waits for: the part the first screen shows, [computer, phone]. */
export const topsOf = (page: keyof typeof PATH_PAINTINGS): string[] => [PATH_PAINTINGS[page].topImage, PATH_PAINTINGS[page].mobileTopImage];
