/**
 * The readability check's table for a pull request (.github/workflows/
 * live-audit.yml). It reads what harness/audit-live.mjs found on each route,
 * signed out, at a computer's width and a phone's, and writes a table a
 * person reads on the run's summary page.
 *
 * Page by page, so nothing slips back: a route the last run on main found
 * clean (both widths measured, no findings) is held at zero. If this run finds
 * anything on it, or cannot measure it, the check fails. Every other finding
 * is reported and fails nothing, until its page reaches zero on main.
 *
 *   node scripts/live-pr-report.mjs harness/shots/live/anon.json \
 *     [--held held/zero.json] [--zero-out harness/shots/live/zero.json]
 *
 * Prints the table, writes the routes at zero in this run (for main's list),
 * and exits 1 when a held route slipped back.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** A route not measured: the page never ran, or never drew its words. */
export const UNMEASURED = /^(could not run|not measured: the page showed no words)/;
const WIDTHS = [
  ["desktop", "Computer"],
  ["mobile", "Phone"],
];

/**
 * One row per route, in the order given (routes found only in the results
 * follow): its findings at each width, and whether both widths were measured.
 */
export function summarise(results, order = []) {
  const routes = [...new Set([...order, ...results.map((r) => r.route)])];
  return routes.map((route) => {
    const row = { route, measured: true, total: 0, counts: {}, findings: [] };
    for (const [vp] of WIDTHS) {
      const at = results.find((r) => r.route === route && r.viewport === vp);
      if (!at) {
        row.measured = false;
        row.counts[vp] = null;
        continue;
      }
      if (at.failures.some((f) => UNMEASURED.test(f))) row.measured = false;
      row.counts[vp] = at.failures.length;
      row.total += at.failures.length;
      row.findings.push(...at.failures.map((f) => ({ viewport: vp, text: f })));
    }
    return row;
  });
}

/** Read a held list: { zero: [...] }, or a bare array. */
export function heldRoutes(json) {
  if (Array.isArray(json)) return json.filter((r) => typeof r === "string");
  if (json && Array.isArray(json.zero)) return json.zero.filter((r) => typeof r === "string");
  return [];
}

/**
 * Each row's status against the routes held at zero. A held route that is no
 * longer in this run is left out, not failed: the list of routes changed.
 */
export function judge(rows, held = []) {
  const holds = new Set(held);
  const judged = rows.map((row) => {
    const zero = row.measured && row.total === 0;
    let status;
    if (holds.has(row.route)) status = zero ? "held" : "slipped";
    else if (!row.measured) status = "unmeasured";
    else if (zero) status = "zero";
    else status = "findings";
    return { ...row, zero, status };
  });
  return {
    rows: judged,
    zero: judged.filter((r) => r.zero).map((r) => r.route),
    slipped: judged.filter((r) => r.status === "slipped"),
    newlyZero: judged.filter((r) => r.status === "zero").map((r) => r.route),
  };
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\|/g, "\\|");
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const STATUS = {
  held: "held at zero",
  slipped: "**slipped back**",
  unmeasured: "not measured",
  zero: "at zero: held from the next run on main",
  findings: "",
};
const MAX_LINES = 60;

/** The summary page: a sentence, the table, then each route's findings. */
export function render(judged, { heldCount = 0 } = {}) {
  const { rows, slipped } = judged;
  const total = rows.reduce((n, r) => n + r.total, 0);
  const out = [];
  out.push(`## Readability on ${rows.length} routes, signed out`, "");
  out.push(
    `${rows.filter((r) => r.zero).length} of ${rows.length} at zero, ${plural(heldCount, "route")} held at zero from main, ${plural(total, "finding")} in all. ` +
      "Findings fail nothing until their page reaches zero on main; from then on that page is held there.",
    "",
  );
  if (slipped.length) {
    out.push(
      `**Slipped back:** ${slipped.map((r) => `${r.route} (${r.measured ? plural(r.total, "finding") : "not measured"})`).join(", ")}. ` +
        "These were clean on main. Fix them here, or say in the pull request why they changed.",
      "",
    );
  }
  out.push(`| Route | ${WIDTHS.map(([, name]) => name).join(" | ")} | Status |`, `|---|${WIDTHS.map(() => "---:").join("|")}|---|`);
  for (const r of rows) {
    const cells = WIDTHS.map(([vp]) => (r.counts[vp] == null ? "not run" : String(r.counts[vp])));
    const status = STATUS[r.status] || plural(r.total, "finding");
    out.push(`| ${esc(r.route)} | ${cells.join(" | ")} | ${status} |`);
  }
  const withFindings = rows.filter((r) => r.findings.length);
  if (withFindings.length) out.push("", "### What each route found", "");
  for (const r of withFindings) {
    const names = Object.fromEntries(WIDTHS);
    const lines = r.findings.map((f) => `- [${names[f.viewport]}] ${esc(f.text)}`);
    const shown = lines.slice(0, MAX_LINES);
    if (lines.length > shown.length) shown.push(`- and ${lines.length - shown.length} more, in the run's download`);
    out.push(`<details><summary>${esc(r.route)} (${r.total})</summary>`, "", ...shown, "", "</details>", "");
  }
  return out.join("\n");
}

function main(argv) {
  const args = { file: null, held: null, zeroOut: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--held") args.held = argv[++i];
    else if (argv[i] === "--zero-out") args.zeroOut = argv[++i];
    else args.file = argv[i];
  }
  if (!args.file || !fs.existsSync(args.file)) {
    console.log("## Readability on the routes, signed out\n\nThe check wrote no results, so nothing was measured. See the run's log.");
    return 1;
  }
  const results = JSON.parse(fs.readFileSync(args.file, "utf8"));
  const here = path.dirname(fileURLToPath(import.meta.url));
  const orderSrc = fs.readFileSync(path.join(here, "..", "harness", "pr-routes.mjs"), "utf8");
  const order = [...orderSrc.matchAll(/^\s*"(\/[^"]*)",?$/gm)].map((m) => m[1]);
  const held = args.held && fs.existsSync(args.held) ? heldRoutes(JSON.parse(fs.readFileSync(args.held, "utf8"))) : [];
  const judged = judge(summarise(results, order), held);
  console.log(render(judged, { heldCount: held.filter((r) => judged.rows.some((row) => row.route === r)).length }));
  if (args.zeroOut) {
    fs.mkdirSync(path.dirname(args.zeroOut), { recursive: true });
    fs.writeFileSync(args.zeroOut, JSON.stringify({ zero: judged.zero, commit: process.env.GITHUB_SHA ?? null, at: new Date().toISOString() }, null, 2));
  }
  return judged.slipped.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
