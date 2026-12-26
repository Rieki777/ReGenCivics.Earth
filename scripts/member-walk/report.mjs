/**
 * Turns the walks' results into two pages anyone can read:
 *
 *   summary.md   a table, for the run's page on GitHub
 *   index.html   the same steps with their pictures, in the download
 *
 *   node scripts/member-walk/report.mjs <folder with the results>
 */
import fs from "node:fs";
import path from "node:path";
import { OUT, SCREENS, SCREEN_NAMES } from "./settings.mjs";

const dir = path.resolve(process.argv[2] ?? OUT);
const WHO = {
  visitor: "A new visitor",
  member: "A member with some history",
  steward: "A land steward",
  admin: "An admin",
};
const SAYS = {
  "not seen": "Did not see what they came for",
  "page error": "The page threw an error",
  "error screen": "The error screen showed",
  "server error": "The server failed",
  refused: "The server refused something it should not",
  "dead control": "A control did nothing",
  "out of reach": "A control nobody can reach",
  "off screen": "The answer was off the screen",
  covered: "A control under something else",
  "lost place": "The page lost their place",
  "little room": "Words with too little room to read",
  keyboard: "The Tab key lost its place",
  slow: "Slower than 5 seconds",
  sideways: "The page scrolls sideways",
};

const files = fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => /(visitor|member|steward|admin)-(phone|short|computer)\.json$/.test(f));
const steps = files.flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
const order = Object.keys(WHO);
const screens = Object.keys(SCREENS);
steps.sort((a, b) => order.indexOf(a.walk) - order.indexOf(b.walk) || a.number - b.number || screens.indexOf(a.screen) - screens.indexOf(b.screen));

const verdict = (r) => (r.skipped ? "Not reached" : r.ok ? "Held" : "Failed");
const seconds = (r) => (r.slowest ? `${(r.slowest.ms / 1000).toFixed(1)} s` : "");
const count = (list, is) => list.filter(is).length;
const cell = (s) => String(s).replace(/\|/g, "\\|").replace(/\n/g, " ").replace(/</g, "&lt;");

// ── For the run's page ──────────────────────────────────────────────────────
const md = [];
const failed = steps.filter((r) => !r.ok && !r.skipped);
const skipped = steps.filter((r) => r.skipped);
md.push("# A walk through ReGen Civics", "");
md.push(
  steps.length === 0
    ? "**The walk did not run.** Open the failed job below to see why."
    : failed.length || skipped.length
      ? `**${count(steps, (r) => r.ok)} of ${steps.length} steps held.** ${failed.length} failed${skipped.length ? `, and ${skipped.length} could not be reached because of an earlier one` : ""}.`
      : `**All ${steps.length} steps held.**`,
  "",
  "Invented people walked through a private copy of the site on a phone, on the same phone with its browser's bars showing, and on a computer. Nothing they did touched the real site, and no letter left the machine.",
  "",
);
if (failed.length) {
  md.push("## What failed", "", "| Who | Screen | What they did | What went wrong |", "|---|---|---|---|");
  for (const r of failed) md.push(`| ${WHO[r.walk]} | ${SCREEN_NAMES[r.screen]} | ${r.number}. ${cell(r.did)} | ${r.problems.map((p) => `**${SAYS[p.kind] ?? p.kind}:** ${cell(p.say)}`).join("<br>")} |`);
  md.push("");
}
for (const walk of order) {
  const mine = steps.filter((r) => r.walk === walk);
  if (!mine.length) continue;
  md.push(`## ${WHO[walk]}`, "", `| | What they did | What they should see | ${screens.map((s) => SCREEN_NAMES[s]).join(" | ")} |`, `|---|---|---|${"---|".repeat(screens.length)}`);
  // The screens can take different steps (a menu exists on one of them), so rows pair up by what was done.
  const rows = [];
  for (const r of mine) {
    let row = rows.find((x) => x.did === r.did && !x[r.screen]);
    if (!row) rows.push((row = { number: r.number, did: r.did, expects: r.expects }));
    row[r.screen] = r;
  }
  const mark = (r) => (r ? `${verdict(r)}${r.skipped ? "" : `<br>${seconds(r)}`}` : "");
  for (const row of rows) md.push(`| ${row.number} | ${cell(row.did)} | ${cell(row.expects)} | ${screens.map((s) => mark(row[s])).join(" | ")} |`);
  md.push("");
}
md.push("The time is the longest the person waited for an answer in that step.", "");
fs.writeFileSync(path.join(dir, "summary.md"), md.join("\n"));

// ── With the pictures ───────────────────────────────────────────────────────
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const pictureFolder = new Map();
for (const f of fs.readdirSync(dir, { recursive: true }).map(String)) if (f.endsWith(".jpg")) pictureFolder.set(path.basename(f), f.split(path.sep).join("/"));
const card = (r) => `<article class="${r.ok ? "held" : r.skipped ? "skipped" : "failed"}">
<h3>${r.number}. ${esc(r.did)} <small>${esc(SCREEN_NAMES[r.screen])}</small></h3>
<p>Should see ${esc(r.expects)}. <b>${verdict(r)}</b>${r.slowest ? `, longest wait ${seconds(r)}` : ""}${r.at ? ` <code>${esc(r.at)}</code>` : ""}</p>
${r.problems.map((p) => `<p class="problem"><b>${esc(SAYS[p.kind] ?? p.kind)}:</b> ${esc(p.say)}</p>`).join("")}${r.notes.map((n) => `<p class="note">${esc(n)}</p>`).join("")}
<div class="pictures">${r.pictures.map((p) => `<a href="${esc(pictureFolder.get(p) ?? p)}"><img loading="lazy" src="${esc(pictureFolder.get(p) ?? p)}" alt="${esc(`${r.did}, on a ${r.screen}`)}"></a>`).join("")}</div>
</article>`;
fs.writeFileSync(
  path.join(dir, "index.html"),
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>A walk through ReGen Civics</title>
<style>body{font:16px/1.5 system-ui,sans-serif;margin:0 auto;max-width:1200px;padding:24px;background:#f7f5ef;color:#1d2b22}h2{margin-top:48px}article{background:#fff;border:1px solid #d8d8cc;border-left:6px solid #3f8f4f;border-radius:8px;margin:16px 0;padding:12px 18px}article.failed{border-left-color:#b3261e}article.skipped{border-left-color:#8a8a80}small{font-weight:400;color:#5b665f}.problem{color:#8f1d17;margin:4px 0}.note{color:#5b665f;margin:4px 0}.pictures{display:flex;gap:12px;flex-wrap:wrap;align-items:flex-start}.pictures img{max-height:520px;max-width:100%;border:1px solid #d8d8cc;border-radius:6px}</style>
<h1>A walk through ReGen Civics</h1><p>${count(steps, (r) => r.ok)} of ${steps.length} steps held.</p>
${order.map((w) => (steps.some((r) => r.walk === w) ? `<h2>${WHO[w]}</h2>${steps.filter((r) => r.walk === w).map(card).join("\n")}` : "")).join("\n")}</html>`,
);
console.log(`${steps.length} steps from ${files.length} walk(s): ${path.join(dir, "summary.md")}, ${path.join(dir, "index.html")}`);
