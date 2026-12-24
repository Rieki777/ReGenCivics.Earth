import { describe, expect, it } from "vitest";
import {
  addTold,
  changedWeeks,
  newLetterId,
  parseToldDates,
  sameDates,
  movedByHand,
  parseReturnLetterState,
  parseSeasonReturn,
  remainingWeeks,
  returnDates,
  returnLetterWaiting,
  returnPlanProblem,
  returnPlanWarnings,
  returnedWeeksLine,
  letterGoingOut,
  suggestedFirstDay,
  withNewDates,
  type ReturnPlan,
  type SeasonReturn,
} from "./seasonReturn";
import { SEASON_SCHEDULES, planSeasonMoves, seasonSessionStart, slotStartOn, type SeasonSlotTime } from "./seasonSchedule";

const S2 = SEASON_SCHEDULES["Season 2"];
const WED: SeasonSlotTime = { key: "wed", hourPT: 10 };
const SAT: SeasonSlotTime = { key: "sat", hourPT: 11 };
const TUE: SeasonSlotTime = { key: "tue", hourPT: 14 };
const REST = [7, 8, 9, 10, 11, 12, 13];
const NOW = new Date("2027-01-15T18:00:00Z");

const plan = (over: Partial<ReturnPlan> = {}, skipped: string[] = []): ReturnPlan => ({
  slot: WED,
  byHand: false,
  weeks: returnDates("2027-01-27", over.slot ?? WED, REST, new Set(skipped)).flatMap((d) => (d.week == null ? [] : [{ week: d.week, day: d.day }])),
  ...over,
});
const backWith = (p: ReturnPlan): SeasonReturn => ({
  id: 1_800_000_000,
  weeks: Object.fromEntries(p.weeks.map((w) => [w.week, { day: w.day, start: slotStartOn(w.day, p.slot).toISOString() }])),
});

describe("choosing the dates", () => {
  it("gives each remaining week one date, a week apart, and moves the rest along when one is skipped", () => {
    const dates = returnDates("2027-01-27", WED, REST, new Set(["2027-02-10"]));
    expect(dates.map((d) => [d.day, d.week])).toEqual([
      ["2027-01-27", 7], ["2027-02-03", 8], ["2027-02-10", null], ["2027-02-17", 9],
      ["2027-02-24", 10], ["2027-03-03", 11], ["2027-03-10", 12], ["2027-03-17", 13],
    ]);
    // Pacific wall time on both sides of the March clock change.
    expect(dates[0].start.toISOString()).toBe("2027-01-27T18:00:00.000Z");
    expect(dates[7].start.toISOString()).toBe("2027-03-17T17:00:00.000Z");
  });

  it("starts on the first such weekday on or after the date picked, and ends however much is skipped", () => {
    expect(returnDates("2027-01-25", WED, [7], new Set())[0].day).toBe("2027-01-27");
    const all = new Set(returnDates("2027-01-27", WED, REST, new Set()).map((d) => d.day));
    for (let i = 0; i < 60; i++) all.add(new Date(Date.UTC(2027, 0, 27 + 7 * i)).toISOString().slice(0, 10));
    expect(returnDates("2027-01-27", WED, REST, all).every((d) => d.week === null)).toBe(true);
  });

  it("suggests a first date far enough off for the 7-day reminder", () => {
    for (let day = 0; day < 14; day++) {
      const now = new Date(NOW.getTime() + day * 86_400_000 + 5 * 3_600_000);
      const start = slotStartOn(suggestedFirstDay(WED, now), WED).getTime();
      expect(start - now.getTime()).toBeGreaterThan(7 * 86_400_000);
      expect(start - now.getTime()).toBeLessThan(16 * 86_400_000);
    }
  });

  it("counts the weeks that have not met, whatever became of their rows", () => {
    const at = (week: number, start: string, status: string) => ({ week, start: new Date(start), end: null, status });
    const rows = [at(1, "2026-09-26T18:00:00Z", "completed"), at(2, "2026-10-07T17:00:00Z", "upcoming"), at(3, "2026-10-14T17:00:00Z", "cancelled")];
    expect(remainingWeeks(rows, 4, NOW)).toEqual([3, 4]);
    expect(remainingWeeks([], 2, NOW)).toEqual([1, 2]);
  });
});

describe("what the server refuses", () => {
  const problem = (p: ReturnPlan, voted = WED, rest: number[] = REST) => returnPlanProblem(p, rest, voted, NOW);
  it("takes the plan the card made", () => {
    expect(problem(plan())).toBeNull();
    expect(problem(plan({}, ["2027-02-10", "2027-02-17"]))).toBeNull();
    expect(problem(plan({ slot: { key: "sun", hourPT: 9 }, byHand: true, weeks: returnDates("2027-01-31", { key: "sun", hourPT: 9 }, REST, new Set()).map((d) => ({ week: d.week!, day: d.day })) }))).toBeNull();
  });
  it("says so when the vote or the weeks changed while the admin was looking", () => {
    expect(problem(plan(), SAT)).toBe("The vote's time is now Saturdays at 11am Pacific. Look at the dates again, then save.");
    expect(problem(plan(), WED, [8, 9, 10, 11, 12, 13])).toMatch(/weeks still to come have changed/);
    expect(problem(plan(), WED, [])).toBe("Every week has already met.");
  });
  it.each([
    ["a day that does not exist", { week: 7, day: "2027-02-30" }],
    ["another weekday", { week: 7, day: "2027-01-28" }],
    ["two weeks on one day", { week: 7, day: "2027-02-03" }],
    ["something else entirely", { week: 7, day: "soon" }],
  ])("refuses %s", (_what, first) => {
    const p = plan();
    expect(problem({ ...p, weeks: [first, ...p.weeks.slice(1)] })).toBe("One of the dates is not right. Pick the first date again.");
  });
  it("refuses dates that have passed, and a year typed wrong", () => {
    const on = (first: string) => plan({ weeks: returnDates(first, WED, REST, new Set()).map((d) => ({ week: d.week!, day: d.day })) });
    expect(problem(on("2027-01-13"))).toMatch(/has passed/);
    expect(problem(on("2072-01-27"))).toMatch(/more than a year away/);
  });
});

describe("what the admin should know before saving", () => {
  const on = (first: string, slot = WED) => plan({ slot, weeks: returnDates(first, slot, REST, new Set()).map((d) => ({ week: d.week!, day: d.day })) });
  it("is quiet about dates with nothing to say about them", () => {
    expect(returnPlanWarnings(on("2027-01-27"), NOW)).toEqual([]);
  });
  it("short notice: which reminders are already too late", () => {
    expect(returnPlanWarnings(on("2027-01-20"), NOW)).toEqual(["The first session is less than a week away, so nobody gets the 7-day reminder for it."]);
    expect(returnPlanWarnings(on("2027-01-20"), new Date("2027-01-19T20:00:00Z"))[0]).toBe("The first session is less than a day away. Projects get only the reminders in the last hour.");
  });
  it("weeks past the day the crowdpooling round opens, which they are there to get ready for", () => {
    expect(returnPlanWarnings(on("2027-02-10"), NOW)).toEqual(["Week 13 falls after the crowdpooling round opens on March 20."]);
    expect(returnPlanWarnings(on("2027-02-17"), NOW)).toEqual(["Weeks 12 and 13 fall after the crowdpooling round opens on March 20."]);
  });
  it("the holidays the first schedule kept free", () => {
    const days = (day: string, slot: SeasonSlotTime) => returnPlanWarnings({ slot, byHand: true, weeks: [{ week: 9, day }] }, new Date(Date.parse(day) - 30 * 86_400_000)).filter((w) => w.includes("falls on"));
    expect(days("2026-12-24", { key: "thu", hourPT: 12 })).toEqual(["Week 9 falls on Christmas Eve."]);
    expect(days("2027-01-01", { key: "fri", hourPT: 12 })).toEqual(["Week 9 falls on New Year's Day."]);
    expect(days("2026-11-26", { key: "thu", hourPT: 12 })).toEqual(["Week 9 falls on Thanksgiving."]);
    expect(days("2026-11-27", { key: "fri", hourPT: 12 })).toEqual(["Week 9 falls on the day after Thanksgiving."]);
    expect(days("2026-11-19", { key: "thu", hourPT: 12 })).toEqual([]);
  });
});

it("the pages name the weeks that came back, and not the six that ran in autumn", () => {
  const back = backWith(plan());
  const all = [{ week: 6, start: new Date("2026-11-04T18:00:00Z") }, ...REST.map((week) => ({ week, start: new Date(back.weeks[week]!.start) }))];
  expect(returnedWeeksLine(back.weeks, all)).toBe("Weeks 7 to 13 run January 27 through March 10, 2027.");
  expect(returnedWeeksLine({ 13: back.weeks[13]! }, all)).toBe("Week 13 runs on March 10, 2027.");
  expect(returnedWeeksLine(null, all)).toBeNull();
  expect(returnedWeeksLine({}, all)).toBeNull();
});

describe("after they are back, the vote counts from the new dates", () => {
  const p = plan({}, ["2027-02-10"]);
  const back = backWith(p);
  const config = withNewDates(S2, back.weeks);
  const rows = p.weeks.map((w, i) => ({ id: 100 + i, week: w.week, start: slotStartOn(w.day, WED), status: "upcoming", manualOverride: false }));

  it("changes nothing while the time stays, and moves every week on or after its new date when it changes", () => {
    expect(planSeasonMoves(config, rows, WED, NOW)).toEqual([]);
    const to = (slot: SeasonSlotTime) => planSeasonMoves(config, rows, slot, NOW).map((m) => [m.week, m.to.toISOString().slice(0, 10)]);
    expect(to(SAT)).toEqual([[7, "2027-01-30"], [8, "2027-02-06"], [9, "2027-02-20"], [10, "2027-02-27"], [11, "2027-03-06"], [12, "2027-03-13"], [13, "2027-03-20"]]);
    expect(to(TUE).slice(0, 2)).toEqual([[7, "2027-02-02"], [8, "2027-02-09"]]);
  });

  it("counted from the published dates it moved nothing, which is what was wrong", () => {
    expect(planSeasonMoves(S2, rows, SAT, NOW)).toEqual([]);
  });

  it("keeps the weeks that ran where they were published, and drops the note about their holidays", () => {
    expect(seasonSessionStart(config, 1, SAT)).toEqual(seasonSessionStart(S2, 1, SAT));
    expect(config.rescheduleNote).toBeUndefined();
    expect(withNewDates(S2, {})).toBe(S2);
    expect(withNewDates(S2, null)).toBe(S2);
  });

  it("meets on a day an admin chose, even one the published dates kept clear", () => {
    const eve = withNewDates(S2, { 13: { day: "2026-12-24", start: "2026-12-24T20:00:00.000Z" } });
    expect(seasonSessionStart(eve, 13, { key: "thu", hourPT: 12 })?.toISOString()).toBe("2026-12-24T20:00:00.000Z");
  });

  it("still holds sessions inside 72 hours", () => {
    const days = new Date("2027-01-25T18:00:00Z");
    expect(planSeasonMoves(config, rows, SAT, days).map((m) => m.week)).not.toContain(7);
  });

  it("an old edit mark does not hold a week back; moving it by hand afterwards does", () => {
    const row = { week: 7, start: new Date("2027-01-27T18:00:00Z"), manualOverride: true };
    expect(movedByHand(row, back)).toBe(false);
    expect(movedByHand({ ...row, start: new Date("2027-01-28T18:00:00Z") }, back)).toBe(true);
    expect(movedByHand(row, null)).toBe(true);
    expect(movedByHand({ ...row, week: 3 }, back)).toBe(true);
    expect(movedByHand({ ...row, manualOverride: false }, null)).toBe(false);
  });
});

describe("what is stored", () => {
  it("reads back a return, and drops what it cannot trust", () => {
    const back = backWith(plan());
    expect(parseSeasonReturn(JSON.stringify(back))).toEqual(back);
    for (const bad of [null, "", "no", "{}", '{"id":0}', '{"id":"7"}', "null"]) expect(parseSeasonReturn(bad)).toBeNull();
    expect(parseSeasonReturn('{"id":7}')).toEqual({ id: 7, weeks: {} });
    expect(parseSeasonReturn('{"id":7,"weeks":{"7":{"day":"x","start":"y"},"8":null,"z":{"day":"2027-01-27","start":"2027-01-27T18:00:00Z"}}}')).toEqual({ id: 7, weeks: {} });
  });

  it("a letter waits until it is sent for this return, and again after the next one", () => {
    const facts = { slotLabel: "Wednesdays at 10am Pacific", voteOpen: true, sessions: [{ title: "Week 7", week: 7, start: "2027-01-27T18:00:00.000Z" }] };
    const sent = parseReturnLetterState(JSON.stringify({ returnId: 7, pressedAt: "2027-01-15T18:00:00Z", by: 1, closedAt: null, facts }));
    expect(sent?.facts).toEqual(facts);
    // No vote moves the sessions while it is on its way, for a day at most.
    expect(letterGoingOut(sent, new Date("2027-01-15T18:30:00Z"))).toBe(true);
    expect(letterGoingOut(sent, new Date("2027-01-16T19:00:00Z"))).toBe(false);
    expect(letterGoingOut({ ...sent!, closedAt: "2027-01-15T18:02:00Z" }, new Date("2027-01-15T18:30:00Z"))).toBe(false);
    expect(letterGoingOut(null, NOW)).toBe(false);
    expect(returnLetterWaiting(null, null)).toBe(false);
    expect(returnLetterWaiting({ id: 7 }, null)).toBe(true);
    expect(returnLetterWaiting({ id: 7 }, sent)).toBe(false);
    expect(returnLetterWaiting({ id: 8 }, sent)).toBe(true);
    expect(sent?.maybe).toBe(false);
    for (const bad of [null, "", "no", "{}", '{"returnId":7}', '{"returnId":7,"pressedAt":"then"}', '{"returnId":7,"pressedAt":"2027-01-15T18:00:00Z"}']) expect(parseReturnLetterState(bad)).toBeNull();
  });
});

describe("what people were told", () => {
  const now = new Date("2027-01-20T18:00:00Z");
  const said = { sessions: [
    { week: 7, start: "2027-01-19T18:00:00.000Z" }, { week: 8, start: "2027-02-03T18:00:00.000Z" }, { week: 9, start: "2027-02-10T18:00:00.000Z" }, { week: null, start: "2027-02-12T18:00:00.000Z" },
  ] };
  const row = (week: number, startTime: string, status = "upcoming") => ({ week, startTime: new Date(startTime), status });

  it("a week is wrong once it is moved, cancelled or gone, while its old date is still to come", () => {
    const right = [row(7, "2027-01-28T18:00:00Z"), row(8, "2027-02-03T18:00:00Z"), row(9, "2027-02-10T18:00:00Z")];
    // Week 7's date has passed, so nobody will turn up on it.
    expect(changedWeeks(said, right, now)).toEqual([]);
    expect(changedWeeks(said, [right[0]!, row(8, "2027-02-04T18:00:00Z"), right[2]!], now)).toEqual([8]);
    expect(changedWeeks(said, [right[0]!, right[1]!, row(9, "2027-02-10T18:00:00Z", "cancelled")], now)).toEqual([9]);
    expect(changedWeeks(said, [right[0]!], now)).toEqual([8, 9]);
  });

  it("a letter for the rest of the list is the same one, also after a week has met", () => {
    expect(sameDates(said, said.sessions.slice(1), now)).toBe(true);
    expect(sameDates(said, [{ week: 8, start: "2027-02-04T18:00:00Z" }, ...said.sessions.slice(2)], now)).toBe(false);
    expect(sameDates(said, said.sessions.slice(1, 3), now)).toBe(false);
  });

  it("no two letters share a number, whatever the clock says", () => {
    const at = Math.floor(now.getTime() / 1000);
    const told = (id: number) => ({ id, kind: "notice" as const, returnId: null, at: now.toISOString(), sessions: [] });
    expect(newLetterId([], now)).toBe(at);
    expect(newLetterId([], now, at)).toBe(at + 1);
    expect(newLetterId([told(at + 4)], now, at)).toBe(at + 5);
  });

  it("reads back what it kept, the newest thirty, and nothing it cannot trust", () => {
    let list: ReturnType<typeof parseToldDates> = [];
    for (let id = 1; id <= 35; id++) list = addTold(list, { id, kind: "letter", returnId: 1, at: now.toISOString(), sessions: [] });
    expect(list.map((t) => t.id)).toEqual(Array.from({ length: 30 }, (_, i) => i + 6));
    expect(parseToldDates(JSON.stringify(list))).toEqual(list);
    for (const bad of [null, "", "no", "{}", '[{"id":"x"}]', '[{"id":1,"at":"then","sessions":[]}]']) expect(parseToldDates(bad)).toEqual([]);
  });
});
