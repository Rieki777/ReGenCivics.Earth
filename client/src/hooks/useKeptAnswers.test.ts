/** Which answers go to the server, and what a newer row does to a form that is open. */
import { describe, expect, it } from "vitest";
import { changed, follow } from "./useKeptAnswers";

const doc = (url: string) => ({ url });
const base = { name: "Quinta", notes: "Call Ana.", people: 6 as number | null, uses: ["farm"], files: [doc("a"), doc("b")] };

describe("what was changed", () => {
  it("is every field that differs, the cleared ones included, and nothing else", () => {
    expect(changed({ ...base, notes: "", people: null }, base)).toEqual({ notes: "", people: null });
    expect(changed({ ...base, uses: ["farm"], files: [doc("a"), doc("b")] }, base)).toEqual({});
  });
});

describe("a newer row from another device", () => {
  it("fills every field that wasn't touched here", () => {
    const row = { ...base, name: "Quinta do Vale", notes: "Call Rui.", people: 8 };
    expect(follow({ ...base, notes: "" }, base, row)).toEqual({ ...row, notes: "" });
  });

  it("keeps the files that were added here, and drops the ones taken out here", () => {
    const row = { ...base, files: [doc("a"), doc("b"), doc("theirs")] };
    expect(follow({ ...base, files: [doc("b"), doc("mine")] }, base, row).files).toEqual([doc("b"), doc("theirs"), doc("mine")]);
    expect(follow({ ...base, files: [] }, base, row).files).toEqual([doc("theirs")]);
  });
});
