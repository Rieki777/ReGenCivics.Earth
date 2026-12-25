import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cdnImg, pictureSet, resolveAssetUrl } from "./utils";

const HOST = "https://assets.regencivics.earth/";

function pageFiles(dir = join(process.cwd(), "client", "src")): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return pageFiles(full);
    return /\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry) ? [full] : [];
  });
}

describe("picture addresses on a page (ADR-95)", () => {
  it("end in .webp at a width from the list, so Cloudflare keeps them", () => {
    expect(cdnImg(`${HOST}a.png`, 480)).toBe("/img/480/a.png.webp");
    expect(cdnImg(`${HOST}a.png`, 500)).toBe("/img/640/a.png.webp");
    expect(cdnImg(`${HOST}a.webp`)).toBe("/img/1920/a.webp");
  });

  it("leave everything else alone, film above all", () => {
    for (const url of ["", "https://img.youtube.com/vi/x/0.jpg", `${HOST}film.mp4`, "/img/480/a.png.webp", "/api/og?type=forum&id=1.png", "/films/a.mp4", "/images/a.svg", "/images/a.gif"]) {
      expect(cdnImg(url, 480)).toBe(url);
      expect(resolveAssetUrl(url)).toBe(url);
    }
  });

  it("bring the site's own pictures at the width asked for (ADR-98)", () => {
    expect(cdnImg("/images/roles/a.webp", 480)).toBe("/img/480/~/images/roles/a.webp");
    expect(cdnImg("/images/a.png?v=2", 480)).toBe("/img/480/~/images/a.png.webp?v=2");
    // Nobody said how wide: the file itself, as before.
    expect(cdnImg("/images/roles/a.webp")).toBe("/images/roles/a.webp");
  });

  it("offer a picture at every width, whichever address it came with", () => {
    const drawn = { phone: "100vw", computer: "380px" };
    expect(pictureSet("/images/a.webp?v=2", drawn, [320, 800, 1200])).toEqual({
      src: "/img/800/~/images/a.webp?v=2",
      srcSet: "/img/320/~/images/a.webp?v=2 320w, /img/800/~/images/a.webp?v=2 800w, /img/1200/~/images/a.webp?v=2 1200w",
      // A phone with three dots to a pixel gets two.
      sizes: "(max-width: 767px) and (min-resolution: 2.5dppx) calc(100vw * 0.6), (max-width: 767px) 100vw, 380px",
    });
    expect(pictureSet("/img/1920/~/images/a.webp?v=2", drawn, [320]).srcSet).toBe("/img/320/~/images/a.webp?v=2 320w");
    for (const stored of [`${HOST}a.png`, "/img/1920/a.png.webp"]) expect(pictureSet(stored, drawn, [320]).srcSet).toBe("/img/320/a.png.webp 320w");
    expect(pictureSet("https://i.ytimg.com/vi/x/0.jpg", drawn)).toEqual({ src: "https://i.ytimg.com/vi/x/0.jpg" });
  });

  it("no page draws one of the site's own paintings whole", () => {
    // src="/images/..." sends a phone the file made for a large screen. The
    // welcome's two are preloaded by name in index.html, at the size they show.
    const whole = /<(?:img|BlurImage|LazyImage|SmartImage)\b[^>]*?\ssrc=(?:"|\{["'`])\/(?!img\/)[^"'`]+\.(?:webp|jpe?g|png)/g;
    const fine = /community-hero|emblem-288|icon-192|blog-hero-bridging-worlds|quest-(?:hero|acts|remembers)|2017\.webp/;
    // A stored one without a width comes at 1920.
    const unsized = /<img\b[^>]*?\ssrc=\{cdnImg\([^,()]*\)\}/g;
    expect('<img alt="" src="/images/a.webp" />'.match(whole)).toHaveLength(1);
    expect("<img src={cdnImg(url)} />".match(unsized)).toHaveLength(1);
    expect("<img src={cdnImg(url, 240)} />".match(unsized)).toBeNull();
    expect('<img {...pictureSet("/images/a.webp", drawn)} />'.match(whole)).toBeNull();
    const found = pageFiles().flatMap((file) => {
      const code = readFileSync(file, "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
      return [...(code.match(whole) ?? []), ...(code.match(unsized) ?? [])]
        .filter((tag) => !fine.test(tag))
        .map((tag) => `${file.split(/[\\/]/).pop()}: ${tag.replace(/\s+/g, " ").slice(-70)}`);
    });
    expect(found).toEqual([]);
  });

  it("an uploaded picture is never asked for whole", () => {
    expect(resolveAssetUrl(`${HOST}uploads/7/me.jpg`, 128)).toBe("/img/128/uploads/7/me.jpg.webp");
    expect(resolveAssetUrl(`${HOST}uploads/7/me.jpg`)).toBe("/img/1200/uploads/7/me.jpg.webp");
    expect(resolveAssetUrl(null)).toBe("");
    expect(resolveAssetUrl(undefined)).toBe("");
  });

  it("no page builds the old address, or adds to an address after it is made", () => {
    const offenders = pageFiles().filter((file) => {
      const code = readFileSync(file, "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
      // A folder can't be a picture: cdnImg(".../quests") + "/quest-01.webp" was a 404 on every card.
      return /["'`]\/api\/img/.test(code) || /cdnImg\(\s*["'`]https:\/\/assets\.regencivics\.earth\/[^"'`.]*["'`]/.test(code);
    });
    expect(offenders).toEqual([]);
  });

  it("no page shows a person's picture whole: an upload can be 10 MB", () => {
    // src={person.avatarUrl} as it is, in any spelling. The name is what gives
    // it away, so an avatar component's prop is called avatarUrl too.
    const whole = /\bsrc=\{\s*[\w.?!]*avatar(?:Url)?[\s}!]/i;
    expect(whole.test("<img src={a.avatarUrl} />")).toBe(true);
    expect(whole.test("<img src={resolveAssetUrl(a.avatarUrl, 128)} />")).toBe(false);
    expect(pageFiles().filter((file) => whole.test(readFileSync(file, "utf8")))).toEqual([]);
  });

  it("the upload scripts name the address pages use", () => {
    const dir = join(process.cwd(), "scripts");
    const scripts = readdirSync(dir).filter((name) => /^upload-.*\.mjs$/.test(name));
    expect(scripts.length).toBeGreaterThan(2);
    expect(scripts.filter((name) => readFileSync(join(dir, name), "utf8").includes("/api/img"))).toEqual([]);
  });
});
