/**
 * The hub's reader of a village's share document (ADR-81, share-contract
 * sections 4, 6 and 8). The documents here were built and signed by Village
 * OS's own `buildShareDoc` and `signDocument` (server/test-fixtures/
 * village-share-*.json; how they were made is in that file's `note`), so the
 * reader is tested on the village's real output, not on a hand-copied shape.
 *
 * The parity block repeats every case of the village's own reader test
 * (Village OS shared/crowdpool/share.test.ts, SPEC-C25, contract v1.2.2 at
 * 6ba207e7) and expects the same refusal code. ALL is a campaign whose village
 * made all four tallies public; DEFAULT keeps shortlisted and delivered in admin.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  canonicalJson,
  formatMinor,
  parseCampaignAddress,
  publicTiers,
  readShareDoc,
  refreshIntervalMs,
  signingBody,
  type ShareDocShared,
} from "./villageShare";

const load = (f: string) => JSON.parse(readFileSync(`server/test-fixtures/${f}`, "utf8"));
const V1 = load("village-share-v1.2-all-public.json");
const V12 = load("village-share-v1.2.json");
const EXPECT = { origin: "https://village.example", instanceId: "inst-1", slug: "founding" };

/** The v1 document without its proof, fresh each time. */
const doc = (): Record<string, any> => {
  const { proof, ...rest } = structuredClone(V1.signed);
  return rest;
};

describe("canonical bytes match the village's", () => {
  it("writes the village's own pinned fixture byte for byte (Village OS shared/canonicalJson.test.ts)", () => {
    const FIXTURE = { b: [3, { z: 1, a: [2, 1] }], a: "x", n: null, c: { y: true, x: 0 } };
    expect(canonicalJson(FIXTURE)).toBe('{"a":"x","b":[3,{"a":[2,1],"z":1}],"c":{"x":0,"y":true},"n":null}');
  });

  it("signingBody is the document without proof, with signedAt from the proof", () => {
    const signed = V1.signed;
    expect(signingBody(signed)).toBe(canonicalJson({ ...doc(), signedAt: signed.proof.signedAt }));
    expect(signingBody(signed)).not.toContain('"proof"');
  });
});

describe("parity with the village's reader (SPEC-C25)", () => {
  it("accepts what the village builds, and the withdrawn form", () => {
    expect(readShareDoc(doc())).toMatchObject({ ok: true });
    const { proof: _p, ...byDefault } = V12.signed;
    expect(readShareDoc(byDefault)).toMatchObject({ ok: true });
    const { proof, ...withdrawn } = V1.withdrawn;
    expect(readShareDoc(withdrawn)).toMatchObject({ ok: true, doc: { shared: false } });
  });

  it("refuses an amount beside a name", () => {
    const bad = doc();
    bad.cofounders.named[0].cashMinor = 100;
    expect(readShareDoc(bad)).toEqual({ ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" });
  });

  it("refuses totals below the floor, a cash need, a join link off the village, a missing disclaimer, an unknown version", () => {
    const t = doc();
    t.tally.confirmed.cashMinor = 100;
    expect(readShareDoc(t)).toEqual({ ok: false, problem: "TOTAL_BELOW_FLOOR" });
    const n = doc();
    n.needs.push({ id: "x", kind: "cash" });
    expect(readShareDoc(n)).toEqual({ ok: false, problem: "CASH_NEED_PRESENT" });
    const j = doc();
    j.joinUrl = "https://elsewhere.example/crowdpool/founding";
    expect(readShareDoc(j)).toEqual({ ok: false, problem: "JOIN_OFF_ORIGIN" });
    const d = doc();
    d.disclaimer.text = " ";
    expect(readShareDoc(d)).toEqual({ ok: false, problem: "NO_DISCLAIMER" });
    expect(readShareDoc({ ...doc(), v: 2 })).toEqual({ ok: false, problem: "UNKNOWN_VERSION" });
  });

  it("refuses what is not a campaign document at all", () => {
    expect(readShareDoc(null)).toEqual({ ok: false, problem: "NOT_AN_OBJECT" });
    expect(readShareDoc([doc()])).toEqual({ ok: false, problem: "NOT_AN_OBJECT" });
    expect(readShareDoc({ ...doc(), type: "village" })).toEqual({ ok: false, problem: "WRONG_TYPE" });
    expect(readShareDoc({ ...doc(), campaign: { ...doc().campaign, mode: "auction" } })).toEqual({ ok: false, problem: "MISSING_FIELD" });
    // v1.2: every tally key is present; a private one is null, never absent.
    const missing = doc();
    delete missing.tally.offered;
    expect(readShareDoc(missing)).toEqual({ ok: false, problem: "MISSING_FIELD" });
    const noDisclaimer = doc();
    delete noDisclaimer.disclaimer;
    expect(readShareDoc(noDisclaimer)).toEqual({ ok: false, problem: "NO_DISCLAIMER" });
  });
});

describe("the hub's own checks", () => {
  it("refuses a document for another village or another campaign", () => {
    expect(readShareDoc(doc(), EXPECT)).toMatchObject({ ok: true });
    expect(readShareDoc(doc(), { ...EXPECT, instanceId: "inst-2" })).toEqual({ ok: false, problem: "NOT_THIS_CAMPAIGN" });
    expect(readShareDoc(doc(), { ...EXPECT, slug: "other" })).toEqual({ ok: false, problem: "NOT_THIS_CAMPAIGN" });
    expect(readShareDoc(doc(), { ...EXPECT, origin: "https://other.example" })).toEqual({ ok: false, problem: "NOT_THIS_CAMPAIGN" });
    // A withdrawal for another campaign never hides this one.
    const { proof, ...withdrawn } = V1.withdrawn;
    expect(readShareDoc({ ...withdrawn, campaign: { id: "c", slug: "other" } }, EXPECT)).toEqual({ ok: false, problem: "NOT_THIS_CAMPAIGN" });
  });

  it("refuses a join link that is http, carries credentials, or is not a URL", () => {
    for (const joinUrl of ["http://village.example/crowdpool/founding", "https://me:pw@village.example/crowdpool/founding", "javascript:alert(1)", "/crowdpool/founding"]) {
      expect(readShareDoc({ ...doc(), joinUrl }), joinUrl).toEqual({ ok: false, problem: "JOIN_OFF_ORIGIN" });
    }
  });

  it("refuses a name shaped like an address or a long number, as the village's publishableName would", () => {
    for (const displayName of ["ana@mail.example", "Ana 5551234567"]) {
      const d = doc();
      d.cofounders.named[0].displayName = displayName;
      expect(readShareDoc(d), displayName).toEqual({ ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" });
    }
  });

  it("refuses a field the page shows with the wrong shape or length", () => {
    const cases: Array<(d: Record<string, any>) => void> = [
      (d) => (d.campaign.title = { html: "<b>x</b>" }),
      (d) => (d.campaign.title = "x".repeat(201)),
      (d) => (d.campaign.summary = "x".repeat(2001)),
      (d) => (d.campaign.currency = "euro"),
      (d) => (d.campaign.closesOn = "next June"),
      (d) => (d.campaign.status = "booming"),
      (d) => (d.terms.roleRequired = false),
      (d) => (d.targets.cashMinor = -1),
      (d) => (d.targets.valueMinor = 1.5),
      (d) => (d.needs[0].label = "x".repeat(121)),
      (d) => (d.needs[0].wanted = "2"),
      (d) => (d.lots[0].taken = "maybe"),
      (d) => (d.disclaimer.investorUrl = "http://village.example/invest"),
      (d) => (d.disclaimer.investorUrl = "javascript:alert(1)"),
      (d) => (d.disclaimer.text = "x".repeat(601)),
      (d) => (d.lots = Array.from({ length: 1001 }, (_, i) => ({ ...d.lots[0], id: `l${i}` }))),
      (d) => (d.tally.waitingOnPerson = -2),
      (d) => (d.generatedAt = "yesterday"),
    ];
    for (const [i, mutate] of cases.entries()) {
      const d = doc();
      mutate(d);
      expect(readShareDoc(d), `case ${i}`).toEqual({ ok: false, problem: "BAD_FIELD" });
    }
  });

  it("keeps only the fields it knows, so an added field is never stored or shown", () => {
    const d = doc();
    d.secret = "kept by nobody";
    d.campaign.internalNote = "x";
    d.needs[0].assignedTo = "someone";
    const read = readShareDoc(d, EXPECT);
    expect(read.ok).toBe(true);
    const out = JSON.stringify(read.ok && read.doc);
    expect(out).not.toContain("secret");
    expect(out).not.toContain("internalNote");
    expect(out).not.toContain("assignedTo");
  });

  it("never throws on hostile input", () => {
    const d = doc();
    Object.defineProperty(d, "tally", { get: () => { throw new Error("boom"); }, enumerable: true });
    expect(readShareDoc(d)).toMatchObject({ ok: false });
  });
});

describe("what ADV broke on the reader side (K11)", () => {
  /** Characters that show nothing, built from code points so the test file carries none. */
  const invisible = String.fromCharCode(0x200b, 0x200c, 0x200d, 0x2060, 0xfeff, 0x00ad, 0x200e, 0x3164, 0x20, 0xa0, 0x3000);

  it("enforces a floor of 3 whatever the document says", () => {
    const d = doc();
    d.tally.floor = 1;
    d.tally.confirmed.valueMinor = 25_000_000;
    d.tally.confirmed.cashMinor = 5_000_000;
    expect(readShareDoc(d)).toEqual({ ok: false, problem: "TOTAL_BELOW_FLOOR" });
    // Control: three offers carry totals under a document floor of 1, and the floor reads as 3.
    const ok = doc();
    ok.tally.floor = 1;
    ok.tally.confirmed = { offers: 3, places: 3, placesByCategory: {}, valueMinor: 75_000_000, cashMinor: 15_000_000 };
    const read = readShareDoc(ok);
    expect(read).toMatchObject({ ok: true });
    expect((read as { doc: ShareDocShared }).doc.tally.floor).toBe(3);
    // A village may set a higher floor, and the hub holds it to it.
    const five = doc();
    five.tally.floor = 5;
    five.tally.confirmed = { offers: 4, places: 4, placesByCategory: {}, valueMinor: 1, cashMinor: null };
    expect(readShareDoc(five)).toEqual({ ok: false, problem: "TOTAL_BELOW_FLOOR" });
  });

  it("refuses cash per place worked from a tally below the floor, or from a private one", () => {
    const d = doc();
    d.cashPerOpenPlace.basis = "confirmed";
    expect(readShareDoc(d)).toEqual({ ok: false, problem: "TOTAL_BELOW_FLOOR" });
    const { proof, ...byDefault } = structuredClone(V12.signed);
    byDefault.cashPerOpenPlace.basis = "shortlisted";
    expect(readShareDoc(byDefault)).toEqual({ ok: false, problem: "TOTAL_BELOW_FLOOR" });
    // Control: a basis that reached the floor reads.
    const ok = doc();
    ok.tally.confirmed = { offers: 3, places: 3, placesByCategory: {}, valueMinor: 75_000_000, cashMinor: 15_000_000 };
    ok.cashPerOpenPlace.basis = "confirmed";
    expect(readShareDoc(ok)).toMatchObject({ ok: true });
  });

  it("refuses a disclaimer of any default-ignorable characters: Hangul fillers, variation selectors, tags", () => {
    const ignorable = String.fromCodePoint(0x115f, 0x1160, 0x3164, 0xffa0, 0x034f, 0x17b4, 0x17b5, 0x180b, 0x180f, 0xfe00, 0xfe0f, 0x2065, 0xfff0, 0x1bca0, 0xe0001, 0xe0020, 0xe0100);
    // The half fill space and the null notehead draw nothing either (v1.2.9, K28 (g)).
    for (const text of [ignorable, String.fromCodePoint(0x3164).repeat(40), String.fromCodePoint(0xfe0f, 0x17b4, 0xe0100), String.fromCodePoint(0x2800).repeat(12), String.fromCodePoint(0x303f, 0x1d159, 0x303f)]) {
      const d = doc();
      d.disclaimer.text = text;
      expect(readShareDoc(d)).toEqual({ ok: false, problem: "NO_DISCLAIMER" });
    }
    // Control: real words among them still read.
    const ok = doc();
    ok.disclaimer.text = `${ignorable}Join as a co-founder.`;
    expect(readShareDoc(ok)).toMatchObject({ ok: true });
  });

  it("refuses a disclaimer or name made of control and format characters (v1.2.4)", () => {
    const controls = String.fromCodePoint(0x0001, 0x0007, 0x007f, 0x0085, 0x009f, 0xfff9, 0xfffb, 0x13430, 0x0600);
    const d = doc();
    d.disclaimer.text = controls;
    expect(readShareDoc(d)).toEqual({ ok: false, problem: "NO_DISCLAIMER" });
    const n = doc();
    n.cofounders.named[0].displayName = controls;
    expect(readShareDoc(n)).toEqual({ ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" });
    // A control character inside a real name is more than a name: the village's rule strips it, so the two differ.
    const inside = doc();
    inside.cofounders.named[0].displayName = `Ana${String.fromCharCode(0x0007)}`;
    expect(readShareDoc(inside)).toEqual({ ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" });
    // Control: words among them still read as a disclaimer.
    const ok = doc();
    ok.disclaimer.text = `${controls}Join as a co-founder.`;
    expect(readShareDoc(ok)).toMatchObject({ ok: true });
  });

  it("refuses a disclaimer with no visible text, zero-width characters and all", () => {
    const d = doc();
    d.disclaimer.text = invisible;
    expect(readShareDoc(d)).toEqual({ ok: false, problem: "NO_DISCLAIMER" });
    const ok = doc();
    ok.disclaimer.text = `${invisible}Join as a co-founder.${invisible}`;
    expect(readShareDoc(ok)).toMatchObject({ ok: true });
  });

  it("refuses an invisible title, label or name", () => {
    for (const mutate of [(d: Record<string, any>) => (d.campaign.title = invisible), (d: Record<string, any>) => (d.needs[0].label = invisible), (d: Record<string, any>) => (d.village.name = invisible)]) {
      const d = doc();
      mutate(d);
      expect(readShareDoc(d)).toEqual({ ok: false, problem: "BAD_FIELD" });
    }
    // A name with spaces in it fails the village's own name rule first, as on the village side.
    const spaced = doc();
    spaced.cofounders.named[0].displayName = invisible;
    expect(readShareDoc(spaced)).toEqual({ ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" });
    // A name of zero-width characters or Braille blanks alone is no name to the village's rule either (v1.2.3).
    for (const name of [String.fromCharCode(0x200b, 0x200d, 0x2060), String.fromCharCode(0x2800, 0x2800)]) {
      const zeroWidth = doc();
      zeroWidth.cofounders.named[0].displayName = name;
      expect(readShareDoc(zeroWidth)).toEqual({ ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" });
    }
  });
});

describe("the village reader's tighter checks, matched (v1.2.2 6ba207e7, less the rounding R45 dropped)", () => {
  /** A tally at or above the floor, with totals. */
  const above = (valueMinor: number, cashMinor: number) => ({ offers: 3, places: 3, placesByCategory: {}, valueMinor, cashMinor });

  it("shows live, exact figures: nothing is rounded or refused for not being rounded (R45)", () => {
    const d = doc();
    d.tally.confirmed = above(75_000_001, 15_250_050);
    const read = readShareDoc(d);
    expect(read).toMatchObject({ ok: true });
    expect((read as { doc: ShareDocShared }).doc.tally.confirmed).toMatchObject({ valueMinor: 75_000_001, cashMinor: 15_250_050 });
    // A step field from an older draft is ignored, never read.
    const old = doc();
    old.tally.publicRoundingWhole = 5;
    old.tally.confirmed = above(1_234_567, 89);
    expect(readShareDoc(old)).toMatchObject({ ok: true });
    expect(JSON.stringify((readShareDoc(old) as { doc: ShareDocShared }).doc)).not.toContain("publicRoundingWhole");
  });

  it("refuses money that isn't a whole, non-negative count of minor units (v1.2.3)", () => {
    for (const valueMinor of ["75000000", -1_000_000, 1.5, undefined, Number.MAX_SAFE_INTEGER + 2]) {
      const d = doc();
      d.tally.confirmed = { ...above(75_000_000, 15_000_000), valueMinor };
      expect(readShareDoc(d), String(valueMinor)).toEqual({ ok: false, problem: "MISSING_FIELD" });
    }
  });

  it("requires the campaign's currency", () => {
    const d = doc();
    delete d.campaign.currency;
    expect(readShareDoc(d)).toEqual({ ok: false, problem: "MISSING_FIELD" });
  });

  it("refuses a waiting count without a public shortlist", () => {
    const { proof, ...d } = structuredClone(V12.signed);
    expect(readShareDoc(d)).toMatchObject({ ok: true });
    d.tally.waitingOnPerson = 0;
    expect(readShareDoc(d)).toEqual({ ok: false, problem: "TOTAL_BELOW_FLOOR" });
  });

  it("finds an address or a long number however it is written (ADV on v1.2.4, the rule of v1.2.5)", () => {
    const cp = (...c: number[]) => String.fromCodePoint(...c);
    const fullWidth = (digits: string) => [...digits].map((d) => cp(0xff10 + Number(d))).join("");
    const arabicIndic = (digits: string) => [...digits].map((d) => cp(0x0660 + Number(d))).join("");
    const bypasses = [
      `Ana ${fullWidth("8885551234")}`,
      `Ana ${arabicIndic("8885551234")}`,
      `Ana 888${cp(0x200b)}555${cp(0x2060)}12${cp(0x00ad)}34`,
      `ana${cp(0xff20)}mail.example`,
      `ana${cp(0xfe6b)}mail.example`,
      `Ana 88${fullWidth("8")}5${arabicIndic("55")}`,
      // Separators inside a run no longer break it (v1.2.5).
      "Ana 888 555 1234",
      "Ana (888) 555.1234",
      "Ana 12/34/56",
      "Ana 12-34-56",
    ];
    for (const displayName of bypasses) {
      const d = doc();
      d.cofounders.named[0].displayName = displayName;
      expect(readShareDoc(d), JSON.stringify(displayName)).toEqual({ ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" });
    }
    // Control: a short number, a short split one, and plain words in any script still read.
    // Since v1.2.6 the person's own characters are kept, full width included; only the test copy is folded.
    for (const displayName of ["Ana Ribeiro", "Ana 12345", "Ana 12 34 5", "José Núñez", "Anaïs-Marie O'Neill", `Ana ${fullWidth("12345")}`]) {
      const d = doc();
      d.cofounders.named[0].displayName = displayName;
      expect(readShareDoc(d), displayName).toMatchObject({ ok: true });
    }
  });

  it("shows the person's own text with the invisibles real names need, and refuses hidden text (v1.2.7)", () => {
    const cp = (...c: number[]) => String.fromCodePoint(...c);
    const tags = (text: string) => [...text].map((ch) => cp(0xe0000 + ch.charCodeAt(0))).join("");
    const kept = [
      cp(0x0645, 0x06cc, 0x200c, 0x062e, 0x0648, 0x0627, 0x0647, 0x0645), // Persian, a ZWNJ after a letter
      `Ana ${cp(0x1f469, 0x200d, 0x1f469, 0x200d, 0x1f467)}`, // an emoji family joined by ZWJ
      `Ana ${cp(0x2764, 0xfe0f)}`, // one emoji variation selector after an emoji base
      `Rhys ${cp(0x1f3f4)}${tags("gbwls")}${cp(0xe007f)}`, // the Wales flag, tags in the subdivision shape
    ];
    for (const own of kept) {
      const d = doc();
      d.cofounders.named[0].displayName = own;
      const read = readShareDoc(d);
      expect(read, JSON.stringify(own)).toMatchObject({ ok: true });
      expect((read as { doc: ShareDocShared }).doc.cofounders.named[0].displayName).toBe(own);
    }
    const refused = [
      `Pia One${tags("ana@mail.example")}`, // an address in tag characters behind a visible name
      `Pia${cp(0xe0100, 0xe0101, 0xe0102)}`, // a payload in ideographic variation selectors
      `Ana ${cp(0x1f3f4)}${tags("gbabcd")}${cp(0xe007f)}`, // tags dressed as a flag, longer than the subdivision shape
      `Ana ${cp(0x1f3f4)}${tags("gbsendmailto")}${cp(0xe007f)}`, // a payload in tags behind a black flag
      `Ana${cp(0x200b)} Ribeiro`, // a zero-width space
      `Rib${cp(0x00ad)}eiro`, // a soft hyphen
      `Ana${cp(0x200d, 0x200d)}`, // a run of joiners
      `Ana${cp(0xfe0f)}`, // a variation selector after a letter, not an emoji
      `${cp(0x202e)}Ana`, // a bidi override, which the rule would strip
      "Ana  Ribeiro", // a doubled space, which the rule would collapse
    ];
    for (const changed of refused) {
      const c = doc();
      c.cofounders.named[0].displayName = changed;
      expect(readShareDoc(c), JSON.stringify(changed)).toEqual({ ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" });
    }
  });

  it("re-runs the village's own name rule on every name", () => {
    for (const displayName of ["Ana  Ribeiro", " Ana", "Ana ", "x".repeat(61), "ana@mail.example", "Ana 5551234567"]) {
      const d = doc();
      d.cofounders.named[0].displayName = displayName;
      expect(readShareDoc(d), JSON.stringify(displayName)).toEqual({ ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" });
    }
  });
});

describe("the four tallies, public ones only (R29 item 7, contract v1.2)", () => {
  it("reads the village's default: offered and confirmed public, shortlisted and delivered private", () => {
    const { proof, ...d } = V12.signed;
    const read = readShareDoc(d, EXPECT);
    expect(read.ok).toBe(true);
    const shared = (read as { doc: ShareDocShared }).doc;
    expect(publicTiers(shared.tally).map((t) => t.tier)).toEqual(["offered", "confirmed"]);
    expect(shared.tally.shortlisted).toBeNull();
    expect(shared.tally.delivered).toBeNull();
    expect(shared.tally.waitingOnPerson).toBeNull();
    // A private tally stays private on every need and category too.
    expect(shared.needs[0].shortlisted).toBeNull();
    expect(shared.categories[0].shortlisted).toBeNull();
  });

  it("reads all four when the village publishes them, in reading order", () => {
    const read = readShareDoc(doc(), EXPECT);
    const shared = (read as { doc: ShareDocShared }).doc;
    expect(publicTiers(shared.tally).map((t) => t.tier)).toEqual(["offered", "shortlisted", "confirmed", "delivered"]);
    expect(shared.tally.waitingOnPerson).toBe(0);
  });

  it("holds the floor on the offered tier too", () => {
    const { proof, ...d } = structuredClone(V12.signed);
    d.tally.offered.valueMinor = 5;
    expect(readShareDoc(d)).toEqual({ ok: false, problem: "TOTAL_BELOW_FLOOR" });
  });
});

describe("amounts, addresses and timing", () => {
  it("formats minor units exactly in the campaign's own currency", () => {
    expect(formatMinor(85_000_000, "EUR")).toBe("€850,000");
    expect(formatMinor(123_450, "EUR")).toBe("€1,234.50");
    expect(formatMinor(5_000, "JPY")).toBe("¥5,000");
    expect(formatMinor(1, "USD")).toBe("$0.01");
  });

  it("keeps only the origin and slug of a campaign address, https on the default port only", () => {
    expect(parseCampaignAddress("https://village.example/crowdpool/founding")).toEqual({ ok: true, origin: "https://village.example", slug: "founding" });
    expect(parseCampaignAddress(" https://Village.Example/crowdpool/founding/?from=x ")).toEqual({ ok: true, origin: "https://village.example", slug: "founding" });
    expect(parseCampaignAddress("http://village.example/crowdpool/founding")).toMatchObject({ ok: false, reason: "not-https" });
    expect(parseCampaignAddress("https://village.example:8443/crowdpool/founding")).toMatchObject({ ok: false, reason: "not-https" });
    for (const host of ["127.0.0.1", "[::1]", "localhost", "metadata.internal", "intranet", "2130706433", "printer.local"]) {
      expect(parseCampaignAddress(`https://${host}/crowdpool/founding`), host).toMatchObject({ ok: false });
    }
    expect(parseCampaignAddress("https://me:pw@village.example/crowdpool/founding")).toMatchObject({ ok: false });
    expect(parseCampaignAddress("https://village.example/admin")).toMatchObject({ ok: false, reason: "not-a-campaign-address" });
    expect(parseCampaignAddress("https://village.example/crowdpool/a%2Fb")).toMatchObject({ ok: false, reason: "not-a-campaign-address" });
  });

  it("waits at least 900 seconds and at most a day between fetches", () => {
    expect(refreshIntervalMs(60)).toBe(900_000);
    expect(refreshIntervalMs(1800)).toBe(1_800_000);
    expect(refreshIntervalMs(10_000_000)).toBe(86_400_000);
    expect(refreshIntervalMs(undefined)).toBe(900_000);
  });
});
