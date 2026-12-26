/**
 * Cuts the top off the tall paintings behind /land, /play and /ally, so a page
 * shows its first screen before the whole painting has arrived (the way the
 * home page and /fund do). Each cut is about a tenth of its painting's weight.
 *
 * How many rows depends on the page. The painting is as tall as the page, so
 * on a short page a cut covers less of the screen: 960 rows filled the first
 * screen of /land, and 556 of the 780 px /ally shows on a phone, whose lower
 * part then came nine seconds later on a slow line (2026-12-25). The two short
 * pages get more rows, on a phone at the 640 across their whole paintings have
 * there. For computers the measure is an upright tablet and a 1080p screen.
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
  ["play-desktop-top", "MjNNpKCrJVSfNhoW.webp", 1200],
  ["play-mobile-top", "ZokDJKuGchcGPgoK.webp", 1500, 640],
  ["ally-desktop-top", "eXNPGpLcSCSGimHX.webp", 1400],
  ["ally-mobile-top", "koFosXIQDWqRuiaq.webp", 1500, 640],
];

for (const [name, stored, rows, across] of PAINTINGS) {
  const answer = await fetch(`https://assets.regencivics.earth/${stored}`);
  if (!answer.ok) throw new Error(`${stored}: ${answer.status}`);
  const original = Buffer.from(await answer.arrayBuffer());
  const { width, height } = await sharp(original).metadata();
  const file = path.join("client/public/images/backgrounds", `${name}.webp`);
  const top = sharp(original).extract({ left: 0, top: 0, width, height: rows });
  if (across) top.resize({ width: across });
  const { size, width: w, height: h } = await top.webp({ quality: 74 }).toFile(file);
  console.log(`${file}: ${w}x${h}, ${rows} of ${height} rows, ${Math.round(size / 1024)} KB`);
}
