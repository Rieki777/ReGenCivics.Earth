import { describe, expect, it } from "vitest";
import { problems } from "./check-visitor-address.mjs";

const plain = (countedAs: string, n: number) => ({ name: `plain ${n}`, countedAs });

describe("reading the live site's answers", () => {
  it("is happy with one visitor, and with Cloudflare turning a header away", () => {
    expect(problems([plain("198.51.100.7", 1), plain("198.51.100.7", 2), { name: "ours", refused: true }])).toEqual([]);
  });

  it("says so when one caller is counted as several", () => {
    expect(problems([plain("84.17.44.226", 1), plain("84.17.44.229", 2)])[0]).toContain("counted as 2 visitors");
  });

  it("says so when a made-up address is believed", () => {
    expect(problems([plain("198.51.100.7", 1), { name: "ours", countedAs: "203.0.113.9" }])[0]).toContain("made up");
  });

  it("never passes on silence", () => {
    expect(problems([])).toEqual(["nothing was measured"]);
    expect(problems([{ name: "plain 1", error: "status 404" }])).toHaveLength(2);
    expect(problems([{ name: "ours", refused: true }])).toEqual(["nothing was measured"]);
  });
});
