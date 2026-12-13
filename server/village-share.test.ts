/**
 * Village campaigns on the hub: pinning, verifying, refreshing, showing
 * (ADR-81, share-contract sections 2 to 7; tasks.md HUB-1 to HUB-3).
 *
 * The rule under test: a village's campaign shows only when its document
 * verifies against the key pinned at link time and passes every privacy rule.
 * Forged, re-keyed, tampered, below-floor, amount-beside-name, cash-need,
 * off-origin and disclaimer-less documents are never shown, and never replace
 * the last good copy.
 *
 * server/test-fixtures/village-share-v1.2*.json were built and signed by
 * Village OS's own buildShareDoc and signDocument (contract v1.2, b0a1d320)
 * with a throwaway key, so the first block proves this verifier reads the real
 * signer's bytes. Cases that need a document the village's code
 * would never build ("a village running old or altered code") re-sign it with
 * a test key the same way, quoted in share-contract section 5.
 */
import { describe, expect, it } from "vitest";
import { generateKeyPairSync, sign as edSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { canonicalJson, shareDocUrl, villageJsonUrl } from "@shared/villageShare";
import { decideRefresh, isDue, prepareLink, readVillageJson, toCard, toView, verifiesUnderPin, type FetchJson, type LinkRow } from "./lib/village-share";
import type { VillageFetchResult } from "./lib/village-share-fetch";

const load = (f: string) => JSON.parse(readFileSync(`server/test-fixtures/${f}`, "utf8"));
/** A campaign whose village made all four tallies public; DEFAULT keeps two in admin. */
const V1 = load("village-share-v1.2-all-public.json");
const DEFAULT = load("village-share-v1.2.json");
const ORIGIN = "https://village.example";

/** A test village key, signing exactly as Village OS's signDocument does. */
function villageKey(kid: string) {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const der = publicKey.export({ type: "spki", format: "der" });
  const publicKeyB64 = Buffer.from(der.subarray(der.length - 32)).toString("base64url");
  const sign = (doc: Record<string, any>, signedAt = "2027-01-03T00:00:00.000Z") => {
    const { proof, ...body } = doc;
    const signature = edSign(null, Buffer.from(canonicalJson({ ...body, signedAt }), "utf8"), privateKey).toString("base64url");
    return { ...body, proof: { alg: "ed25519", kid, signedAt, signature } };
  };
  const villageJson = (instanceId = "inst-1") =>
    sign({ protocol: "village-export/1", kind: "village", instanceId, name: "Test Village", publicKey: { alg: "ed25519", kid, publicKeyBase64url: publicKeyB64, publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString() } });
  return { kid, publicKeyB64, sign, villageJson };
}

const body = (): Record<string, any> => {
  const { proof, ...rest } = structuredClone(V1.signed);
  return rest;
};

const json = (b: unknown): VillageFetchResult => ({ kind: "json", body: b });
const status = (s: number): VillageFetchResult => ({ kind: "status", status: s });

/** A fake village: what each URL answers. */
function village(answers: Record<string, VillageFetchResult>): FetchJson & { asked: string[] } {
  const asked: string[] = [];
  const fn = (async (url: string) => {
    asked.push(url);
    return answers[url] ?? { kind: "failed", reason: "network" };
  }) as FetchJson & { asked: string[] };
  fn.asked = asked;
  return fn;
}

const DOC_URL = shareDocUrl(ORIGIN, "founding");
const VJ_URL = villageJsonUrl(ORIGIN);
const NOW = new Date("2027-01-03T12:00:00.000Z");
const GOOD_COPY = JSON.stringify({ kept: "the last verified copy" });

function link(k: { kid: string; publicKeyB64: string }, over: Partial<LinkRow> = {}): LinkRow {
  return {
    id: 7,
    origin: ORIGIN,
    slug: "founding",
    instanceId: "inst-1",
    kid: k.kid,
    publicKeyB64: k.publicKeyB64,
    pendingKid: null,
    pendingPublicKeyB64: null,
    state: "ok",
    lastProblem: null,
    doc: GOOD_COPY,
    docFetchedAt: new Date("2027-01-03T11:00:00.000Z"),
    lastSignedAt: null,
    pinnedStepWhole: null,
    refreshSeconds: 900,
    lastAttemptAt: new Date("2027-01-03T11:00:00.000Z"),
    notFoundCount: 0,
    firstNotFoundAt: null,
    ...over,
  };
}

describe("verifying against the village's real signer", () => {
  const key = readVillageJson(V1.villageJson);

  it("reads the village's key from a village.json Village OS signed", () => {
    expect(key).toMatchObject({ ok: true, instanceId: "inst-1", kid: "k-test" });
  });

  it("verifies the shared and the withdrawn documents Village OS signed, under that pin", () => {
    if (!key.ok) throw new Error("no key");
    expect(verifiesUnderPin(V1.signed, key)).toBe(true);
    expect(verifiesUnderPin(V1.withdrawn, key)).toBe(true);
    const own = readVillageJson(DEFAULT.villageJson);
    if (!own.ok) throw new Error("no key");
    expect(verifiesUnderPin(DEFAULT.signed, own)).toBe(true);
  });

  it("fails a one-figure change, a changed name and a moved signedAt (tampered)", () => {
    if (!key.ok) throw new Error("no key");
    const a = structuredClone(V1.signed);
    a.targets.cashMinor += 1;
    expect(verifiesUnderPin(a, key)).toBe(false);
    const b = structuredClone(V1.signed);
    b.cofounders.named[0].displayName = "Someone Else";
    expect(verifiesUnderPin(b, key)).toBe(false);
    const c = structuredClone(V1.signed);
    c.proof.signedAt = "2027-01-01T00:00:02.000Z";
    expect(verifiesUnderPin(c, key)).toBe(false);
  });

  it("refuses a village.json that isn't signed by the key it carries", () => {
    const vj = structuredClone(V1.villageJson);
    vj.instanceId = "inst-2";
    expect(readVillageJson(vj)).toEqual({ ok: false });
    const { proof, ...unsigned } = V1.villageJson;
    expect(readVillageJson(unsigned)).toEqual({ ok: false });
  });
});

describe("only the pinned key counts", () => {
  const real = villageKey("k1");
  const impostor = villageKey("k1");

  it("a forged document (another key, the same kid) fails", () => {
    expect(verifiesUnderPin(real.sign(body()), real)).toBe(true);
    expect(verifiesUnderPin(impostor.sign(body()), real)).toBe(false);
  });

  it("a re-keyed document (another kid) fails, even signed by the pinned key's holder", () => {
    const other = { ...real, kid: "k2" };
    const doc = real.sign(body());
    expect(verifiesUnderPin({ ...doc, proof: { ...doc.proof, kid: "k2" } }, real)).toBe(false);
    expect(verifiesUnderPin(doc, other)).toBe(false);
  });

  it("never uses a key the document offers: an impostor carrying its own key block still fails", () => {
    const doc = impostor.sign({ ...body(), publicKey: { alg: "ed25519", kid: "k1", publicKeyBase64url: impostor.publicKeyB64 } });
    expect(verifiesUnderPin(doc, real)).toBe(false);
  });

  it("refuses a pin that is not 32 raw bytes, and a proof that is not ed25519", () => {
    const doc = real.sign(body());
    expect(verifiesUnderPin(doc, { kid: "k1", publicKeyB64: "short" })).toBe(false);
    expect(verifiesUnderPin({ ...doc, proof: { ...doc.proof, alg: "rsa" } }, real)).toBe(false);
    expect(verifiesUnderPin("not a document", real)).toBe(false);
  });
});

describe("a refresh (HUB-1, HUB-2)", () => {
  const k = villageKey("k1");

  it("stores a verified document whole, names included, and clears old problems", async () => {
    const { update, event } = await decideRefresh(link(k, { state: "unreachable", lastProblem: "timeout", notFoundCount: 2 }), NOW, village({ [DOC_URL]: json(k.sign(body())) }));
    expect(event).toBe("verified");
    expect(update.state).toBe("ok");
    expect(update.lastProblem).toBeNull();
    expect(update.notFoundCount).toBe(0);
    expect(JSON.parse(update.doc as string).cofounders.named).toEqual([{ displayName: "Ana", seatKind: "household" }]);
    expect(update.docFetchedAt).toEqual(NOW);
  });

  const refused: Array<[string, (d: Record<string, any>) => void, string]> = [
    ["below the floor", (d) => (d.tally.confirmed.valueMinor = 25_000_000), "TOTAL_BELOW_FLOOR"],
    ["one offer's totals under a floor the document set to 1", (d) => ((d.tally.floor = 1), (d.tally.confirmed.valueMinor = 25_000_000), (d.tally.confirmed.cashMinor = 5_000_000)), "TOTAL_BELOW_FLOOR"],
    ["a disclaimer of zero-width characters", (d) => (d.disclaimer.text = String.fromCharCode(0x200b, 0x200b, 0xfeff, 0x2060)), "NO_DISCLAIMER"],
    ["an amount beside a name", (d) => (d.cofounders.named[0].valueMinor = 25_000_000), "NAMED_ENTRY_CARRIES_MORE"],
    ["a role beside a name", (d) => (d.cofounders.named[0].role = "Gardener"), "NAMED_ENTRY_CARRIES_MORE"],
    ["a cash need", (d) => d.needs.push({ id: "n-cash", kind: "cash", hubResource: null, label: "Cash", wanted: 1, shortlisted: 0, confirmed: 0, delivered: 0 }), "CASH_NEED_PRESENT"],
    ["a join link off the village", (d) => (d.joinUrl = "https://elsewhere.example/crowdpool/founding?from=hub"), "JOIN_OFF_ORIGIN"],
    ["no disclaimer", (d) => (d.disclaimer.text = ""), "NO_DISCLAIMER"],
    ["another village's origin", (d) => ((d.village.origin = "https://elsewhere.example"), (d.joinUrl = "https://elsewhere.example/crowdpool/founding?from=hub")), "NOT_THIS_CAMPAIGN"],
    ["another instance", (d) => (d.instanceId = "inst-2"), "NOT_THIS_CAMPAIGN"],
  ];
  for (const [what, mutate, problem] of refused) {
    it(`refuses ${what}, signed by the village's own key, and keeps the last good copy`, async () => {
      const d = body();
      mutate(d);
      const { update, event } = await decideRefresh(link(k), NOW, village({ [DOC_URL]: json(k.sign(d)) }));
      expect(event).toBe("refused");
      expect(update.state).toBe("refused");
      expect(update.lastProblem).toBe(problem);
      expect("doc" in update).toBe(false);
    });
  }

  it("a forged document is refused, the copy kept, nothing in it read", async () => {
    const impostor = villageKey("k1");
    const f = village({ [DOC_URL]: json(impostor.sign(body())), [VJ_URL]: json(k.villageJson()) });
    const { update, event } = await decideRefresh(link(k), NOW, f);
    expect(event).toBe("refused");
    expect(update.lastProblem).toBe("BAD_SIGNATURE");
    expect("doc" in update).toBe(false);
    expect(f.asked).toEqual([DOC_URL, VJ_URL]);
  });

  it("a changed key pauses the link with the new key pending, and keeps the copy", async () => {
    const rotated = villageKey("k2");
    const { update, event } = await decideRefresh(link(k), NOW, village({ [DOC_URL]: json(rotated.sign(body())), [VJ_URL]: json(rotated.villageJson()) }));
    expect(event).toBe("key-changed");
    expect(update).toMatchObject({ state: "paused-key-changed", lastProblem: "KEY_CHANGED", pendingKid: "k2", pendingPublicKeyB64: rotated.publicKeyB64 });
    expect("doc" in update).toBe(false);
    expect("kid" in update).toBe(false);
  });

  it("a new key under the same kid pauses too", async () => {
    const sameKid = villageKey("k1");
    const { update } = await decideRefresh(link(k), NOW, village({ [DOC_URL]: json(sameKid.sign(body())), [VJ_URL]: json(sameKid.villageJson()) }));
    expect(update).toMatchObject({ state: "paused-key-changed", pendingPublicKeyB64: sameKid.publicKeyB64 });
  });

  it("an address that now answers as another village is refused, never paused for acceptance", async () => {
    const other = villageKey("k9");
    const { update } = await decideRefresh(link(k), NOW, village({ [DOC_URL]: json(other.sign(body())), [VJ_URL]: json(other.villageJson("inst-9")) }));
    expect(update).toMatchObject({ state: "refused", lastProblem: "INSTANCE_CHANGED" });
  });

  it("never goes back in time: an older signed copy is refused, the same copy again is fine", async () => {
    const newer = "2027-01-03T10:00:00.000Z";
    const accepted = await decideRefresh(link(k), NOW, village({ [DOC_URL]: json(k.sign(body(), newer)) }));
    expect(accepted.update.lastSignedAt).toBe(newer);
    const again = await decideRefresh(link(k, { lastSignedAt: newer }), NOW, village({ [DOC_URL]: json(k.sign(body(), newer)) }));
    expect(again.event).toBe("verified");
    const older = await decideRefresh(link(k, { lastSignedAt: newer }), NOW, village({ [DOC_URL]: json(k.sign(body(), "2027-01-02T00:00:00.000Z")) }));
    expect(older.update).toMatchObject({ state: "refused", lastProblem: "OLDER_THAN_HELD" });
    expect("doc" in older.update).toBe(false);
  });

  it("an old shared copy served after a withdrawal never brings the campaign or its names back", async () => {
    const { proof, ...w } = V1.withdrawn;
    const withdrawn = await decideRefresh(link(k), NOW, village({ [DOC_URL]: json(k.sign(w, "2027-01-03T10:00:00.000Z")) }));
    expect(withdrawn.update).toMatchObject({ state: "withdrawn", doc: null, lastSignedAt: "2027-01-03T10:00:00.000Z" });
    const replay = await decideRefresh(link(k, { ...withdrawn.update, doc: null }), NOW, village({ [DOC_URL]: json(k.sign(body(), "2027-01-03T09:00:00.000Z")) }));
    expect(replay.update.state).toBe("withdrawn");
    expect("doc" in replay.update).toBe(false);
  });

  it("pins the rounding step on first read; a later step may rise by a whole multiple, never fall (K20)", async () => {
    const withStep = (whole: number | undefined) => {
      const d = body();
      if (whole !== undefined) d.tally.publicRoundingWhole = whole;
      return d;
    };
    const first = await decideRefresh(link(k), NOW, village({ [DOC_URL]: json(k.sign(withStep(20_000))) }));
    expect(first.update).toMatchObject({ state: "ok", pinnedStepWhole: 20_000 });
    const pinned = (over: Partial<LinkRow> = {}) => link(k, { pinnedStepWhole: 20_000, ...over });
    // Smaller, or absent (which reads as 10,000), is refused and the copy kept.
    for (const step of [10_000, undefined]) {
      const r = await decideRefresh(pinned(), NOW, village({ [DOC_URL]: json(k.sign(withStep(step))) }));
      expect(r.update, String(step)).toMatchObject({ state: "refused", lastProblem: "STEP_BELOW_PIN" });
      expect("doc" in r.update).toBe(false);
    }
    // A raise that isn't a whole multiple (20,000 to 50,000) is refused; 20,000 to 40,000 is fine and re-pins.
    const odd = await decideRefresh(pinned(), NOW, village({ [DOC_URL]: json(k.sign(withStep(50_000))) }));
    expect(odd.update).toMatchObject({ state: "refused", lastProblem: "STEP_BELOW_PIN" });
    const raised = await decideRefresh(pinned(), NOW, village({ [DOC_URL]: json(k.sign(withStep(40_000))) }));
    expect(raised.update).toMatchObject({ state: "ok", pinnedStepWhole: 40_000 });
    // A withdrawal keeps the pin, and so does a key change: neither writes it.
    const { proof, ...w } = V1.withdrawn;
    const gone = await decideRefresh(pinned(), NOW, village({ [DOC_URL]: json(k.sign(w)) }));
    expect("pinnedStepWhole" in gone.update).toBe(false);
    const rotated = villageKey("k2");
    const rekey = await decideRefresh(pinned(), NOW, village({ [DOC_URL]: json(rotated.sign(withStep(20_000))), [VJ_URL]: json(rotated.villageJson()) }));
    expect("pinnedStepWhole" in rekey.update).toBe(false);
  });

  it("a paused link is never due; others are due once their interval passes", () => {
    expect(isDue({ state: "paused-key-changed", lastAttemptAt: null, refreshSeconds: 900 }, NOW)).toBe(false);
    expect(isDue({ state: "ok", lastAttemptAt: new Date(NOW.getTime() - 899_000), refreshSeconds: 900 }, NOW)).toBe(false);
    expect(isDue({ state: "ok", lastAttemptAt: new Date(NOW.getTime() - 900_000), refreshSeconds: 900 }, NOW)).toBe(true);
    // A village asking for 60 seconds still waits 900.
    expect(isDue({ state: "ok", lastAttemptAt: new Date(NOW.getTime() - 120_000), refreshSeconds: 60 }, NOW)).toBe(false);
  });

  it("a 503 is an outage: the copy stays, with its age", async () => {
    const { update, event } = await decideRefresh(link(k), NOW, village({ [DOC_URL]: status(503) }));
    expect(event).toBe("unreachable");
    expect(update).toMatchObject({ state: "unreachable", lastProblem: "HTTP_503" });
    expect("doc" in update).toBe(false);
  });

  it("a network failure or timeout keeps the copy", async () => {
    const { update } = await decideRefresh(link(k), NOW, async () => ({ kind: "failed", reason: "timeout" }));
    expect(update).toMatchObject({ state: "unreachable", lastProblem: "timeout" });
    expect("doc" in update).toBe(false);
  });

  it("a withdrawn document hides the campaign at once and drops its names", async () => {
    const { proof, ...w } = V1.withdrawn;
    const { update, event } = await decideRefresh(link(k), NOW, village({ [DOC_URL]: json(k.sign(w)) }));
    expect(event).toBe("withdrawn");
    expect(update).toMatchObject({ state: "withdrawn", doc: null, docFetchedAt: null });
  });

  it("a withdrawn link stays hidden through later failures", async () => {
    const { update } = await decideRefresh(link(k, { state: "withdrawn", doc: null }), NOW, village({ [DOC_URL]: status(503) }));
    expect(update.state).toBe("withdrawn");
  });

  it("a 404 (not shared, or the module off or in preview) hides the campaign at once, keeps the pin, and is never read as withdrawn", async () => {
    const f = village({ [DOC_URL]: status(404) });
    const first = await decideRefresh(link(k), NOW, f);
    expect(first.event).toBe("not-found");
    expect(first.update).toMatchObject({ state: "not-found", lastProblem: "HTTP_404", doc: null, docFetchedAt: null, notFoundCount: 1, firstNotFoundAt: NOW });
    expect("kid" in first.update || "publicKeyB64" in first.update).toBe(false);

    // Three spread over a day also tell an admin; two a day apart, or three within an hour, do not.
    const soon = new Date(NOW.getTime() + 60 * 60 * 1000);
    const dayLater = new Date(NOW.getTime() + 24 * 60 * 60 * 1000);
    const hidden = (over: Partial<LinkRow>) => link(k, { state: "not-found", doc: null, docFetchedAt: null, lastProblem: "HTTP_404", ...over });
    expect((await decideRefresh(hidden({ notFoundCount: 2, firstNotFoundAt: NOW }), soon, f)).event).toBe("not-found");
    expect((await decideRefresh(hidden({ notFoundCount: 1, firstNotFoundAt: NOW }), dayLater, f)).event).toBe("not-found");
    const day = await decideRefresh(hidden({ notFoundCount: 2, firstNotFoundAt: NOW }), dayLater, f);
    expect(day.event).toBe("hidden-not-found");
    expect(day.update).toMatchObject({ state: "not-found", lastProblem: "GONE_FOR_A_DAY", doc: null });
  });

  it("a hidden campaign comes back on the next document that verifies under the kept pin", async () => {
    const back = await decideRefresh(link(k, { state: "not-found", doc: null, docFetchedAt: null, notFoundCount: 4, firstNotFoundAt: NOW }), NOW, village({ [DOC_URL]: json(k.sign(body())) }));
    expect(back.update).toMatchObject({ state: "ok", notFoundCount: 0, firstNotFoundAt: null });
    expect(back.update.doc).toBeTruthy();
  });

  it("an outage after a 404 keeps the campaign hidden", async () => {
    const { update } = await decideRefresh(link(k, { state: "not-found", doc: null }), NOW, village({ [DOC_URL]: status(502) }));
    expect(update.state).toBe("not-found");
  });
});

describe("linking (HUB-1)", () => {
  const k = villageKey("k1");

  it("pins the village's key and links only a document that verifies under it", async () => {
    const r = await prepareLink(ORIGIN, "founding", village({ [VJ_URL]: json(k.villageJson()), [DOC_URL]: json(k.sign(body())) }));
    expect(r).toMatchObject({ ok: true, key: { instanceId: "inst-1", kid: "k1", publicKeyB64: k.publicKeyB64 } });
  });

  it("refuses with a reason the admin can act on", async () => {
    const impostor = villageKey("k1");
    const bad = body();
    bad.tally.confirmed.cashMinor = 1;
    const { proof, ...withdrawn } = V1.withdrawn;
    const cases: Array<[Record<string, VillageFetchResult>, string]> = [
      [{ [VJ_URL]: status(503) }, "village-cannot-sign"],
      [{}, "village-unreachable"],
      [{ [VJ_URL]: json({ instanceId: "inst-1" }) }, "village-key-unreadable"],
      [{ [VJ_URL]: json(k.villageJson()), [DOC_URL]: status(404) }, "campaign-not-shared"],
      [{ [VJ_URL]: json(k.villageJson()), [DOC_URL]: status(503) }, "village-cannot-sign"],
      [{ [VJ_URL]: json(k.villageJson()), [DOC_URL]: json(impostor.sign(body())) }, "bad-signature"],
      [{ [VJ_URL]: json(k.villageJson()), [DOC_URL]: json(k.sign(bad)) }, "document-refused"],
      [{ [VJ_URL]: json(k.villageJson()), [DOC_URL]: json(k.sign(withdrawn)) }, "campaign-not-shared"],
    ];
    for (const [answers, refusal] of cases) {
      expect(await prepareLink(ORIGIN, "founding", village(answers)), refusal).toMatchObject({ ok: false, refusal });
    }
  });
});

describe("what the public reads (HUB-3)", () => {
  const k = villageKey("k1");
  const stored = async () => {
    const { update } = await decideRefresh(link(k), NOW, village({ [DOC_URL]: json(k.sign(body())) }));
    return link(k, { ...update, lastAttemptAt: NOW });
  };

  it("the page's view carries a count of the named, never the names", async () => {
    const view = toView(await stored(), NOW);
    expect(view?.doc.cofounders).toEqual({ confirmed: 1, namedCount: 1 });
    expect(JSON.stringify(view)).not.toContain("Ana");
  });

  it("the gallery card carries counts only: no money, no names", async () => {
    const card = toCard(await stored(), NOW);
    expect(card).not.toBeNull();
    const text = JSON.stringify(card);
    expect(text).not.toContain("Ana");
    expect(text).not.toMatch(/Minor/);
    expect(card?.tiers.map((t) => t.tier)).toEqual(["offered", "shortlisted", "confirmed", "delivered"]);
  });

  it("shows nothing for a withdrawn or hidden link, or a stored copy that no longer reads", async () => {
    const s = await stored();
    expect(toView({ ...s, state: "withdrawn" }, NOW)).toBeNull();
    expect(toView({ ...s, state: "not-found" }, NOW)).toBeNull();
    expect(toView({ ...s, doc: JSON.stringify({ ...JSON.parse(s.doc as string), disclaimer: { text: "" } }) }, NOW)).toBeNull();
    expect(toView({ ...s, instanceId: "inst-2" }, NOW)).toBeNull();
  });

  it("marks a copy stale when the last refresh failed or two intervals have passed", async () => {
    const s = await stored();
    expect(toView(s, NOW)?.stale).toBe(false);
    expect(toView({ ...s, state: "unreachable" }, NOW)?.stale).toBe(true);
    expect(toView(s, new Date(NOW.getTime() + 31 * 60 * 1000))?.stale).toBe(true);
  });
});
