/** "Find bioregions near me" answers from our own list and sends the place nowhere. */
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { siteAnswering } from "@/test-trpc";
import { BioregionMultiSelect } from "./BioregionMultiSelect";

const REGIONS = [
  { id: 1, name: "Iberian Peninsula", slug: "iberian-peninsula" },
  { id: 2, name: "Alaska & Yukon Interior", slug: "alaska-yukon-interior" },
  { id: 3, name: "Western European Broadleaf Forests", slug: "western-european-broadleaf-forests" },
  { id: 4, name: "Our Own Valley", slug: "our-own-valley" },
];
const device = (ask: (ok: PositionCallback, no: PositionErrorCallback) => void) =>
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: ask } });

afterEach(() => { Reflect.deleteProperty(navigator, "geolocation"); vi.unstubAllGlobals(); });

function show() {
  const fetched = vi.fn();
  vi.stubGlobal("fetch", fetched);
  const site = siteAnswering((path) => (path === "bioregions.list" ? REGIONS : {}));
  function Page() {
    const [ids, setIds] = useState<number[]>([]);
    return <><BioregionMultiSelect values={ids} onChange={setIds} /><p>Chosen: {ids.join(",") || "none"}</p></>;
  }
  render(<Page />, { wrapper: site.wrapper });
  return fetched;
}
const press = async (name: string) => act(async () => void fireEvent.click(await screen.findByRole("button", { name })));

it("offers the closest, for somebody to pick from", async () => {
  device((ok) => ok({ coords: { latitude: 40.2, longitude: -8.41 } } as GeolocationPosition));
  const fetched = show();
  await vi.waitFor(() => expect(screen.getByRole("button", { name: "Find bioregions near me" })).toBeEnabled());
  await press("Find bioregions near me");
  await press("Iberian Peninsula");
  expect(screen.getByText("Chosen: 1")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Our Own Valley" })).toBeNull();
  expect(fetched).not.toHaveBeenCalled();
});

it("says so when there is no place, and points to the search", async () => {
  device((_ok, no) => no({ code: 1 } as GeolocationPositionError));
  show();
  await vi.waitFor(() => expect(screen.getByRole("button", { name: "Find bioregions near me" })).toBeEnabled());
  await press("Find bioregions near me");
  expect(await screen.findByText(/Location is off for this site in your browser\. You can search for your bioregion below\./)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Find bioregions near me" })).toBeEnabled();
});
