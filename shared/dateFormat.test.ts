import { expect, it } from "vitest";
import { dateFormat } from "./dateFormat";
import { sessionStartUtc, sessionWhen, zoneName } from "./sessionClock";

it("makes a formatter once, and another for other words, places or zones", () => {
  const day = { month: "long", day: "numeric", timeZone: "UTC" } as const;
  expect(dateFormat("en-US", day)).toBe(dateFormat("en-US", { ...day }));
  expect(dateFormat("es", day)).not.toBe(dateFormat("en-US", day));
  expect(dateFormat("en-US", { ...day, timeZone: "America/Los_Angeles" })).not.toBe(dateFormat("en-US", day));
  const newYear = new Date("2027-01-01T03:00:00Z");
  expect(dateFormat("en-US", day).format(newYear)).toBe("January 1");
  expect(dateFormat("en-US", { ...day, timeZone: "America/Los_Angeles" }).format(newYear)).toBe("December 31");
  expect(dateFormat("es", day).format(newYear)).toBe("1 de enero");
});

it("a season of dates makes a handful, and reads the same on both sides of the clock change", () => {
  const Real = Intl.DateTimeFormat;
  let made = 0;
  class Counted extends Real {
    constructor(...args: ConstructorParameters<typeof Real>) {
      super(...args);
      made += 1;
    }
  }
  Intl.DateTimeFormat = Counted as unknown as typeof Real;
  try {
    const saturdays = Array.from({ length: 40 }, (_, week) => new Date(Date.UTC(2027, 0, 2 + week * 7)).toISOString().slice(0, 10));
    const said = saturdays.map((ymd) => sessionWhen(sessionStartUtc(ymd)));
    expect(made).toBeGreaterThan(0);
    expect(made).toBeLessThanOrEqual(4);
    expect(said[0]).toBe("Saturday, January 2 at 11:00 AM PST");
    expect(said[20]).toBe("Saturday, May 22 at 11:00 AM PDT");
    expect(zoneName(sessionStartUtc("2027-01-02"), "Europe/Rome")).toBe("GMT+1");
  } finally {
    Intl.DateTimeFormat = Real;
  }
});
