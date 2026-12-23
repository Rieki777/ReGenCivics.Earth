import { describe, expect, it } from "vitest";
import { decodeInviteCode, encodeInviteCode } from "./inviteCode";

describe("invite codes", () => {
  it.each([1, 9, 12, 345, 98_765, 1_234_567, 2_147_483_647])("round-trips account %i", (id) => {
    expect(decodeInviteCode(encodeInviteCode(id))).toBe(id);
  });

  it("still reads links people have already shared", () => {
    expect(encodeInviteCode(12)).toBe("MTI");
    expect(decodeInviteCode("MTI")).toBe(12);
  });

  it.each([
    ["nothing", null],
    ["an empty value", ""],
    ["a handle", "willow"],
    ["a handle with numbers", "mti"],
    ["a game id", "amora"],
    ["12abc", "MTJhYmM"],
    ["a leading zero", "MDEy"],
    ["zero", "MA"],
    ["-5", "LTU"],
    ["1e3", "MWUz"],
    ["an id too big for the column", "OTk5OTk5OTk5OQ"],
    ["the same code with its padding left on", "MTI="],
    ["not base64", "%%%"],
  ])("refuses %s", (_label, code) => {
    expect(decodeInviteCode(code)).toBeNull();
  });
});
