import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cdnImg, resolveAssetUrl } from "./utils";

const HOST = "https://assets.regencivics.earth/";

describe("picture addresses on a page (ADR-95)", () => {
  it("end in .webp at a width from the list, so Cloudflare keeps them", () => {
    expect(cdnImg(`${HOST}a.png`, 480)).toBe("/img/480/a.png.webp");
    expect(cdnImg(`${HOST}a.png`, 500)).toBe("/img/640/a.png.webp");
    expect(cdnImg(`${HOST}a.webp`)).toBe("/img/1920/a.webp");
  });

  it("leave everything else alone, film above all", () => {
    for (const url of ["", "/images/a.webp", "https://img.youtube.com/vi/x/0.jpg", `${HOST}film.mp4`, "/img/480/a.png.webp"]) {
      expect(cdnImg(url, 480)).toBe(url);
      expect(resolveAssetUrl(url)).toBe(url);
    }
  });

  it("an uploaded picture is never asked for whole", () => {
    expect(resolveAssetUrl(`${HOST}uploads/7/me.jpg`, 128)).toBe("/img/128/uploads/7/me.jpg.webp");
    expect(resolveAssetUrl(`${HOST}uploads/7/me.jpg`)).toBe("/img/1200/uploads/7/me.jpg.webp");
    expect(resolveAssetUrl(null)).toBe("");
    expect(resolveAssetUrl(undefined)).toBe("");
  });

  it("no page builds the old address, or adds to an address after it is made", () => {
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((entry) => {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) return files(full);
        return /\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry) ? [full] : [];
      });
    const offenders = files(join(process.cwd(), "client", "src")).filter((file) => {
      const code = readFileSync(file, "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
      // A folder can't be a picture: cdnImg(".../quests") + "/quest-01.webp" was a 404 on every card.
      return /["'`]\/api\/img/.test(code) || /cdnImg\(\s*["'`]https:\/\/assets\.regencivics\.earth\/[^"'`.]*["'`]/.test(code);
    });
    expect(offenders).toEqual([]);
  });
});
