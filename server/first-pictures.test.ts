/**
 * The picture behind a page's first words is named in the page's head
 * (shared/firstPictures.ts). It only helps if the page then draws that very
 * file: another size, or none, and the visitor downloads two.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_ROUTE_PATTERNS } from "@shared/appRoutes";
import { FIRST_PICTURE_PATHS, askForPicture, firstPicture, firstPictureTag } from "@shared/firstPictures";

const SRC = join(__dirname, "..", "client", "src");
const pages = readdirSync(SRC, { recursive: true })
  .map((f) => String(f).split("\\").join("/"))
  .filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"))
  .map((f) => readFileSync(join(SRC, f), "utf8"))
  .join("\n");
const attribute = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1]?.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&amp;/g, "&");

describe("the first picture of a page", () => {
  it.each(FIRST_PICTURE_PATHS)("%s asks for the file it draws", (path) => {
    expect(APP_ROUTE_PATTERNS as readonly string[]).toContain(path);
    expect(pages).toContain(`firstPicture("${path}")`);
    const tag = firstPictureTag(path);
    const drawn = firstPicture(path);
    expect(tag).toMatch(/^<link rel="preload" as="image" [^<>]*\/>$/);
    expect(attribute(tag, "href")).toBe(drawn.src);
    expect(attribute(tag, "imagesrcset")).toBe(drawn.srcSet);
    expect(attribute(tag, "imagesizes")).toBe(drawn.sizes);
    expect(drawn.srcSet).toContain("/img/800/");
    // Not "when it comes into view": it is in view.
    expect(drawn).toMatchObject({ loading: "eager", fetchPriority: "high" });
  });

  it("every page that draws one is in the table", () => {
    const drawn = new Set([...pages.matchAll(/firstPicture\("([^"]+)"\)/g)].map((m) => m[1]));
    expect([...drawn].sort()).toEqual([...FIRST_PICTURE_PATHS].sort());
  });

  it("is left out where nobody would see it", () => {
    for (const path of ["/", "/fund", "/nowhere", "/team/", "constructor", "/ship/book"]) expect(firstPictureTag(path), path).toBe("");
    // A member's /apply opens on the form.
    expect(firstPictureTag("/apply")).not.toBe("");
    expect(firstPictureTag("/apply", { signedIn: true })).toBe("");
    expect(firstPictureTag("/team", { signedIn: true })).not.toBe("");
  });

  it("keeps an address from ending its own attribute", () => {
    expect(askForPicture({ src: 'https://x.example/a"><script>.png?a=1&b=2' })).toBe('<link rel="preload" as="image" href="https://x.example/a&quot;>&lt;script>.png?a=1&amp;b=2" />');
  });

  it("the server puts it in the head, except on a page that isn't there", () => {
    const vite = readFileSync(join(__dirname, "_core", "vite.ts"), "utf8");
    expect(vite).toMatch(/!isNotFound \? firstPictureTag\(reqPath, \{ signedIn: hasSession \}\) : ""/);
  });
});
