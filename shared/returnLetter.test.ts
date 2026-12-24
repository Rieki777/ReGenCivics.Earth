import { describe, expect, it } from "vitest";
import { circleReturnLetter, europeNote, seasonReturnLetter, utcNote } from "./returnLetter";

const sessions = [
  { week: 7, title: "Week 7: Economics & <Tokens>", start: new Date("2027-01-27T18:00:00Z") },
  { week: 8, title: "Week 8: Roles", start: new Date("2027-02-03T18:00:00Z") },
  { week: 13, title: "Week 13: Ready", start: new Date("2027-03-17T17:00:00Z") },
];
const facts = (voteOpen = true, some = sessions) => ({ slotLabel: "Wednesdays at 10am Pacific", voteOpen, sessions: some.map((s) => ({ ...s, start: s.start.toISOString() })) });
const person = { name: "Ana", replaces: null as Date | null, footer: { reason: "Your project is in the Season.", linkLabel: "Stop these emails", url: "https://regencivics.earth/email-preferences?token=a&mute=season2" } };
const season = (voteOpen: boolean) => seasonReturnLetter("Season Two", facts(voteOpen));
const words = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the Season's letter", () => {
  const { subject, html } = season(true);
  const said = words(html(person));

  it("holds every date with its Pacific time, on both sides of the clock change", () => {
    expect(subject(null)).toBe("Season Two is back: Wednesdays at 10am Pacific");
    expect(said).toContain("Thank you for waiting.");
    expect(said).toContain("Hi Ana,");
    // UTC once, for someone whose clock is neither: it moves when the Pacific one does.
    expect(said).toContain("Weeks 7, 8 and 13 meet on these dates, in Pacific time (18:00 UTC, and 17:00 UTC from March 17):");
    expect(said).toContain("Wednesday, January 27 at 10:00 AM PST");
    expect(said).toContain("Wednesday, March 17 at 10:00 AM PDT");
  });

  it("to someone who had earlier dates, says these replace them, before anything else", () => {
    const again = new Date("2027-01-16T04:00:00Z"); // January 15 in Pacific time
    expect(subject(again)).toBe("New dates for Season Two: Wednesdays at 10am Pacific");
    const text = words(html({ ...person, replaces: again }));
    expect(text).toMatch(/New dates for Season Two Hi Ana, These dates replace the ones in our letter of January 15\./);
    expect(text).not.toMatch(/Thank you for waiting|We said we would/);
  });

  it("reads right with one session left", () => {
    const one = words(seasonReturnLetter("Season Two", facts(true, [sessions[2]!])).html(person));
    expect(one).toContain("Week 13 meets on this date, in Pacific time (17:00 UTC):");
  });

  it("says who writes, who gets a reminder, and where to answer, since nobody reads replies", () => {
    expect(said).toContain("Projects in the Season get a reminder with the link before each session. So does anyone who asked for one, for the session they chose.");
    expect(said).toContain("The ReGen Civics Team");
    expect(said).toContain("Questions? Use our Connect form . We don't read replies to this address.");
    expect(html(person)).toContain('href="https://regencivics.earth/connect?path=something_else"');
  });

  it("has one button, to the dates in the reader's own time with the calendar beside them, and this person's own way to stop", () => {
    expect(html(person).match(/class="rc-button" href="[^"]+"/g)).toEqual(['class="rc-button" href="https://regencivics.earth/season-schedule#weeks"']);
    expect(said).toContain("See these in your time zone You can add them to your calendar there, and it keeps up if a date changes.");
    expect(html(person)).not.toMatch(/calendar\.google|webcal|\.ics|Outlook/);
    expect(html(person)).toContain('href="https://regencivics.earth/email-preferences?token=a&amp;mute=season2"');
    expect(said).toContain("Your project is in the Season. Stop these emails");
  });

  it("asks for votes only while there is a vote", () => {
    expect(said).toContain("it can still move");
    const byHand = words(season(false).html(person));
    expect(byHand).not.toMatch(/vote|picks|can still move|will write to you/i);
    expect(byHand).toContain("Wednesday, January 27 at 10:00 AM PST");
  });

  it("greets nobody by a missing name, and writes markup as text", () => {
    expect(words(html({ ...person, name: "  " }))).not.toContain("Hi ");
    expect(html({ ...person, name: "<b>Ana</b>" })).toContain("Hi &lt;b&gt;Ana&lt;/b&gt;,");
    expect(html(person)).toContain("Economics &amp; &lt;Tokens&gt;");
  });
});

it("the Circle's letter keeps its own promise: the new time, first", () => {
  const { subject, html } = circleReturnLetter({ ...facts(), slotLabel: "Wednesdays, 4:00pm PT", sessions: facts().sessions.map((s) => ({ ...s, week: null, title: "Interoperability Circle" })) });
  const said = words(html({ name: null, replaces: null, footer: { reason: "You are signed up.", linkLabel: "Leave the Circle", url: "https://regencivics.earth/interop-sessions?leave=t" } }));
  expect(subject(null)).toBe("The Interoperability Circle is back: Wednesdays, 4:00pm PT");
  expect(subject(new Date("2027-01-15T20:00:00Z"))).toBe("New dates for the Interoperability Circle: Wednesdays, 4:00pm PT");
  expect(said).toContain("The Circle meets Wednesdays, 4:00pm PT, every week. The next sessions are on these dates, in Pacific time");
  expect(said).toContain("We said we would write to you first with the new time, and here it is.");
  expect(said).toContain("Leave the Circle");
  expect(html(person)).toContain('class="rc-button" href="https://regencivics.earth/interop-sessions#sessions"');
  // Every date is the Circle's, so its name is not under each one.
  expect(said.match(/Interoperability Circle/g)!.length).toBeLessThan(5);
});

it("UTC is given once, however the sessions fall", () => {
  const at = (...iso: string[]) => utcNote(iso.map((d) => new Date(d)));
  expect(at("2027-01-27T18:00:00Z")).toBe("18:00 UTC");
  expect(at("2027-01-27T18:00:00Z", "2027-02-04T20:00:00Z", "2027-02-10T18:00:00Z")).toBe("the first at 18:00 UTC");
  // The Circle's Wednesdays at 4pm Pacific are Thursdays in UTC, until the clocks change.
  expect(at("2027-01-28T00:00:00Z", "2027-02-04T00:00:00Z")).toBe("00:00 UTC the next day");
  expect(at("2027-03-11T00:00:00Z", "2027-03-17T23:00:00Z")).toBe("00:00 UTC the next day, and 23:00 UTC the same day from March 17");
});

it("names the sessions that start an hour off in Europe, also when they are the last ones", () => {
  const wednesdays = ["2027-03-10T18:00:00Z", "2027-03-17T17:00:00Z", "2027-03-24T17:00:00Z", "2027-03-31T17:00:00Z"].map((d) => new Date(d));
  const both = "Clocks in Europe change on other days than ours, so there the sessions of March 17 and March 24 start an hour earlier than the rest.";
  expect(europeNote(wednesdays)).toBe(both);
  expect(europeNote(wednesdays.slice(0, 3))).toBe(both);
  expect(europeNote(wednesdays.slice(0, 2))).toMatch(/there the session of March 17 starts an hour earlier/);
  // Nothing to say before the change, when every date left is in the gap, or for a session moved to another hour.
  for (const some of [wednesdays.slice(0, 1), wednesdays.slice(1, 3), [new Date("2027-01-27T18:00:00Z"), new Date("2027-02-04T20:00:00Z")]]) expect(europeNote(some)).toBe("");
  expect(words(season(true).html(person))).toContain("there the session of March 17 starts an hour earlier than the rest.");
});

it("no em dashes in either", () => {
  for (const html of [season(true).html(person), season(false).html(person)]) expect(html).not.toContain(String.fromCharCode(0x2014));
});
