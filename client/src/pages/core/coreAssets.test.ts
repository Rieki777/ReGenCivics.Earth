import { describe, expect, it } from "vitest";
import { CORE_ASSETS, coreAssetFile, coreImgUrl, coreSrcSet } from "./coreAssets";
import { readPictureAddress } from "@shared/pictureAddress";
import manifest from "./asset-manifest.json";

describe("CORE picture files", () => {
  it("a changed picture gets a new name, because the old one is cached for a year", () => {
    expect(coreAssetFile(CORE_ASSETS["home-hero"], 1000)).toBe("home-hero-1000");
    expect(coreAssetFile(CORE_ASSETS["program-meal"], 800)).toBe("program-meal-v2-800");
    expect(coreImgUrl("program-meal", 800)).toBe("/img/800/core/program-meal-v2-800.webp");
    expect(coreSrcSet(CORE_ASSETS["program-meal"])).not.toContain("program-meal-480");
  });

  it("every width has an address the server reads back to that very file (ADR-95)", () => {
    for (const asset of Object.values(CORE_ASSETS)) {
      for (const width of asset.widths) {
        const read = readPictureAddress(coreImgUrl(asset.id, width)) as { key: string; width: number } | null;
        expect(read?.key).toBe(`core/${coreAssetFile(asset, width)}.webp`);
        // srcset promises the file's own width, whatever the address rounds to.
        expect(coreSrcSet(asset)).toContain(`${coreImgUrl(asset.id, width)} ${width}w`);
      }
    }
  });

  it("every ready picture was made at the widths the page asks for", () => {
    for (const [id, entry] of Object.entries(manifest.assets)) {
      expect(entry.widths, id).toEqual(CORE_ASSETS[id as keyof typeof CORE_ASSETS].widths);
    }
  });
});
