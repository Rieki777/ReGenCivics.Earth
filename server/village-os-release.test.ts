/** The download follows the newest Village OS release, and nothing else GitHub might answer. */
import { describe, expect, it } from "vitest";
import { askForNewestRelease, newestVillageOsRelease, releaseFrom } from "./lib/village-os-release";
import { VILLAGE_OS_RELEASE } from "@shared/villageOsOffer";

const release = (v: string, over: object = {}) => ({ tag_name: `v${v}`, draft: false, prerelease: false, assets: [{ name: `village-os-starter-${v}.zip` }], ...over });
const answers = (body: unknown, ok = true) => (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;

describe("the newest Village OS release", () => {
  it("takes a plain number with its starter kit, never an older one, a draft or a preview", () => {
    expect(releaseFrom(release("99.0.1"))).toBe("99.0.1");
    expect(releaseFrom(release(VILLAGE_OS_RELEASE))).toBe(VILLAGE_OS_RELEASE);
    for (const bad of [release("1.2.0"), release("99.0.1", { draft: true }), release("99.0.1", { prerelease: true }), release("99.0.1", { assets: [] }),
      { ...release("99.0.1"), tag_name: "v99.0.1/../../evil" }, { ...release("99.0.1"), tag_name: "latest" }, null, "x", {}]) {
      expect(releaseFrom(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it("keeps the reviewed release until one is heard, and the last one heard through a failure", async () => {
    expect(newestVillageOsRelease()).toBe(VILLAGE_OS_RELEASE);
    await askForNewestRelease(answers(release("99.0.1"), false));
    expect(newestVillageOsRelease()).toBe(VILLAGE_OS_RELEASE);
    await askForNewestRelease(answers(release("99.0.1")));
    expect(newestVillageOsRelease()).toBe("99.0.1");
    await askForNewestRelease((async () => { throw new Error("no answer"); }) as unknown as typeof fetch);
    expect(newestVillageOsRelease()).toBe("99.0.1");
  });
});
