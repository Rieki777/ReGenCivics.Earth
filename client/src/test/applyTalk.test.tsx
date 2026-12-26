/**
 * /apply in conversation with the Gardener, where the page saves by itself and
 * nobody presses anything. The played conversation is from the reader who found
 * that a lost first answer stopped every save after it (2026-12-24).
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act } from "react";
import { toast } from "sonner";
import { answers, button, ME, NETWORK, press, settle, show, signal, type } from "./realQueries";
import Apply from "@/pages/Apply";

vi.mock("@/components/companion/useVoice", () => ({
  useListening: () => ({ state: "idle", start() {}, stop() {} }),
  useSpeech: () => ({ speak() {}, stop() {}, speaking: false }),
  useSilentPreference: () => [true, () => {}],
  useVoicePreference: () => [null, () => {}],
  speechRecognitionSupported: () => false,
  mediaRecorderSupported: () => false,
}));
vi.mock("@/components/companion/VoicePicker", () => ({ VoicePicker: () => null }));

type Row = Record<string, unknown>;
let row: Row | null;
let loseTheFirstAnswer: boolean;
let before = new Set<unknown>();
const corner = () => toast.getHistory().filter((t) => !before.has(t)).map((t) => String((t as { title?: unknown }).title));
const made = (input: object): Row => ({ id: 7, status: "draft", vision: "", landStatus: "seeking", teamSize: 1, documentsUrl: null, companionTranscript: null, updatedAt: new Date(), ...input });
const begin = async () => {
  await show(<Apply />);
  // The conversation is a piece of its own and comes a moment later.
  for (let i = 0; i < 50 && !button(/Talk it through/); i++) await settle(100);
  await press(button(/Talk it through/));
};
const say = async (words: string) => {
  const box = document.querySelector<HTMLInputElement>("input[aria-label='Type your answer']")!;
  await type(box, words);
  await act(async () => { box.closest("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  await settle(3400);
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  localStorage.clear();
  window.history.replaceState({}, "", "/apply");
  for (const key of Object.keys(answers)) delete answers[key];
  row = null;
  loseTheFirstAnswer = false;
  const turns = [
    { reply: "And the land?", updates: [{ field: "projectName", value: "Quinta do Vale" }], readyForReview: false },
    { reply: "Thank you.", updates: [{ field: "landStatus", value: "owned" }, { field: "teamSize", value: "6" }], readyForReview: false },
  ];
  Object.assign(answers, {
    "auth.me": () => ME,
    "companion.flags": () => ({ companion: true }),
    "companion.turn": () => turns.shift(),
    "tools.options": () => [], "tools.projectTools": () => [],
    "applications.myApplications": () => (row ? [row] : []),
    "applications.create": (input: object) => { if (row) return row; row = made(input); return loseTheFirstAnswer ? NETWORK : row; },
    "applications.update": (input: { data: object }) => { row = { ...row, ...input.data, updatedAt: new Date() }; return row; },
  });
  before = new Set(toast.getHistory());
});
afterEach(async () => { await signal(true); vi.restoreAllMocks(); });

it("saves the whole conversation although the answer to its first save was lost", async () => {
  loseTheFirstAnswer = true;
  await begin();
  await say("Quinta do Vale.");
  await say("Six of us, and we own it.");
  expect(row).toMatchObject({ projectName: "Quinta do Vale", landStatus: "owned", teamSize: 6 });
  expect(String(row!.companionTranscript)).toContain("we own it");
  expect(corner()).toEqual([]);
}, 30_000);

it("keeps the conversation from an earlier visit in front of a new one", async () => {
  const earlier = [{ role: "assistant", content: "Tell me about the land." }, { role: "user", content: "It is by a river." }];
  row = made({ projectName: "Quinta do Vale", vision: "A farm.", companionTranscript: JSON.stringify(earlier) });
  await begin();
  await say("Quinta do Vale.");
  const talk = JSON.parse(String(row.companionTranscript)) as Array<{ content: string }>;
  expect(talk.slice(0, 2)).toEqual(earlier);
  expect(talk.map((turn) => turn.content)).toContain("Quinta do Vale.");
  // Once each, however often it is saved.
  await say("Six of us, and we own it.");
  const later = JSON.parse(String(row.companionTranscript)) as Array<{ content: string }>;
  expect(later.filter((turn) => turn.content === "It is by a river.")).toHaveLength(1);
  expect(later.filter((turn) => turn.content === "Quinta do Vale.")).toHaveLength(1);
}, 30_000);

it("brings in the answers from the phone, says so, and saves both", async () => {
  await begin();
  row = made({ projectName: "Quinta do Vale", location: "Coimbra", vision: "Written on the phone." });
  await say("Quinta do Vale.");
  expect(corner()).toEqual(["You also started this application on another device. Its answers are here now, together with yours."]);
  await say("Six of us, and we own it.");
  expect(row).toMatchObject({ vision: "Written on the phone.", location: "Coimbra", landStatus: "owned", teamSize: 6 });
}, 30_000);

it("saves what is on the page when somebody moves on to the review", async () => {
  await begin();
  await say("Quinta do Vale.");
  answers["companion.turn"] = () => ({ reply: "Ready.", updates: [{ field: "vision", value: "A farm that teaches." }], readyForReview: false });
  const box = document.querySelector<HTMLInputElement>("input[aria-label='Type your answer']")!;
  await type(box, "A farm that teaches.");
  await act(async () => { box.closest("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  await settle(200);
  await press(button(/Review and submit/i));
  await settle(300);
  expect(row).toMatchObject({ vision: "A farm that teaches." });
}, 30_000);
