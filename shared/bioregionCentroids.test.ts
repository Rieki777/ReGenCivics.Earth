import { describe, expect, it } from "vitest";
import { BIOREGION_CENTROIDS, nearestBioregions } from "./bioregionCentroids";

const all = [...Object.keys(BIOREGION_CENTROIDS).map((slug) => ({ slug })), { slug: "somebody-s-own-valley" }, { slug: null }];
const near = (lat: number, lng: number) => nearestBioregions(all, { lat, lng }).map((b) => b.slug);

describe("the bioregions near somebody", () => {
  it.each([
    ["Portland, Oregon", 45.52, -122.68, "pacific-northwest-coastal-forests"],
    ["Coimbra, Portugal", 40.2, -8.41, "iberian-peninsula"],
    ["Ubud, Bali", -8.5, 115.26, "sundaland-rainforests"],
    ["Nairobi", -1.29, 36.82, "east-african-savanna-rift-valley"],
    ["Dominicalito, Costa Rica", 9.23, -83.85, "central-american-rainforests"],
  ])("%s", (_place, lat, lng, first) => {
    expect(near(lat, lng)[0]).toBe(first);
    expect(near(lat, lng)).toHaveLength(4);
  });

  it("measures across the date line", () => {
    // Samoa and Fiji lie on either side of it, a short flight apart.
    expect(near(-13.8, -171.8).slice(0, 2)).toEqual(["pacific-island-groups-melanesia", "polynesian-islands"]);
    expect(near(-18.14, 178.44)[0]).toBe("pacific-island-groups-melanesia");
  });
});
