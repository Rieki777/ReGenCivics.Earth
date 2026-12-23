import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { PATHS } from "./mapData";
import { getLandmarkSrc, LANDMARK_PICTURES } from "./mapAssets";

const folder = path.resolve(__dirname, "../../../public/map/landmarks");

describe("landmark pictures", () => {
  it("asks only for pictures that exist", () => {
    for (const p of PATHS) {
      for (const node of p.nodes) {
        const src = getLandmarkSrc(node.id);
        if (src) expect(fs.existsSync(path.join(folder, `${node.id}.webp`)), src).toBe(true);
      }
    }
  });

  it("lists every picture in the folder, so a new one is drawn", () => {
    const files = fs.readdirSync(folder).filter((f) => f.endsWith(".webp")).map((f) => f.replace(/\.webp$/, ""));
    expect([...LANDMARK_PICTURES].sort()).toEqual(files.sort());
  });
});
