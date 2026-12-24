import { describe, expect, it } from "vitest";
import {
  PICTURE_WIDTHS,
  originalOfPicture,
  originalUrl,
  pictureAddress,
  pictureWidth,
  readPictureAddress,
  storageKeyOf,
} from "./pictureAddress";

const HOST = "https://assets.regencivics.earth/";

describe("the address of a picture (ADR-95)", () => {
  it("ends in .webp, and a .webp file keeps its name", () => {
    expect(pictureAddress(`${HOST}OfqiIKxSsWfMhFwN.webp`, 1920)).toBe("/img/1920/OfqiIKxSsWfMhFwN.webp");
    expect(pictureAddress(`${HOST}photo.jpg`, 480)).toBe("/img/480/photo.jpg.webp");
    expect(pictureAddress(`${HOST}uploads/7/me.PNG`, 64)).toBe("/img/64/uploads/7/me.PNG.webp");
  });

  it("reads back to the same file, whatever the file is called", () => {
    const keys = [
      "photo.webp",
      "photo.jpg",
      "photo.jpg.webp",
      "photo.jpg.webp.webp",
      "photo.webp.jpg",
      "PHOTO.WEBP",
      "PHOTO.JPG",
      "v1.2.webp",
      "v1.2",
      "no-ending",
      "no-ending.file",
      "no-ending.file.webp",
      "odd.name.",
      "core/home-hero-640.webp",
      "uploads/12/A b+c&d=e#f?g,h;i.png",
      "generated/blog/Ärger über Bäume 森.jpg",
      "it's (new) *final*!.jpg",
      "100%.png",
      "a%20b.png",
      "deep/er/and/deeper/x.gif",
    ];
    const seen = new Set<string>();
    for (const key of keys) {
      // From the key's own encoded URL, as a careful caller writes it.
      const address = pictureAddress(originalUrl(key), 800)!;
      expect(address, key).toMatch(/^\/img\/800\/[A-Za-z0-9%._~/-]+\.webp$/);
      expect(readPictureAddress(address), key).toEqual({ key, width: 800 });
      // As a browser passes it on.
      expect(readPictureAddress(new URL(address, "https://regencivics.earth").pathname), key).toEqual({ key, width: 800 });
      expect(originalOfPicture(address), key).toBe(originalUrl(key));
      seen.add(address);
    }
    expect(seen.size).toBe(keys.length);
  });

  it("takes a stored URL that was never encoded", () => {
    expect(storageKeyOf(`${HOST}uploads/1/my photo é.jpg`)).toBe("uploads/1/my photo é.jpg");
    expect(storageKeyOf(`${HOST}100%.png`)).toBe("100%.png");
  });

  it("rounds widths up to the list, and only answers to the list", () => {
    expect(pictureWidth(96)).toBe(128);
    expect(pictureWidth(641)).toBe(720);
    expect(pictureWidth(1200)).toBe(1200);
    expect(pictureWidth(9999)).toBe(2400);
    for (const none of [undefined, null, 0, -5, NaN]) expect(pictureWidth(none)).toBe(1920);
    expect([...PICTURE_WIDTHS]).toEqual([...PICTURE_WIDTHS].sort((a, b) => a - b));
    for (const width of ["641", "0", "0640", "99999", "abc", "-64", "64.0"]) {
      expect(readPictureAddress(`/img/${width}/photo.webp`), width).toBeNull();
    }
  });

  it("is nothing for other sites, relative addresses, sound, film and papers", () => {
    for (const url of [
      "https://example.com/assets.regencivics.earth/a.png",
      "https://assets.regencivics.earth.example.com/a.png",
      "https://img.youtube.com/vi/x/0.jpg",
      "/images/a.png",
      "/img/480/a.webp",
      "/api/img?url=https%3A%2F%2Fassets.regencivics.earth%2Fa.png",
      "",
      HOST,
      `${HOST}a//b.png`,
      `${HOST}a%2Fb.png`,
      `${HOST}TfYrpbnmJmpWuEeg.mp4`,
      `${HOST}uploads/7/clip.MOV`,
      `${HOST}uploads/7/letter.pdf`,
    ]) {
      expect(pictureAddress(url, 480), url).toBeNull();
    }
  });

  it("refuses an address nobody here would write", () => {
    for (const path of [
      "/img/480/",
      "/img/480/photo.jpg",
      "/img/480/photo",
      "/img/480/a//b.webp",
      "/img/480/a/../b.webp",
      "/img/480/a/%2e%2e/b.webp",
      "/img/480/a%2Fb.webp",
      "/img/480/a%5Cb.webp",
      "/img/480/a%00b.webp",
      "/img/480/%E0%A4%A.webp",
      "/img/480/.file.webp",
      "/img/480/clip.mp4.file.webp",
      `/img/480/${"a".repeat(1100)}.webp`,
      "/images/480/photo.webp",
    ]) {
      expect(readPictureAddress(path), path).toBeNull();
    }
  });

  it("finds the original behind new and old addresses", () => {
    const old = `/api/img?url=${encodeURIComponent(`${HOST}lbnKFdCSSCxSsgLa.png`)}&w=480&q=75`;
    expect(originalOfPicture(old)).toBe(`${HOST}lbnKFdCSSCxSsgLa.png`);
    expect(originalOfPicture(`https://regencivics.earth${old}`)).toBe(`${HOST}lbnKFdCSSCxSsgLa.png`);
    expect(originalOfPicture("https://regencivics.earth/img/480/lbnKFdCSSCxSsgLa.png.webp")).toBe(`${HOST}lbnKFdCSSCxSsgLa.png`);
    expect(originalOfPicture("/images/quests/quest-00-fire.webp")).toBeNull();
    expect(originalOfPicture("/api/img?url=https%3A%2F%2Fexample.com%2Fa.png")).toBeNull();
    expect(originalOfPicture("")).toBeNull();
  });
});
