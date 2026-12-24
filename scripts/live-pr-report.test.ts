import { describe, expect, it } from "vitest";
import { heldRoutes, judge, render, summarise } from "./live-pr-report.mjs";

const at = (route: string, desktop: string[], mobile: string[] = desktop) => [
  { route, viewport: "desktop", failures: desktop },
  { route, viewport: "mobile", failures: mobile },
];

describe("the readability check's table", () => {
  it("counts each route at both widths, in the list's order", () => {
    const rows = summarise([...at("/b", ["contrast 3.0 < 4.5: \"x\" (13px)"], []), ...at("/a", [])], ["/a", "/b"]);
    expect(rows.map((r) => r.route)).toEqual(["/a", "/b"]);
    expect(rows[1]).toMatchObject({ total: 1, measured: true, counts: { desktop: 1, mobile: 0 } });
  });

  it("fails a held route that brings a finding back, and passes one that stays clean", () => {
    const rows = summarise([...at("/a", []), ...at("/b", ["target height 20: \"Go\""])]);
    const j = judge(rows, ["/a", "/b"]);
    expect(j.rows.map((r) => r.status)).toEqual(["held", "slipped"]);
    expect(j.slipped.map((r) => r.route)).toEqual(["/b"]);
    expect(render(j, { heldCount: 2 })).toContain("**Slipped back:** /b (2 findings)");
  });

  it("counts a page that never drew its words as not measured, never as clean", () => {
    const rows = summarise(at("/blank", ["not measured: the page showed no words within 15 s"]));
    const free = judge(rows);
    expect(free.rows[0].status).toBe("unmeasured");
    expect(free.zero).toEqual([]);
    expect(judge(rows, ["/blank"]).slipped).toHaveLength(1);
  });

  it("counts a width that never ran as not measured", () => {
    const rows = summarise([{ route: "/a", viewport: "desktop", failures: [] }]);
    expect(rows[0]).toMatchObject({ measured: false, counts: { mobile: null } });
    expect(judge(rows).zero).toEqual([]);
  });

  it("holds a route found clean from the next run, and fails nothing for findings elsewhere", () => {
    const j = judge(summarise([...at("/a", []), ...at("/b", ["contrast 2 < 4.5: \"y\" (14px)"])]));
    expect(j.newlyZero).toEqual(["/a"]);
    expect(j.zero).toEqual(["/a"]);
    expect(j.slipped).toEqual([]);
  });

  it("leaves out a held route that is no longer read, rather than failing it", () => {
    const j = judge(summarise(at("/a", [])), ["/gone"]);
    expect(j.slipped).toEqual([]);
  });

  it("reads a held list as an object or a bare array", () => {
    expect(heldRoutes({ zero: ["/a"], commit: "abc" })).toEqual(["/a"]);
    expect(heldRoutes(["/b"])).toEqual(["/b"]);
    expect(heldRoutes(null)).toEqual([]);
  });

  it("keeps a finding's own words from breaking the table or the page", () => {
    const j = judge(summarise(at("/a", ["text | with <b>marks</b>"])));
    const md = render(j);
    expect(md).toContain("text \\| with &lt;b&gt;marks&lt;/b&gt;");
    expect(md).not.toContain("<b>");
  });
});
