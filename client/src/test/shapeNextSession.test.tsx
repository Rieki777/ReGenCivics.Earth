/**
 * /shape-next-session asks people what the next session should cover. While
 * the sessions were paused it took their words and kept its button asleep
 * (found 2026-12-25).
 */
import { beforeEach, expect, it } from "vitest";
import { answers, button, press, settle, show, text, type } from "./realQueries";
import ShapeNextSession from "@/pages/ShapeNextSession";

let sent: Array<{ eventId?: number; suggestion: string }>;
beforeEach(() => {
  sent = [];
  for (const path of Object.keys(answers)) delete answers[path];
  answers["events.suggestAgendaItem"] = (input) => { sent.push(input as never); return { success: true }; };
});
const topic = () => document.getElementById("topic") as HTMLTextAreaElement;

it("keeps what people write when no session has a date, and doesn't ask who comes", async () => {
  answers["events.list"] = () => [];
  await show(<ShapeNextSession />);
  expect(text()).toContain("The next session has no date yet");
  expect(text()).not.toContain("Will you be at the next session?");
  await type(topic(), "How to share a tractor between four farms");
  await press(button(/Shape the session/));
  await settle();
  expect(sent).toHaveLength(1);
  expect(sent[0]!.eventId).toBeUndefined();
  expect(sent[0]!.suggestion).toContain("How to share a tractor between four farms");
  expect(text()).toContain("Got it. Thank you.");
});

it("goes to the next session once there is one, and asks who comes", async () => {
  answers["events.list"] = () => [{ id: 12, title: "Week 7", status: "upcoming", startTime: new Date("2027-01-13T18:00:00Z") }];
  await show(<ShapeNextSession />);
  await type(topic(), "How to share a tractor between four farms");
  await press(button(/Shape the session/));
  await settle();
  expect(sent).toHaveLength(0);
  expect(document.querySelector('[role="alert"]')!.textContent).toContain("if you plan to attend");
  await press(button(/Yes, I'll be there/));
  expect(button(/Yes, I'll be there/)!.getAttribute("aria-pressed")).toBe("true");
  await press(button(/Shape the session/));
  await settle();
  expect(sent[0]).toMatchObject({ eventId: 12 });
  expect(sent[0]!.suggestion).toContain("ATTENDING: Yes, I'll be there");
});
