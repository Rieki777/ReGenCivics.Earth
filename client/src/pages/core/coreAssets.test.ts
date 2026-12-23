import { describe, expect, it } from "vitest";
import { CORE_ASSETS, coreAssetFile, coreImgUrl, coreSrcSet } from "./coreAssets";
import manifest from "./asset-manifest.json";

describe("CORE picture files", () => {
  it("a changed picture gets a new name, because the old one is cached for a year", () => {
    expect(coreAssetFile(CORE_ASSETS["home-hero"], 1000)).toBe("home-hero-1000");
    expect(coreAssetFile(CORE_ASSETS["program-meal"], 800)).toBe("program-meal-v2-800");
    expect(decodeURIComponent(coreImgUrl("program-meal", 800))).toContain("/core/program-meal-v2-800.webp&w=800");
    expect(coreSrcSet(CORE_ASSETS["program-meal"])).not.toContain("program-meal-480");
  });

  it("every ready picture was made at the widths the page asks for", () => {
    for (const [id, entry] of Object.entries(manifest.assets)) {
      expect(entry.widths, id).toEqual(CORE_ASSETS[id as keyof typeof CORE_ASSETS].widths);
    }
  });
});
