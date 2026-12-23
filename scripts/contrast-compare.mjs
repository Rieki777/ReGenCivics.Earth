// Compares two contrast reports (this branch and main) for the CI gate.
//
// A page that never loaded has no count. Until 2026-12-23 it was read as zero,
// so a slow /game on main made a clean pull request look like it added 26
// failures, and a page that never loaded on the pull request would have passed.

/** @typedef {{ routes?: string[], totalFailures?: number, findings: Record<string, unknown> }} Report */

/** The number of findings on a route, or null when the page was not measured. */
export function measured(/** @type {Report} */ report, /** @type {string} */ route) {
  const items = report.findings?.[route];
  return Array.isArray(items) ? items.length : null;
}

/** @param {Report} pr @param {Report} main */
export function compareReports(pr, main) {
  const mainRoutes = new Set(main.routes || []);
  const prRoutes = pr.routes || [];
  const notMeasuredHere = prRoutes.filter((r) => measured(pr, r) === null);
  const known = prRoutes.filter((r) => mainRoutes.has(r));
  const notMeasuredOnMain = known.filter((r) => measured(main, r) === null && measured(pr, r) !== null);
  const newRoutes = prRoutes.filter((r) => !mainRoutes.has(r) && measured(pr, r) !== null);
  const shared = known.filter((r) => measured(pr, r) !== null && measured(main, r) !== null);
  const sum = (/** @type {Report} */ report, /** @type {string[]} */ routes) =>
    routes.reduce((n, r) => n + (measured(report, r) ?? 0), 0);
  const sharedPr = sum(pr, shared);
  const sharedMain = sum(main, shared);
  const delta = sharedPr - sharedMain;

  const problems = [];
  if (prRoutes.length === 0) problems.push("The audit measured no pages on this branch.");
  if (notMeasuredHere.length) {
    problems.push(`These pages did not load on this branch, so nothing was measured on them: ${notMeasuredHere.join(", ")}.`);
  }
  if (prRoutes.length > 0 && known.length > 0 && shared.length === 0) {
    problems.push("No page was measured on both sides, so there is nothing to compare.");
  }
  if (delta > 0) problems.push(`This PR introduces ${delta} new contrast failures on shared routes versus main.`);

  const show = (/** @type {number | null} */ n) => (n === null ? "did not load" : String(n));
  const lines = [
    "## Contrast Audit",
    "",
    `Measured on both sides: ${shared.length} routes. PR **${sharedPr}** / main **${sharedMain}**.`,
    "",
    ...(problems.length ? problems.map((p) => `**${p}**`) : [delta < 0 ? `This PR resolves **${-delta}** contrast failures.` : "No new failures."]),
  ];
  if (notMeasuredOnMain.length) {
    lines.push("", `Left out of the comparison because main's copy did not load: ${notMeasuredOnMain.map((r) => `${r} (${measured(pr, r)} here)`).join(", ")}.`);
  }
  if (newRoutes.length) {
    lines.push("", `New routes (reported, not in the fail gate): ${newRoutes.map((r) => `${r} (${measured(pr, r)})`).join(", ")}.`);
  }
  lines.push("", "| Route | Main | PR | Δ |", "|---|---|---|---|");
  for (const route of prRoutes) {
    const m = mainRoutes.has(route) ? measured(main, route) : undefined;
    const p = measured(pr, route);
    const d = m === undefined ? "new" : m === null || p === null ? "n/a" : p - m > 0 ? `+${p - m}` : String(p - m);
    lines.push(`| ${route} | ${m === undefined ? "n/a" : show(m)} | ${show(p)} | ${d} |`);
  }
  lines.push("", "See the `contrast-audit-reports` artifact for every element.");
  return { delta, notMeasuredHere, notMeasuredOnMain, newRoutes, shared, problems, body: lines.join("\n") };
}
