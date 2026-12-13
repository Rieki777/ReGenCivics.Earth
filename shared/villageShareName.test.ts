/**
 * The village's name rule, tested as the village tests it: the describe blocks
 * below are copied byte for byte from Village OS shared/crowdpool/share.test.ts
 * at contract v1.2.6 (wt/crowdpool-spec 77ec19a3), SPEC-C101, C130, C131 and
 * C135 to C141, the 20,000-name idempotence test included. The only change is
 * where a document comes from: the village builds one with buildShareDoc; the
 * hub reads the document Village OS's own code built and signed
 * (server/test-fixtures/village-share-v1.2-all-public.json), without its proof.
 *
 * If the village changes its rule, copy the blocks again; never edit them here.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { publishableName, readShareDoc } from "./villageShare";

const SIGNED = JSON.parse(readFileSync("server/test-fixtures/village-share-v1.2-all-public.json", "utf8")).signed;
/** A fresh copy of a document the village built, without its proof. */
const doc = (): Record<string, any> => {
  const { proof, ...rest } = structuredClone(SIGNED);
  return rest;
};

describe("a name nobody can see is no name, on both sides (HUB, v1.2.3) [SPEC-C101]", () => {
  it("the village never publishes it, and the reader refuses it", () => {
    for (const invisible of ["\u200B", "\u200B\u200C\u200D", "\uFEFF \u200B", "\u2800\u2800"]) expect(publishableName(invisible)).toBeNull();
    // Since v1.2.6 the published name is the person's own text: a zero-width space inside a visible name stays.
    expect(publishableName("A\u200Bna")).toBe("A\u200Bna");
    const d = doc();
    d.cofounders.named[0].displayName = "\u200B\u200C";
    expect(readShareDoc(d)).toEqual({ ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" });
  });
});

describe("no control character reaches the public page (ADV on v1.2.3) [SPEC-C131]", () => {
  it("a name loses its control characters, and one made only of them is no name", () => {
    expect(publishableName("\u0001\u0002")).toBeNull();
    expect(publishableName("A\u0007na")).toBe("Ana");
    const d = doc();
    d.cofounders.named[0].displayName = "A\u0007na";
    expect(readShareDoc(d)).toEqual({ ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" });
  });

  it("a disclaimer of control characters is no disclaimer", () => {
    const d = doc();
    d.disclaimer.text = "\u0001\u0007";
    expect(readShareDoc(d)).toEqual({ ok: false, problem: "NO_DISCLAIMER" });
  });
});

describe("the name rule holds in every script (ADV on v1.2.4) [SPEC-C130, C131]", () => {
  it("refuses a long number however it is written", () => {
    for (const raw of [
      "Ana \uFF18\uFF18\uFF18\uFF15\uFF15\uFF15\uFF11\uFF12\uFF13\uFF14",
      "Ana 888\u200B555\u200B1234",
      "Ana 888\u2060555\u00AD1234",
      "Ana \u0668\u0668\u0668\u0665\u0665\u0665\u0661\u0662\u0663\u0664",
      "Ana 888 555 1234",
      "Ana (888) 555-1234",
    ]) expect(publishableName(raw)).toBeNull();
    expect(publishableName("Ana 12")).toBe("Ana 12");
  });

  it("refuses an address with a full-width or small @", () => {
    expect(publishableName("ana\uFF20mail.com")).toBeNull();
    expect(publishableName("ana\uFE6Bmail.com")).toBeNull();
  });

  it("publishes no bidi override, and full-width letters as typed", () => {
    expect(publishableName("A\u202Ena")).toBe("Ana");
    expect(publishableName("\uFF3Aed")).toBe("\uFF3Aed");
  });

  it("the reader refuses what the rule would change", () => {
    for (const bad of ["Ana 888\u200B555\u200B1234", "A\u202Ena", "ana\uFF20mail.com"]) {
      const d = doc();
      d.cofounders.named[0].displayName = bad;
      expect(readShareDoc(d)).toEqual({ ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" });
    }
  });
});

describe("the name rule tests a stripped copy and publishes the person's own text (ADV on v1.2.5) [SPEC-C135 to C141]", () => {
  it("is idempotent, so the hub never refuses a name the village built: 20,000 random names", () => {
    const pool = [
      "a", "Z", "\u00E9", "e\u0301", "\u0301", "\u200D", "\u200C", "\u200B", "\u2060", "\u00AD", "\u202E", "\u2066", "\u0007",
      "\uFE0F", "\u{1F469}", "\u{1F1E8}", "\u{1F1F7}", "\u0DC1", "\u0DCA", "\u0DBB", "\u0DD3", "\u0D28", "\u0D4D", "\u0645",
      "\u06CC", " ", "\t", "1", "\u0663", "\uFF18", "-", "\u2013", ".", "\u00B7", ",", "'", "_", ":", "@", "\uFF20", "\u3164",
      "\uFF3A", "\u0130", "\u00DF", "\uFB01", "\u2800",
    ];
    let seed = 20_261_212;
    const next = () => (seed = (seed * 48_271) % 2_147_483_647);
    let broken = 0;
    let first = "";
    for (let i = 0; i < 20_000; i += 1) {
      const length = 1 + (next() % 24);
      let raw = "";
      for (let j = 0; j < length; j += 1) raw += pool[next() % pool.length];
      const once = publishableName(raw);
      if (once === null) continue;
      const bad = publishableName(once) !== once || /[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/.test(once);
      if (bad) {
        broken += 1;
        if (first === "") first = JSON.stringify(raw);
      }
    }
    expect(broken, `first: ${first}`).toBe(0);
    // ADV's own case: a joiner before a combining accent.
    const rene = publishableName("Rene\u200D\u0301 Ruiz")!;
    expect(publishableName(rene)).toBe(rene);
  });

  it("keeps the joiners, emoji, flags and variation selectors that real names carry", () => {
    for (const name of [
      "\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645",
      "\u0DC1\u0DCA\u200D\u0DBB\u0DD3 Lanka",
      "\u0D28\u0D4D\u200D",
      "Ana \u{1F469}\u200D\u{1F469}\u200D\u{1F467}",
      "Ana \u{1F1E8}\u{1F1F7}",
      "Ana \u2764\uFE0F",
      "Rene\u0301 Ruiz",
    ]) expect(publishableName(name)).toBe(name);
  });

  it("refuses six digits with anything but letters between them, dates included", () => {
    for (const raw of [
      "Ana 411\u2013111", "Ana 411\u2014111", "Ana 411\u2010111", "Ana 411\u2212111", "Ana 411\u00B7111",
      "Ana 411,111", "Ana 411'111", "Ana 411_111", "Ana 41:11:11", "Pia (1990-2024)",
      "Ana 888\u3164555\u31641234",
    ]) expect(publishableName(raw)).toBeNull();
    expect(publishableName("Ana 12 Calle 3456")).toBe("Ana 12 Calle 3456");
  });

  it("an @ in any form is refused, though the published text keeps the person's own characters", () => {
    expect(publishableName("ana\uFF20mail.com")).toBeNull();
    expect(publishableName("ana\uFE6Bmail.com")).toBeNull();
  });

  it("cuts at the length limit on a grapheme boundary, never half an emoji", () => {
    const family = "\u{1F469}\u200D\u{1F469}\u200D\u{1F467}";
    expect(publishableName("a".repeat(59) + family)).toBe("a".repeat(59));
    expect(publishableName("a".repeat(58) + "\u{1F1E8}\u{1F1F7}")).toBe("a".repeat(58));
    const cut = publishableName("b".repeat(55) + family + "c")!;
    expect(cut).toBe("b".repeat(55));
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(cut)).toBe(false);
    expect(publishableName(cut)).toBe(cut);
  });

  it("strips controls and bidi controls from what is published", () => {
    expect(publishableName("A\u0007na")).toBe("Ana");
    expect(publishableName("A\u202Ena \u2066Ruiz\u2069")).toBe("Ana Ruiz");
  });
});
