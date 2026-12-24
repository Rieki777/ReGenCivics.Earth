/**
 * /quest knows which half of the Earth it is read in without asking anybody.
 *
 * Until 24 Dec 2026 it sent every visitor's address to a location service and
 * waited for the answer; a failed one was remembered as "northern".
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hemisphereOf } from "@/lib/hemisphere";
import { setHemisphereOverride, useHemisphere } from "./useHemisphere";

describe("hemisphereOf", () => {
  it.each([
    "Australia/Sydney", "Pacific/Auckland", "America/Sao_Paulo", "Africa/Johannesburg", "Antarctica/Troll",
    // Just south of the line.
    "Africa/Nairobi", "America/Guayaquil", "Pacific/Galapagos", "Pacific/Nauru", "Asia/Pontianak",
    // Older names, some of which browsers still report.
    "America/Buenos_Aires", "America/Argentina/Buenos_Aires", "Australia/ACT", "Brazil/East", "Pacific/Enderbury", "Asia/Ujung_Pandang", "NZ",
  ])("%s is in the south", (zone) => expect(hemisphereOf(zone)).toBe("southern"));

  it.each([
    "Europe/Lisbon", "America/New_York", "Asia/Kolkata", "Pacific/Honolulu",
    // Just north of the line.
    "Africa/Kampala", "Africa/Libreville", "Asia/Singapore", "Pacific/Tarawa", "Pacific/Kiritimati",
    // Northern places whose old names link to a southern zone.
    "Africa/Asmera", "Pacific/Truk", "Pacific/Ponape", "Pacific/Yap",
    // Zones that say nothing about where, a made-up one, and none at all.
    "UTC", "Etc/GMT+3", "Mars/Olympus", "", undefined,
  ])("%s is in the north", (zone) => expect(hemisphereOf(zone)).toBe("northern"));

  it("agrees with the clocks: where they change, January is the ahead half in the south", () => {
    const zones = (Intl as unknown as { supportedValuesOf(key: "timeZone"): string[] }).supportedValuesOf("timeZone");
    const offset = (zone: string, at: Date) =>
      Date.parse(`${new Intl.DateTimeFormat("sv-SE", { timeZone: zone, dateStyle: "short", timeStyle: "medium" }).format(at).replace(" ", "T")}Z`) - at.getTime();
    const wrong = zones.filter((zone) => {
      // A Norwegian station near the South Pole that keeps Norway's clock.
      if (zone === "Antarctica/Troll") return false;
      const ahead = offset(zone, new Date("2026-01-15T12:00:00Z")) - offset(zone, new Date("2026-07-15T12:00:00Z"));
      return ahead !== 0 && (ahead > 0) !== (hemisphereOf(zone) === "southern");
    });
    expect(zones.length).toBeGreaterThan(300);
    expect(wrong).toEqual([]);
  });
});

describe("useHemisphere", () => {
  const seen: string[] = [];
  function Page() {
    const { hemisphere, currentSeason } = useHemisphere();
    seen.push(`${hemisphere} ${currentSeason}`);
    return <p>{`${hemisphere} ${currentSeason}`}</p>;
  }
  const browserIn = (timeZone: string) => {
    const Real = Intl.DateTimeFormat;
    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(((...args: ConstructorParameters<typeof Real>) => {
      const format = new Real(...args);
      return args.length ? format : { ...format, resolvedOptions: () => ({ ...format.resolvedOptions(), timeZone }) };
    }) as unknown as typeof Real);
  };

  beforeEach(() => {
    seen.length = 0;
    vi.stubGlobal("fetch", vi.fn());
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T12:00:00Z") });
  });
  afterEach(() => {
    cleanup();
    expect(fetch).not.toHaveBeenCalled();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("has the answer on the first render, on both halves", () => {
    browserIn("America/Buenos_Aires");
    render(<Page />);
    expect(seen).toEqual(["southern summer"]);
    cleanup();
    seen.length = 0;
    vi.restoreAllMocks();
    browserIn("Europe/Lisbon");
    render(<Page />);
    expect(seen).toEqual(["northern winter"]);
  });

  it("forgets the \"northern\" an unanswered lookup left behind", () => {
    sessionStorage.setItem("regen_hemisphere", "northern");
    browserIn("Australia/Sydney");
    render(<Page />);
    expect(screen.getByText("southern summer")).toBeInTheDocument();
  });

  it("each month falls in its season", () => {
    browserIn("Europe/Lisbon");
    const year = Array.from({ length: 12 }, (_, month) => {
      vi.setSystemTime(new Date(Date.UTC(2026, month, 15, 12)));
      render(<Page />);
      cleanup();
      return seen.at(-1)!.split(" ")[1];
    });
    expect(year).toEqual(["winter", "winter", "spring", "spring", "spring", "summer", "summer", "summer", "fall", "fall", "fall", "winter"]);
  });

  // Last: the choice outlives the test that made it, as it outlives a page.
  it("somebody who says otherwise is right, at once and for the rest of the visit", () => {
    browserIn("Europe/Lisbon");
    render(<Page />);
    act(() => setHemisphereOverride("southern"));
    expect(screen.getByText("southern summer")).toBeInTheDocument();
    cleanup();
    render(<Page />);
    expect(screen.getByText("southern summer")).toBeInTheDocument();
  });

  it("works where storage is blocked, and keeps the choice until the page is left", () => {
    vi.spyOn(sessionStorage, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(sessionStorage, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    browserIn("Australia/Sydney");
    render(<Page />);
    act(() => setHemisphereOverride("northern"));
    expect(screen.getByText("northern winter")).toBeInTheDocument();
  });
});
