/**
 * The tall paintings behind /land, /play and /ally, and the top of each, which
 * a page shows until the whole one is there (scripts/cut-painting-tops.mjs).
 * client/index.html preloads the same cuts.
 *
 * All six were drawn to two measures, so one share fits them all: the rows in
 * the cut over the rows in the painting. PageBackground needs it to lay the cut
 * exactly where the painting will be.
 */
import { cdnImg } from "@/lib/utils";

const painting = (page: string, wide: string, tall: string) => ({
  backgroundImage: cdnImg(`https://assets.regencivics.earth/${wide}.webp`, 1920),
  // 640 across is soft enough behind a tint, and a third lighter than the full
  // 750 (land: 615 KB, not 941).
  mobileBackgroundImage: cdnImg(`https://assets.regencivics.earth/${tall}.webp`, 640),
  topImage: `/images/backgrounds/${page}-desktop-top.webp`,
  topImageShare: 1000 / 4939,
  mobileTopImage: `/images/backgrounds/${page}-mobile-top.webp`,
  mobileTopImageShare: 960 / 6425,
});

/** Spread one on a PageBackground. */
export const PATH_PAINTINGS = {
  land: painting("land", "UfviEsVKlfgomHkn", "qpgHkSSnOsTrFhXQ"),
  play: painting("play", "MjNNpKCrJVSfNhoW", "ZokDJKuGchcGPgoK"),
  ally: painting("ally", "eXNPGpLcSCSGimHX", "koFosXIQDWqRuiaq"),
};

/** What HeroPageLoader waits for: the part the first screen shows, [computer, phone]. */
export const topsOf = (page: keyof typeof PATH_PAINTINGS): string[] => [PATH_PAINTINGS[page].topImage, PATH_PAINTINGS[page].mobileTopImage];
