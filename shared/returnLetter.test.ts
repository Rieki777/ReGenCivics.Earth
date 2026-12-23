import { describe, expect, it } from "vitest";
import { circleReturnLetter, seasonReturnLetter } from "./returnLetter";

const sessions = [
  { week: 7, title: "Week 7: Economics & <Tokens>", start: new Date("2027-01-27T18:00:00Z") },
  { week: 8, title: "Week 8: Roles", start: new Date("2027-02-03T18:00:00Z") },
  { week: 13, title: "Week 13: Ready", start: new Date("2027-03-17T17:00:00Z") },
];
const person = { name: "Ana", footer: { reason: "Your project is in the Season.", linkLabel: "Stop these emails", url: "https://regencivics.earth/email-preferences?token=a&mute=season2" } };
const season = (voteOpen: boolean) => seasonReturnLetter({ seasonName: "Season Two", slotLabel: "Wednesdays at 10am Pacific", sessions, voteOpen });
const words = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the Season's letter", () => {
  const { subject, html } = season(true);
  const said = words(html(person));

  it("holds every date with its Pacific time, on both sides of the clock change", () => {
    expect(subject).toBe("Season Two is back: Wednesdays at 10am Pacific");
    expect(said).toContain("Hi Ana,");
    expect(said).toContain("Weeks 7, 8 and 13 meet on these dates");
    expect(said).toContain("Wednesday, January 27 at 10:00 AM PST");
    expect(said).toContain("Wednesday, March 17 at 10:00 AM PDT");
  });

  it("has a calendar that follows the sessions, and this person's own way to stop", () => {
    expect(html(person)).toContain('href="https://calendar.google.com/calendar/render?cid=webcal%3A%2F%2Fregencivics.earth%2Fcalendar%2Fseason2.ics"');
    expect(html(person)).toContain('href="https://regencivics.earth/calendar/season2.ics"');
    expect(html(person)).toContain('href="https://regencivics.earth/email-preferences?token=a&amp;mute=season2"');
    expect(said).toContain("Your project is in the Season. Stop these emails");
  });

  it("asks for votes only while there is a vote", () => {
    expect(said).toContain("it can still move");
    const byHand = words(season(false).html(person));
    expect(byHand).not.toMatch(/vote|picks|can still move/i);
    expect(byHand).toContain("Wednesday, January 27 at 10:00 AM PST");
  });

  it("greets nobody by a missing name, and writes markup as text", () => {
    expect(words(html({ ...person, name: "  " }))).not.toContain("Hi ");
    expect(html({ ...person, name: "<b>Ana</b>" })).toContain("Hi &lt;b&gt;Ana&lt;/b&gt;,");
    expect(html(person)).toContain("Economics &amp; &lt;Tokens&gt;");
  });
});

it("the Circle's letter keeps its own promise: the new time, first", () => {
  const { subject, html } = circleReturnLetter({ slotLabel: "Wednesdays, 4:00pm PT", sessions: sessions.map((s) => ({ ...s, week: null, title: "Interoperability Circle" })) });
  const said = words(html({ name: null, footer: { reason: "You are signed up.", linkLabel: "Leave the Circle", url: "https://regencivics.earth/interop-sessions?leave=t" } }));
  expect(subject).toBe("The Interoperability Circle is back: Wednesdays, 4:00pm PT");
  expect(said).toContain("We said we would write to you first with the new time.");
  expect(said).toContain("Leave the Circle");
  expect(html({ name: null, footer: person.footer })).toContain("/calendar/interop-circle.ics");
});

it("no em dashes in either", () => {
  for (const html of [season(true).html(person), season(false).html(person)]) expect(html).not.toContain(String.fromCharCode(0x2014));
});
