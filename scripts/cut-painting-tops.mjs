/**
 * Cuts the top off the tall paintings behind /land, /play and /ally, so a page
 * shows its first screen before the whole painting has arrived (the way the
 * home page and /fund do). Each cut is about a tenth of its painting's weight.
 *
 * Run it again when one of these paintings changes, and give the cut a new
 * name or a ?v= in client/src/lib/pathPaintings.ts and client/index.html,
 * because browsers keep the old file for a year:
 *
 *   node scripts/cut-painting-tops.mjs
 */
import path from "node:path";
import sharp from "sharp";

const PAINTINGS = [
  ["land-desktop-top", "UfviEsVKlfgomHkn.webp", 1000],
  ["land-mobile-top", "qpgHkSSnOsTrFhXQ.webp", 960],
  ["play-desktop-top", "MjNNpKCrJVSfNhoW.webp", 1000],
  ["play-mobile-top", "ZokDJKuGchcGPgoK.webp", 960],
  ["ally-desktop-top", "eXNPGpLcSCSGimHX.webp", 1000],
  ["ally-mobile-top", "koFosXIQDWqRuiaq.webp", 960],
];

for (const [name, stored, rows] of PAINTINGS) {
  const answer = await fetch(`https://assets.regencivics.earth/${stored}`);
  if (!answer.ok) throw new Error(`${stored}: ${answer.status}`);
  const original = Buffer.from(await answer.arrayBuffer());
  const { width, height } = await sharp(original).metadata();
  const file = path.join("client/public/images/backgrounds", `${name}.webp`);
  const { size } = await sharp(original).extract({ left: 0, top: 0, width, height: rows }).webp({ quality: 74 }).toFile(file);
  console.log(`${file}: ${width}x${rows} of ${height} rows, ${Math.round(size / 1024)} KB`);
}
