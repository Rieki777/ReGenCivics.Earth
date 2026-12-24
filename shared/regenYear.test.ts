import { describe, expect, it } from "vitest";
import {
  REGEN_SEASONS,
  REGEN_SEASON_ORDER,
  nextRegenSeason,
  previousRegenSeason,
  characterLabel,
  regenSeasonOn,
  regenSeasonSpan,
} from "./regenYear";
import {
  ACCEPTANCE_LINE,
  APPLY_ANYTIME_LINE,
  CROWDPOOL_ROUND_LINE,
  FOLLOW_ALONG_LINE,
  NEXT_SEASON_LINE,
  applicationCopy,
  intakeStatus,
} from "./applicationWindow";
import { REGEN_LANDS, guessLandFromTimeZone } from "./regenYear";
import { SEASON_2_ROLLING, currentIncubatorSeason, inSeasonTwo } from "./incubatorSeason";
import { defaultCrowdpoolOpening } from "./crowdpoolCalendar";

const at = (iso: string) => new Date(`${iso}T12:00:00Z`);

describe("regenSeasonOn", () => {
  it("keeps Season 1 in winter until Season 2 opens", () => {
    expect(regenSeasonOn(at("2026-03-01"))).toBe("winter");
    expect(regenSeasonOn(at("2026-09-21"))).toBe("winter");
    expect(regenSeasonSpan(at("2026-09-21")).seasonNumber).toBe(1);
  });

  it("puts the week of Selection Day in Season 2's winter", () => {
    const span = regenSeasonSpan(at("2026-09-24"));
    expect(span.season).toBe("winter");
    expect(span.seasonNumber).toBe(2);
    expect(span.progress).toBeGreaterThan(0);
    expect(span.progress).toBeLessThan(0.05);
  });

  it("turns at the solstices and equinoxes, one season ahead of the calendar", () => {
    expect(regenSeasonOn(at("2026-12-19"))).toBe("winter"); // week 13, crowdpool launch
    expect(regenSeasonOn(at("2026-12-21"))).toBe("spring");
    expect(regenSeasonOn(at("2027-01-15"))).toBe("spring");
    expect(regenSeasonOn(at("2027-03-19"))).toBe("spring");
    expect(regenSeasonOn(at("2027-03-20"))).toBe("summer");
    expect(regenSeasonOn(at("2027-06-20"))).toBe("summer");
    expect(regenSeasonOn(at("2027-06-21"))).toBe("fall");
    expect(regenSeasonOn(at("2027-09-21"))).toBe("fall");
    expect(regenSeasonOn(at("2027-09-22"))).toBe("winter");
  });

  it("keeps one Season number for a cohort's whole year", () => {
    expect(regenSeasonSpan(at("2027-01-15")).seasonNumber).toBe(2);
    expect(regenSeasonSpan(at("2027-09-21")).seasonNumber).toBe(2);
    expect(regenSeasonSpan(at("2027-09-22")).seasonNumber).toBe(3);
  });

  it("reports a span that contains the moment", () => {
    for (const iso of ["2026-10-30", "2027-02-02", "2027-05-05", "2027-08-08"]) {
      const d = at(iso);
      const span = regenSeasonSpan(d);
      expect(span.start.getTime()).toBeLessThanOrEqual(d.getTime());
      expect(span.end.getTime()).toBeGreaterThan(d.getTime());
    }
  });
});

describe("the wheel", () => {
  it("goes winter, spring, summer, fall, and back to winter", () => {
    expect(REGEN_SEASON_ORDER).toEqual(["winter", "spring", "summer", "fall"]);
    expect(nextRegenSeason("fall")).toBe("winter");
    expect(previousRegenSeason("winter")).toBe("fall");
  });

  it("calls the incubator winter", () => {
    expect(REGEN_SEASONS.winter.happens.join(" ")).toMatch(/incubator/);
    for (const key of ["spring", "summer", "fall"] as const) {
      expect(REGEN_SEASONS[key].happens.join(" ")).not.toMatch(/incubator/);
    }
  });

  it("keeps the copy inside the writing rules", () => {
    const banned = [
      "\u2014", // em-dash
      "journey",
      "vibrant",
      "unlock",
      "empower",
      "leverage",
      "foster",
      "seamless",
      "crucial",
    ];
    for (const s of Object.values(REGEN_SEASONS)) {
      const text = [
        s.headline,
        s.summary,
        s.opensWith,
        s.gathering,
        ...s.happens,
        ...s.play.flatMap((m) => [m.who, m.what, m.label]),
      ]
        .join(" ")
        .toLowerCase();
      for (const word of banned) expect(text).not.toContain(word);
    }
    for (const iso of ["2026-09-24", "2026-10-15", "2027-04-15", "2027-07-15"]) {
      const copy = applicationCopy(intakeStatus(at(iso)));
      const status = [
        copy.status,
        copy.headline,
        copy.short,
        copy.buttonLabel,
        APPLY_ANYTIME_LINE,
        FOLLOW_ALONG_LINE,
        NEXT_SEASON_LINE,
        CROWDPOOL_ROUND_LINE,
        ACCEPTANCE_LINE,
      ]
        .join(" ")
        .toLowerCase();
      for (const word of banned) expect(status).not.toContain(word);
    }
    for (const land of Object.values(REGEN_LANDS)) {
      for (const word of banned) expect(land.guidance.toLowerCase()).not.toContain(word);
    }
  });

  it("names each season for what it is for, and keeps the wheel-of-the-year pattern", () => {
    expect(REGEN_SEASON_ORDER.map((k) => REGEN_SEASONS[k].title)).toEqual([
      "Design Season",
      "Resource Season",
      "Build Season",
      "Rest Season",
    ]);
    expect(REGEN_SEASON_ORDER.map((k) => REGEN_SEASONS[k].pattern)).toEqual([
      "Winter",
      "Spring",
      "Summer",
      "Fall",
    ]);
  });

  it("opens the Design Season with the Handoff Festival and every other turn with a recap and passoff", () => {
    expect(REGEN_SEASONS.winter.gathering).toMatch(/Handoff Festival/);
    for (const key of ["spring", "summer", "fall"] as const) {
      expect(REGEN_SEASONS[key].gathering).toMatch(/^Recap and passoff/);
    }
  });

  it("gives every season three ways to play, each an internal link", () => {
    for (const s of Object.values(REGEN_SEASONS)) {
      expect(s.play).toHaveLength(3);
      for (const move of s.play) {
        expect(move.href.startsWith("/")).toBe(true);
        expect(move.label.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("the intake follows the wheel", () => {
  it("while Season 2 is live: closed, follow along live, crowdpool with the cohort if ready, or apply for the next one", () => {
    // Rye, 2026-09-24: anyone can follow along, any ready project can join the
    // community crowdpooling round, and there's room for far more than 13.
    const s = intakeStatus(at("2026-09-24"));
    expect(s).toMatchObject({ reviewing: false, closedSeason: 2, openSeason: 3, followAlong: true });
    const copy = applicationCopy(s);
    expect(copy.headline).toBe("Season 2 applications are closed, and you can follow along live.");
    expect(copy.status).toMatch(/^Season 2 applications are closed\. Anyone can follow along live/);
    expect(copy.status).toMatch(/join the community crowdpooling round and run your campaign together with the cohort/);
    expect(copy.status).toMatch(/far more than 13 projects, and the more the better/);
    expect(copy.status).toMatch(/If you don't make it through this season, apply for the next one anytime/);
    expect(copy.status).toMatch(/won't get emails about it until we get closer/);
    expect(copy.buttonLabel).toBe("Apply for the next season");
    expect(copy.short).toBe("Season 2 applications are closed; follow along live, and crowdpool with us if you're ready");
  });

  it("keeps the follow-along copy through a later Resource Season, then goes back to apply anytime", () => {
    // January 2027 is still inside Season 2's rolling window (through March 20).
    // A later Resource Season, with no rolling window, is the follow-along case.
    expect(intakeStatus(at("2028-01-15"))).toMatchObject({ reviewing: false, closedSeason: 3, followAlong: true });
    const build = intakeStatus(at("2027-04-15"));
    expect(build).toMatchObject({ reviewing: false, closedSeason: 2, openSeason: 3, followAlong: false });
    expect(applicationCopy(build).status).toBe(`Season 2 applications are closed. ${APPLY_ANYTIME_LINE}`);
    expect(applicationCopy(build).short).toBe("Season 2 applications are closed; apply anytime for the next season");
    expect(intakeStatus(at("2027-06-20"))).toMatchObject({ reviewing: false, closedSeason: 2, followAlong: false });
  });

  it("opens review for the next Season in the Rest Season, until about eleven days before Selection Day", () => {
    const s = intakeStatus(at("2027-06-21"));
    expect(s).toMatchObject({ reviewing: true, closedSeason: 2, openSeason: 3, followAlong: false });
    expect(applicationCopy(s).headline).toBe(
      "Season 3 applications are open until September 10. We review them as they come in and email you as we go.",
    );
    expect(applicationCopy(s).buttonLabel).toBe("Apply for Season 3");
    expect(applicationCopy(s).short).toBe("Season 3 applications are open until September 10");
    expect(intakeStatus(at("2027-09-10")).reviewing).toBe(true);
  });

  it("takes Season 2 applications again, rolling, until its crowdpooling round opens", () => {
    // Rye, 2026-10-01: open and rolling up to the crowdpooling event, and being
    // accepted means a project meets the minimum criteria to crowdpool.
    const s = intakeStatus(at("2026-10-15"));
    expect(s).toMatchObject({ reviewing: true, rolling: true, openSeason: 2, closesOn: "March 20", followAlong: false });
    const copy = applicationCopy(s);
    expect(copy.headline).toBe(
      "Season 2 applications are open and rolling until the crowdpooling round opens on March 20. We review them as they come in and email you as we go.",
    );
    expect(copy.status).toBe(`${copy.headline} ${ACCEPTANCE_LINE}`);
    expect(copy.held).toBe(ACCEPTANCE_LINE);
    expect(copy.short).toBe("Season 2 applications are open until March 20");
    expect(copy.buttonLabel).toBe("Apply for Season 2");
    expect(ACCEPTANCE_LINE).toMatch(/^Being accepted means your project meets the minimum criteria to take part in crowdpooling\./);

    // From midnight Pacific on October 1 to the end of March 20, 2027, Pacific (PDT).
    expect(intakeStatus(new Date("2026-10-01T06:59:59Z")).rolling).toBe(false);
    expect(intakeStatus(new Date("2026-10-01T07:00:00Z")).rolling).toBe(true);
    expect(intakeStatus(new Date("2027-01-15T12:00:00Z")).rolling).toBe(true);
    expect(intakeStatus(new Date("2027-03-21T06:59:59Z")).rolling).toBe(true);
    expect(intakeStatus(new Date("2027-03-21T07:00:00Z"))).toMatchObject({
      reviewing: false,
      rolling: false,
      closedSeason: 2,
      openSeason: 3,
      followAlong: false,
    });
  });

  it("stamps applications Season 2 while it rolls, and Season 3 on either side", () => {
    expect(currentIncubatorSeason(at("2026-09-21"))).toBe(2);
    expect(currentIncubatorSeason(at("2026-09-25"))).toBe(3);
    expect(currentIncubatorSeason(at("2026-10-15"))).toBe(2);
    expect(currentIncubatorSeason(new Date("2027-03-21T06:59:59Z"))).toBe(2);
    expect(currentIncubatorSeason(new Date("2027-03-21T07:00:00Z"))).toBe(3);
  });

  it("counts the applications of the last week of September in, whatever number they carry", () => {
    const sent = (season: number | null, submittedAt: string | null) => inSeasonTwo({ season, submittedAt: submittedAt ? new Date(submittedAt) : null });
    expect(sent(2, "2026-08-01T12:00:00Z")).toBe(true);
    expect(sent(3, "2026-09-25T12:00:00Z")).toBe(true);
    // Midnight Pacific on October 1.
    expect(sent(3, "2026-10-01T06:59:59Z")).toBe(true);
    expect(sent(3, "2026-10-01T07:00:00Z")).toBe(false);
    expect(sent(3, "2027-04-02T12:00:00Z")).toBe(false);
    for (const other of [sent(1, "2026-03-14T12:00:00Z"), sent(null, "2026-09-25T12:00:00Z"), sent(3, null)]) expect(other).toBe(false);
  });

  it("closes the rolling window with the crowdpooling round's default opening day", () => {
    const round = defaultCrowdpoolOpening(at("2026-10-15"));
    expect(round.seasonNumber).toBe(SEASON_2_ROLLING.season);
    // The end of that day on the US west coast. March 20, 2027 is PDT (UTC-7):
    // midnight UTC plus 24 hours plus 7.
    expect(SEASON_2_ROLLING.closes.getTime()).toBe(round.date.getTime() + 31 * 3_600_000);
    expect(round.date.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })).toBe(
      SEASON_2_ROLLING.closesOn,
    );
  });

  it("rolls over to the next Season by itself once review closes", () => {
    expect(intakeStatus(at("2027-09-12"))).toMatchObject({ reviewing: false, closedSeason: 3, openSeason: 4, followAlong: false });
    const s3 = applicationCopy(intakeStatus(at("2027-10-01")));
    expect(s3.closedLine).toBe("Season 3 applications are closed.");
    expect(s3.headline).toBe("Season 3 applications are closed, and you can follow along live.");
  });
});

describe("one wheel, many lands", () => {
  it("guesses a visitor's land from the time zone, defaulting to northern", () => {
    expect(guessLandFromTimeZone("Australia/Sydney")).toBe("southern");
    expect(guessLandFromTimeZone("America/Santiago")).toBe("southern");
    expect(guessLandFromTimeZone("America/Argentina/Buenos_Aires")).toBe("southern");
    expect(guessLandFromTimeZone("Africa/Johannesburg")).toBe("southern");
    expect(guessLandFromTimeZone("America/Costa_Rica")).toBe("equatorial");
    expect(guessLandFromTimeZone("America/Guayaquil")).toBe("equatorial");
    expect(guessLandFromTimeZone("Africa/Nairobi")).toBe("equatorial");
    expect(guessLandFromTimeZone("America/Los_Angeles")).toBe("northern");
    expect(guessLandFromTimeZone("Europe/Lisbon")).toBe("northern");
    expect(guessLandFromTimeZone(undefined)).toBe("northern");
  });

  it("runs the northern calendar one season behind the Game, and the southern one opposite it", () => {
    expect(REGEN_LANDS.northern.natural).toEqual({ winter: "autumn", spring: "winter", summer: "spring", fall: "summer" });
    expect(REGEN_LANDS.southern.natural).toEqual({ winter: "spring", spring: "summer", summer: "autumn", fall: "winter" });
    expect(REGEN_LANDS.equatorial.natural).toBeNull();
  });

  it("shares the online seasons and times the land seasons locally", () => {
    expect(REGEN_SEASONS.winter.scope).toBe("shared");
    expect(REGEN_SEASONS.spring.scope).toBe("shared");
    expect(REGEN_SEASONS.summer.scope).toBe("local");
    expect(REGEN_SEASONS.fall.scope).toBe("local");
  });

  it("gives every season its own organizer", () => {
    expect(REGEN_SEASON_ORDER.map((k) => REGEN_SEASONS[k].organizer.character)).toEqual([
      "The Lantern-Keeper",
      "The Rainmaker",
      "The Barn-Raiser",
      "The Hearth-Keeper",
    ]);
  });

  it("always shows (Facilitator) beside the seasonal facilitation roles, and only those", () => {
    // Rye, 2026-09-24: so it's plain what the character names are.
    for (const k of REGEN_SEASON_ORDER) {
      const { title, character } = REGEN_SEASONS[k].organizer;
      expect(characterLabel(title, character)).toBe(`${character} (Facilitator)`);
    }
    expect(characterLabel("Season Facilitator", "The Gardener")).toBe("The Gardener (Facilitator)");
    expect(characterLabel("Grand Builder", "The Tinkerer")).toBe("The Tinkerer");
  });
});
