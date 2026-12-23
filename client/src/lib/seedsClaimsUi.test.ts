import { describe, expect, it } from "vitest";
import {
  EMPTY_SEEDS_CLAIM,
  adminListPageToApiPage,
  buildSeedsClaimSubmitInput,
  formatClaimFiledBy,
  formatClaimStatus,
  formatClaimUsd,
  isEvidenceImage,
  parseEvidenceUrls,
  parseUsdInput,
  readSeedsClaimDraft,
  seedsClaimProblems,
  seedsClaimUsd,
  type SeedsClaimFormData,
} from "./seedsClaimsUi";

const formBase: SeedsClaimFormData = {
  ...EMPTY_SEEDS_CLAIM,
  seedsAccount: "aliceaccount",
  found: true,
  totalUsd: 1200,
  baseWalletAddress: "0x1111111111111111111111111111111111111111",
  email: "alice@example.com",
};
const shot = { name: "shot.png", url: "https://assets.example/shot.png", size: 1, type: "image/png" };

describe("adminListPageToApiPage", () => {
  it("maps the UI's page 1 onto API offset page 0 so the first claims are not skipped", () => {
    expect(adminListPageToApiPage(1)).toBe(0);
    expect(adminListPageToApiPage(2)).toBe(1);
    expect(adminListPageToApiPage(0)).toBe(0);
    expect(adminListPageToApiPage(-4)).toBe(0);
  });
});

describe("buildSeedsClaimSubmitInput", () => {
  it("sends spent and claimed amounts from the found-account path", () => {
    const payload = buildSeedsClaimSubmitInput({ ...formBase, choice: "less", spentText: "200" }, 10);
    expect(payload.spentUsdAmount).toBe(200);
    expect(payload.claimedUsdAmount).toBe(1000);
    expect(payload.originalUsdTotal).toBe(1200);
    expect(payload.isDispute).toBe(false);
    expect(payload.regenAmount).toBe(10000);
    expect(payload.email).toBe("alice@example.com");
  });

  it("sends a custom total above our records, with files and links as evidence", () => {
    // Until ADR-86 an account with records had no way to ask for more than them.
    const payload = buildSeedsClaimSubmitInput(
      {
        ...formBase,
        choice: "custom",
        customText: "$2,500.50",
        disputeExplanation: "Bought more from a friend.",
        disputeEvidence: [shot],
        evidenceLinks: "https://explorer.telos.net/transaction/abc",
      },
      10,
    );
    expect(payload).toMatchObject({
      isDispute: true,
      originalUsdTotal: 1200,
      claimedUsdAmount: 2500.5,
      regenAmount: 25005,
      spentUsdAmount: 0,
    });
    expect(JSON.parse(payload.evidenceUrls!)).toEqual([
      shot.url,
      "https://explorer.telos.net/transaction/abc",
    ]);
  });

  it("leaves a custom claim's words and files out of a plain claim", () => {
    const payload = buildSeedsClaimSubmitInput(
      { ...formBase, customText: "9999", disputeExplanation: "Changed my mind.", disputeEvidence: [shot] },
      10,
    );
    expect(payload).toMatchObject({ isDispute: false, claimedUsdAmount: 1200 });
    expect(payload.disputeReason).toBeUndefined();
    expect(payload.evidenceUrls).toBeUndefined();
  });

  it("sends a custom total for an account with no records", () => {
    const payload = buildSeedsClaimSubmitInput(
      {
        ...formBase,
        found: false,
        totalUsd: 0,
        choice: "custom",
        customText: "350",
        disputeExplanation: "My account was renamed.",
        disputeEvidence: [shot],
      },
      10,
    );
    expect(payload.isDispute).toBe(true);
    expect(payload.claimedUsdAmount).toBe(350);
    expect(payload.spentUsdAmount).toBe(0);
    expect(payload.disputeReason).toBe("My account was renamed.");
    expect(payload.evidenceUrls).toBe(JSON.stringify(["https://assets.example/shot.png"]));
    expect(payload.regenAmount).toBe(3500);
  });
});

describe("parseUsdInput", () => {
  it.each([
    ["0", 0],
    ["0.5", 0.5],
    ["0,50", 0.5],
    ["1500", 1500],
    ["$1,500", 1500],
    ["1.500", 1500],
    ["1,500.50", 1500.5],
    ["1.500,50", 1500.5],
    ["1 500,50", 1500.5],
    ["1,000,000", 1000000],
    ["1500 USD", 1500],
    ["12.345", 12345],
    ["0.123", 0.12],
    ["12.", 12],
  ])("reads %s as %s", (typed, amount) => {
    expect(parseUsdInput(typed)).toBe(amount);
  });

  it.each([[""], ["abc"], ["-5"], ["."], ["1e9"], ["12 apples"]])("refuses %s", (typed) => {
    expect(parseUsdInput(typed)).toBeNull();
  });
});

describe("seedsClaimProblems", () => {
  const custom: SeedsClaimFormData = {
    ...formBase,
    choice: "custom",
    customText: "2000",
    disputeExplanation: "Bought from a friend.",
    disputeEvidence: [shot],
  };

  it("lets a complete claim of each kind go on", () => {
    expect(seedsClaimProblems(formBase, false)).toEqual({});
    expect(seedsClaimProblems({ ...formBase, choice: "less", spentText: "200" }, false)).toEqual({});
    expect(seedsClaimProblems(custom, true)).toEqual({});
  });

  it("names every missing part of a custom claim at once", () => {
    const problems = seedsClaimProblems({ ...formBase, choice: "custom" }, true);
    expect(Object.keys(problems).sort()).toEqual(["customText", "disputeEvidence", "disputeExplanation"]);
  });

  it("takes a link as proof when there is no file", () => {
    const linkOnly = { ...custom, disputeEvidence: [], evidenceLinks: "see https://explorer.telos.net/transaction/a" };
    expect(seedsClaimProblems(linkOnly, true)).toEqual({});
  });

  it("asks a signed-out claimant to sign in before proof", () => {
    expect(seedsClaimProblems(custom, false).disputeEvidence).toMatch(/Sign in/);
  });

  it("points somebody who sold everything on record at the custom total", () => {
    const problems = seedsClaimProblems({ ...formBase, choice: "less", spentText: "1200" }, true);
    expect(problems.spentText).toMatch(/My total is different/);
    expect(seedsClaimUsd({ ...formBase, choice: "less", spentText: "5000" })).toBe(0);
  });

  it("catches a slipped digit", () => {
    expect(seedsClaimProblems({ ...custom, customText: "20000000" }, true).customText).toMatch(/extra digit/);
  });
});

describe("readSeedsClaimDraft", () => {
  it("brings a draft back as it was saved", () => {
    const form: SeedsClaimFormData = { ...formBase, choice: "custom", customText: "0.50", disputeEvidence: [shot] };
    expect(readSeedsClaimDraft(JSON.stringify({ ...form, step: 3 }))).toEqual({ form, step: 3 });
  });

  it("reopens an old custom draft on the step that holds its fields", () => {
    // The old page saved these on step 1 and then drew nothing for them, so
    // everyone sent to sign in halfway came back to an empty page.
    const back = readSeedsClaimDraft(
      JSON.stringify({
        seedsAccount: "aliceaccount",
        isOnDisputePath: true,
        step: 1,
        spentAmount: 350,
        disputeExplanation: "My account was renamed.",
      }),
    );
    expect(back?.step).toBe(2);
    expect(back?.form).toMatchObject({ choice: "custom", customText: "350", found: false });
  });

  it("reads an old plain draft with a spent amount", () => {
    const back = readSeedsClaimDraft(
      JSON.stringify({ seedsAccount: "aliceaccount", totalUsd: 1200, hasSpentTokens: true, spentAmount: 200, step: 2 }),
    );
    expect(back?.form).toMatchObject({ choice: "less", spentText: "200", found: true });
  });

  it("ignores nothing, garbage, and a draft that only holds the email we filled in", () => {
    expect(readSeedsClaimDraft(null)).toBeNull();
    expect(readSeedsClaimDraft("{oops")).toBeNull();
    expect(readSeedsClaimDraft("[]")).toBeNull();
    expect(readSeedsClaimDraft(JSON.stringify({ email: "a@example.com", step: 1 }))).toBeNull();
  });

  it("never opens past the last step or without an account", () => {
    expect(readSeedsClaimDraft(JSON.stringify({ ...formBase, step: 9 }))?.step).toBe(4);
    expect(readSeedsClaimDraft(JSON.stringify({ ...formBase, seedsAccount: "", step: 3 }))?.step).toBe(1);
  });
});

describe("isEvidenceImage", () => {
  it("knows a picture from a document", () => {
    expect(isEvidenceImage("https://a.example/x.PNG?w=2")).toBe(true);
    expect(isEvidenceImage("https://a.example/x.pdf")).toBe(false);
  });
});

describe("parseEvidenceUrls", () => {
  it("drops anything that is not a web link, so nothing else becomes an href", () => {
    expect(
      parseEvidenceUrls(JSON.stringify(["javascript:alert(1)", "data:text/html,x", "//evil.example", "https://a.example/1"])),
    ).toEqual(["https://a.example/1"]);
    expect(parseEvidenceUrls("javascript:alert(1)")).toEqual([]);
  });

  it("reads the JSON array of URL strings the form stores", () => {
    expect(parseEvidenceUrls(JSON.stringify(["https://a.example/1", "https://a.example/2"]))).toEqual([
      "https://a.example/1",
      "https://a.example/2",
    ]);
  });

  it("accepts a bare URL and an array of { url } objects", () => {
    expect(parseEvidenceUrls("https://a.example/bare")).toEqual(["https://a.example/bare"]);
    expect(parseEvidenceUrls(JSON.stringify([{ url: "https://a.example/obj" }]))).toEqual([
      "https://a.example/obj",
    ]);
  });

  it("returns empty for missing or blank values", () => {
    expect(parseEvidenceUrls(null)).toEqual([]);
    expect(parseEvidenceUrls("")).toEqual([]);
    expect(parseEvidenceUrls("not-json-and-not-a-url")).toEqual([]);
  });
});

describe("formatClaimUsd", () => {
  it("formats finite amounts and dashes missing ones", () => {
    expect(formatClaimUsd(10668.2)).toMatch(/10,668\.20/);
    expect(formatClaimUsd(undefined)).toBe("-");
  });
});


describe("formatClaimStatus", () => {
  it("title-cases raw lowercase statuses", () => {
    expect(formatClaimStatus("pending")).toBe("Pending");
    expect(formatClaimStatus("approved")).toBe("Approved");
    expect(formatClaimStatus("flagged")).toBe("Flagged");
  });
});

describe("formatClaimFiledBy", () => {
  it("prefers human name with email", () => {
    expect(
      formatClaimFiledBy({
        filerName: "Ada Lovelace",
        email: "ada@example.com",
        seedsAccount: "adalovelace",
      }).line,
    ).toBe("Ada Lovelace · ada@example.com");
  });

  it("falls back to SEEDS account then email-only", () => {
    expect(
      formatClaimFiledBy({ email: "ada@example.com", seedsAccount: "adalovelace" }).line,
    ).toBe("adalovelace · ada@example.com");
    expect(formatClaimFiledBy({ email: "solo@example.com" }).line).toBe("solo@example.com");
  });
});
