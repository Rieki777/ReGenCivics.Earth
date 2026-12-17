import { describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { applyUpShell, findUpAssets, getUpPageContent, UP_OG_IMAGE } from "./_core/up-crawler";

const SHELL = `<html><head>
    <link rel="preload" as="font" type="font/woff2" crossorigin href="/fonts/quicksand-latin.woff2" />
    <meta property="og:image:alt" content="ReGen Civics - A thriving regenerative village community" />
    <meta property="og:site_name" content="ReGen Civics Alliance" />
    <meta property="og:locale" content="en_US" />
    <meta name="twitter:image:alt" content="ReGen Civics - A thriving regenerative village community" />
  </head><body><div id="root"></div></body></html>`;

function assetsDir(files: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "up-assets-"));
  for (const f of files) fs.writeFileSync(path.join(dir, f), "");
  return dir;
}

describe("applyUpShell (ADR-81)", () => {
  it("preloads the UP chunk, its stylesheet and Averta, and drops the hub font", () => {
    const dir = assetsDir(["index-abc.js", "UpApp-X1y2.js", "UpApp-Z9.css", "UpCurate-old.js"]);
    const out = applyUpShell(SHELL, dir);
    expect(out).toContain('<link rel="modulepreload" crossorigin href="/assets/UpApp-X1y2.js" />');
    expect(out).toContain('<link rel="preload" as="style" href="/assets/UpApp-Z9.css" />');
    for (const f of ["averta-light", "averta-regular", "averta-bold"]) {
      expect(out).toContain(`href="/api/up/fonts/${f}.woff2"`);
    }
    expect(out).not.toContain("quicksand-latin.woff2");
    expect(out).toContain('<meta property="og:site_name" content="United Planet · UP.Game" />');
    expect(out).toContain('<meta property="og:locale" content="en_GB" />');
    expect(out).not.toContain("ReGen Civics - A thriving");
    expect(out.match(/<\/head>/g)).toHaveLength(1);
  });

  it("preloads only the fonts when there is no build", () => {
    const out = applyUpShell(SHELL, path.join(os.tmpdir(), "no-such-dir-up"));
    expect(out).not.toContain("modulepreload");
    expect(out).toContain("averta-bold.woff2");
  });

  it("finds the chunk once per folder", () => {
    const dir = assetsDir(["UpApp-a.js"]);
    expect(findUpAssets(dir).js).toBe("UpApp-a.js");
    expect(findUpAssets(dir).css).toBeNull();
  });

  it("has its own share image and page titles", () => {
    expect(UP_OG_IMAGE).toMatch(/^https:\/\/assets\.regencivics\.earth\/up\//);
    expect(getUpPageContent("/quests/nutritious-food").title).toBe("Nutritious Food · United Planet · UP.Game");
    expect(getUpPageContent("/no-such").title).toBe("United Planet · UP.Game");
  });
});
