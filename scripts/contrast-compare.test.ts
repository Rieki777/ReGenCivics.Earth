import { describe, expect, it } from "vitest";
import { compareReports } from "./contrast-compare.mjs";

const items = (n: number) => Array.from({ length: n }, (_, i) => ({ sel: `p:nth-child(${i})` }));
const timeout = { error: "page.goto: Timeout 30000ms exceeded." };
const report = (findings: Record<string, unknown>) => ({ routes: Object.keys(findings), findings });

describe("the contrast gate", () => {
  it("fails a pull request that adds failures", () => {
    const r = compareReports(report({ "/": items(3), "/game": items(27) }), report({ "/": items(3), "/game": items(26) }));
    expect(r.delta).toBe(1);
    expect(r.problems.join(" ")).toContain("1 new contrast failures");
  });

  it("passes when nothing changed, and when failures were fixed", () => {
    expect(compareReports(report({ "/": items(3) }), report({ "/": items(3) })).problems).toEqual([]);
    expect(compareReports(report({ "/": items(1) }), report({ "/": items(3) })).problems).toEqual([]);
  });

  it("does not blame a pull request for a page that failed to load on main (PR 273, 2026-12-23)", () => {
    const r = compareReports(report({ "/": items(3), "/game": items(26) }), report({ "/": items(3), "/game": timeout }));
    expect(r.delta).toBe(0);
    expect(r.problems).toEqual([]);
    expect(r.notMeasuredOnMain).toEqual(["/game"]);
    expect(r.body).toContain("/game (26 here)");
  });

  it("fails when a page never loaded on the pull request, because nothing was measured there", () => {
    const r = compareReports(report({ "/": items(3), "/game": timeout }), report({ "/": items(3), "/game": items(26) }));
    expect(r.problems.join(" ")).toContain("/game");
  });

  it("fails when every page failed to load, on either side", () => {
    expect(compareReports(report({ "/": timeout }), report({ "/": items(3) })).problems.length).toBeGreaterThan(0);
    expect(compareReports(report({ "/": items(3) }), report({ "/": timeout })).problems.join(" ")).toContain("nothing to compare");
    expect(compareReports(report({}), report({ "/": items(3) })).problems.length).toBeGreaterThan(0);
  });

  it("reports a new route without failing on it", () => {
    const r = compareReports(report({ "/": items(1), "/new": items(9) }), report({ "/": items(1) }));
    expect(r.problems).toEqual([]);
    expect(r.newRoutes).toEqual(["/new"]);
  });
});
