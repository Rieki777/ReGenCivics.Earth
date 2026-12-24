import { afterEach, describe, expect, it, vi } from "vitest";
import { whereAmI } from "./whereAmI";

const device = (ask: (ok: PositionCallback, no: PositionErrorCallback, opts?: PositionOptions) => void) =>
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: vi.fn(ask) } });
const at = (latitude: number, longitude: number) => ({ coords: { latitude, longitude } }) as GeolocationPosition;
const refuse = (code: number) => ({ code }) as GeolocationPositionError;

afterEach(() => Reflect.deleteProperty(navigator, "geolocation"));

describe("whereAmI", () => {
  it("gives the place, no finer than asked for", async () => {
    device((ok) => ok(at(45.523064, -122.676483)));
    expect(await whereAmI()).toEqual({ lat: 45.5231, lng: -122.6765 });
    expect(await whereAmI(5)).toEqual({ lat: 45.52306, lng: -122.67648 });
  });

  it("says in words why there is none", async () => {
    device((_ok, no) => no(refuse(1)));
    await expect(whereAmI()).rejects.toThrow("Location is off for this site in your browser.");
    device((_ok, no) => no(refuse(3)));
    await expect(whereAmI()).rejects.toThrow("Your device couldn't find where you are.");
    Reflect.deleteProperty(navigator, "geolocation");
    await expect(whereAmI()).rejects.toThrow("This browser can't tell where you are.");
  });

  it("doesn't wait for ever", async () => {
    let asked: PositionOptions | undefined;
    device((ok, _no, opts) => { asked = opts; ok(at(0, 0)); });
    await whereAmI();
    expect(asked?.timeout).toBeLessThanOrEqual(20_000);
  });
});
