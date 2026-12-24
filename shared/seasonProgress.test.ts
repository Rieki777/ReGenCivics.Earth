/**
 * What the site may say about a Season's weekly sessions: only what the live
 * rows and the pause switch show. The rows below are the ones production
 * returned on 2026-12-23: six weeks ran, the pause cancelled the other seven,
 * and the server leaves cancelled rows out.
 */
import { describe, expect, it } from "vitest";
import { ranLine, restLine, roundLine, seasonProgress, takesTimeVotes, weekList, type SeasonPhase, type SeasonWeekRow } from "./seasonProgress";

const at = (iso: string) => new Date(iso);
const row = (week: number, iso: string, status = "completed"): SeasonWeekRow => ({
  week,
  start: at(iso),
  end: new Date(at(iso).getTime() + 2 * 3_600_000),
  status,
});

const SIX: SeasonWeekRow[] = [
  row(1, "2026-09-26T18:00:00Z"),
  row(2, "2026-10-07T17:00:00Z"),
  row(3, "2026-10-14T17:00:00Z"),
  row(4, "2026-10-21T17:00:00Z"),
  row(5, "2026-10-28T17:00:00Z"),
  row(6, "2026-11-04T18:00:00Z"),
];
const DEC = at("2026-12-23T07:00:00Z");
const weeks = (p: { ran: { week: number }[] | null }) => p.ran?.map((w) => w.week);

describe("seasonProgress", () => {
  it("paused after six weeks: six ran, nothing is next", () => {
    const p = seasonProgress({ rows: SIX, paused: true, now: DEC, total: 13 });
    expect(p.phase).toBe("paused");
    expect(weeks(p)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(p.next).toBeNull();
  });

  it("says nothing until both answers are in", () => {
    expect(seasonProgress({ rows: null, paused: null, now: DEC, total: 13 })).toMatchObject({ phase: "unknown", ran: null });
    expect(seasonProgress({ rows: null, paused: false, now: DEC, total: 13 }).phase).toBe("unknown");
    // The weeks that ran are facts whatever the pause request does.
    const p = seasonProgress({ rows: SIX, paused: null, now: DEC, total: 13 });
    expect(p.phase).toBe("unknown");
    expect(weeks(p)).toHaveLength(6);
  });

  it("the pause alone is enough to say paused, with no count of weeks", () => {
    expect(seasonProgress({ rows: null, paused: true, now: DEC, total: 13 })).toMatchObject({ phase: "paused", ran: null });
  });

  it("no rows at all is no answer", () => {
    expect(seasonProgress({ rows: [], paused: false, now: DEC, total: 13 })).toMatchObject({ phase: "unknown", ran: null });
  });

  it("resumed with no new dates: between, never finished", () => {
    expect(seasonProgress({ rows: SIX, paused: false, now: DEC, total: 13 }).phase).toBe("between");
  });

  it("running: this week, and the next session", () => {
    const rows = [...SIX.slice(0, 5), row(6, "2026-11-04T18:00:00Z", "upcoming"), row(7, "2026-11-11T18:00:00Z", "upcoming")];
    const p = seasonProgress({ rows, paused: false, now: at("2026-11-02T18:00:00Z"), total: 13 });
    expect(p.phase).toBe("running");
    expect(p.week).toBe(5);
    expect(p.next).toMatchObject({ week: 6 });
    expect(weeks(p)).toEqual([1, 2, 3, 4, 5]);
  });

  it("resumed in January: running again by itself, and the old weeks still count", () => {
    const rows = [...SIX, row(7, "2027-01-20T18:00:00Z", "upcoming")];
    const p = seasonProgress({ rows, paused: false, now: at("2027-01-14T18:00:00Z"), total: 13 });
    // Week 6 met in November. In January it is nobody's "this week".
    expect(p).toMatchObject({ phase: "running", week: null, next: { week: 7 } });
    const days = (n: number) => seasonProgress({ rows, paused: false, now: new Date(Date.parse("2026-11-04T18:00:00Z") + n * 86_400_000), total: 13 }).week;
    expect([days(1), days(6.9), days(7.1)]).toEqual([6, 6, null]);
  });

  it("a session on now is running, and has not run yet", () => {
    const p = seasonProgress({ rows: [row(1, "2026-09-26T18:00:00Z", "live")], paused: false, now: at("2026-09-26T18:30:00Z"), total: 13 });
    expect(p).toMatchObject({ phase: "running", week: 1, next: null });
    expect(weeks(p)).toEqual([]);
  });

  it("before the first session", () => {
    const p = seasonProgress({ rows: [row(1, "2026-09-26T18:00:00Z", "upcoming")], paused: false, now: at("2026-09-20T18:00:00Z"), total: 13 });
    expect(p).toMatchObject({ phase: "before", next: { week: 1 } });
  });

  it("finished only when every week ran", () => {
    const all = Array.from({ length: 13 }, (_, i) => row(i + 1, new Date(Date.UTC(2026, 8, 26 + i * 7, 18)).toISOString()));
    expect(seasonProgress({ rows: all, paused: false, now: DEC, total: 13 }).phase).toBe("finished");
    expect(seasonProgress({ rows: all.slice(0, 12), paused: false, now: DEC, total: 13 }).phase).toBe("between");
  });

  it("a session closed early has run, though its end time is still ahead", () => {
    const rows = [...SIX.slice(0, 5), row(6, "2026-11-04T18:00:00Z")];
    const p = seasonProgress({ rows, paused: false, now: at("2026-11-04T19:30:00Z"), total: 13 });
    expect(weeks(p)).toHaveLength(6);
    expect(p.phase).toBe("between");
  });

  it("a cancelled week never counts as one that ran", () => {
    const rows = [...SIX, row(7, "2026-11-11T18:00:00Z", "cancelled")];
    expect(weeks(seasonProgress({ rows, paused: true, now: DEC, total: 13 }))).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("takes votes on the weekly time while sessions are ahead and between dates, and at no other time", () => {
    const open: Record<SeasonPhase, boolean> = {
      before: true, running: true, between: true,
      paused: false, finished: false, unknown: false,
    };
    for (const [phase, yes] of Object.entries(open)) expect([phase, takesTimeVotes(phase as SeasonPhase, false)]).toEqual([phase, yes]);
    for (const phase of Object.keys(open)) expect([phase, takesTimeVotes(phase as SeasonPhase, true)]).toEqual([phase, false]);
  });
});

describe("the sentences", () => {
  const ran = seasonProgress({ rows: SIX, paused: true, now: DEC, total: 13 }).ran!;

  it("weekList reads runs and gaps", () => {
    expect(weekList([1, 2, 3, 4, 5, 6])).toBe("Weeks 1 to 6");
    expect(weekList([13])).toBe("Week 13");
    expect(weekList([1, 2])).toBe("Weeks 1 and 2");
    expect(weekList([1, 2, 4, 5, 6])).toBe("Weeks 1, 2 and 4 to 6");
    expect(weekList([])).toBe("");
  });

  it("ranLine names the count and the Pacific dates", () => {
    expect(ranLine(ran, 13)).toBe("Six of the 13 weeks ran, from September 26 to November 4.");
    expect(ranLine(ran.slice(0, 1), 13)).toBe("One of the 13 weeks ran, on September 26.");
    expect(ranLine([], 13)).toBe("");
  });

  it("roundLine turns by itself on the day", () => {
    expect(roundLine(DEC)).toBe("The crowdpooling round opens March 20");
    expect(roundLine(at("2027-04-10T18:00:00Z"))).toBe("The crowdpooling round opened March 20");
  });

  it("restLine names the weeks still waiting", () => {
    expect(restLine(ran, 13)).toBe("Weeks 7 to 13 have no dates yet.");
    const twelve = Array.from({ length: 12 }, (_, i) => ({ week: i + 1, start: DEC }));
    expect(restLine(twelve, 13)).toBe("Week 13 has no date yet.");
    expect(restLine([...twelve, { week: 13, start: DEC }], 13)).toBe("");
  });
});
