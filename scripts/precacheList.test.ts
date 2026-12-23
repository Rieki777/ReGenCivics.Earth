import { describe, expect, it } from "vitest";
import type { Rollup } from "vite";
import { precacheFiles, precacheList } from "./precacheList";

const src = (file: string) => `/app/client/src/${file}`;

interface Fake {
  file: string;
  facade?: string;
  entry?: boolean;
  dynamic?: boolean;
  imports?: string[];
  css?: string[];
  modules?: string[];
}

/** The parts of a Rollup bundle precacheFiles reads. */
function bundle(...chunks: Fake[]): Rollup.OutputBundle {
  const out: Record<string, unknown> = {};
  for (const c of chunks) {
    const file = `assets/${c.file}`;
    out[file] = {
      type: "chunk",
      fileName: file,
      facadeModuleId: c.facade ? src(c.facade) : null,
      isEntry: !!c.entry,
      isDynamicEntry: !!c.dynamic,
      imports: (c.imports ?? []).map((f) => `assets/${f}`),
      moduleIds: (c.modules ?? (c.facade ? [c.facade] : [])).map(src),
      viteMetadata: { importedCss: new Set((c.css ?? []).map((f) => `assets/${f}`)), importedAssets: new Set() },
    };
  }
  out["assets/index.css"] = { type: "asset", fileName: "assets/index.css" };
  return out as Rollup.OutputBundle;
}

const site = () =>
  bundle(
    { file: "index-1.js", facade: "main.tsx", entry: true, imports: ["react-vendor-1.js", "icons-1.js"], css: ["index.css"], modules: ["main.tsx", "App.tsx", "components/admin/AdminAuthGate.tsx"] },
    { file: "react-vendor-1.js" },
    { file: "icons-1.js" },
    { file: "Fund-1.js", facade: "pages/Fund.tsx", dynamic: true, imports: ["PageBackground-1.js", "react-vendor-1.js"], css: ["Fund.css"] },
    { file: "PageBackground-1.js", modules: ["components/PageBackground.tsx"] },
    { file: "Home-1.js", facade: "pages/Home.tsx", dynamic: true, imports: ["PageBackground-1.js"] },
    { file: "Blog-1.js", facade: "pages/Blog.tsx", dynamic: true, imports: ["markdown-1.js"] },
    { file: "markdown-1.js" },
    { file: "Admin-1.js", facade: "pages/Admin.tsx", dynamic: true, imports: ["AdminChrome-1.js"] },
    { file: "AdminChrome-1.js", modules: ["components/admin/AdminChrome.tsx"] },
    { file: "AdminEditsTab-1.js", facade: "components/admin/AdminEditsTab.tsx", dynamic: true },
  );

describe("precacheFiles", () => {
  it("keeps the entry, the listed pages and what they import, with their stylesheets", () => {
    expect([...precacheFiles(site(), ["Fund", "Home"])].sort()).toEqual(
      [
        "assets/Fund-1.js",
        "assets/Fund.css",
        "assets/Home-1.js",
        "assets/PageBackground-1.js",
        "assets/icons-1.js",
        "assets/index-1.js",
        "assets/index.css",
        "assets/react-vendor-1.js",
      ].sort(),
    );
  });

  it("leaves out pages not on the list, and the admin pages", () => {
    const kept = precacheFiles(site(), ["Fund"]);
    for (const f of ["assets/Blog-1.js", "assets/markdown-1.js", "assets/Admin-1.js", "assets/AdminChrome-1.js", "assets/AdminEditsTab-1.js"]) {
      expect(kept.has(f), f).toBe(false);
    }
  });

  // AdminAuthGate lives in components/admin and App.tsx imports it, so every
  // page loads it. That is not an admin page.
  it("does not count a small admin component every page loads as admin code", () => {
    expect(precacheFiles(site(), ["Fund"]).has("assets/index-1.js")).toBe(true);
  });

  it("fails the build when a listed page is missing", () => {
    expect(() => precacheFiles(site(), ["Fund", "Fnud"])).toThrow(/client\/src\/pages\/Fnud\.tsx/);
  });

  it("fails the build when a listed page would bring in an admin page or panel", () => {
    const leaky = bundle(
      { file: "index-1.js", facade: "main.tsx", entry: true },
      { file: "Fund-1.js", facade: "pages/Fund.tsx", dynamic: true, imports: ["shared-1.js"] },
      { file: "shared-1.js", modules: ["lib/utils.ts", "pages/AdminFunding.tsx"] },
    );
    expect(() => precacheFiles(leaky, ["Fund"])).toThrow(/admin code \(.*pages\/AdminFunding\.tsx\)/);
    const panel = bundle(
      { file: "index-1.js", facade: "main.tsx", entry: true },
      { file: "Fund-1.js", facade: "pages/Fund.tsx", dynamic: true, imports: ["AdminEditsTab-1.js"] },
      { file: "AdminEditsTab-1.js", facade: "components/admin/AdminEditsTab.tsx", dynamic: true },
    );
    expect(() => precacheFiles(panel, ["Fund"])).toThrow(/AdminEditsTab/);
  });

  it("reads Windows module ids too", () => {
    const b = site();
    const fund = b["assets/Fund-1.js"] as Rollup.OutputChunk;
    fund.facadeModuleId = "C:\\app\\client\\src\\pages\\Fund.tsx";
    expect(precacheFiles(b, ["Fund"]).has("assets/Fund-1.js")).toBe(true);
  });
});

describe("precacheList", () => {
  const entries = (...urls: string[]) => urls.map((url) => ({ url, revision: null, size: 100 }));

  it("narrows Workbox's manifest to the files the bundle chose", () => {
    const { plugin, manifestTransform } = precacheList(["Fund"]);
    (plugin.generateBundle as (o: unknown, b: Rollup.OutputBundle) => void)({}, site());
    const { manifest, warnings } = manifestTransform(
      entries("assets/index-1.js", "assets/react-vendor-1.js", "assets/icons-1.js", "assets/index.css", "assets/Fund-1.js", "assets/Fund.css", "assets/PageBackground-1.js", "assets/Blog-1.js", "assets/Admin-1.js"),
    );
    expect(manifest.map((e) => e.url)).not.toContain("assets/Blog-1.js");
    expect(manifest.map((e) => e.url)).not.toContain("assets/Admin-1.js");
    expect(manifest).toHaveLength(7);
    expect(warnings).toEqual([]);
  });

  it("refuses to write a worker before the bundle was read", () => {
    const { manifestTransform } = precacheList(["Fund"]);
    expect(() => manifestTransform(entries("assets/index-1.js"))).toThrow(/bundle was not read/);
  });

  it("warns about a chosen file Workbox did not find", () => {
    const { plugin, manifestTransform } = precacheList(["Fund"]);
    (plugin.generateBundle as (o: unknown, b: Rollup.OutputBundle) => void)({}, site());
    expect(manifestTransform(entries("assets/index-1.js")).warnings.length).toBeGreaterThan(0);
  });
});
