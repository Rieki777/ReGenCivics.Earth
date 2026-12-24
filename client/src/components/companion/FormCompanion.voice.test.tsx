/**
 * The companions' voices are a model of 90 MB or more on Hugging Face. They are
 * fetched when somebody starts talking with one, never with the form she sits
 * on, nor with the closed Guide that sits on every page.
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const fetched = vi.hoisted(() => vi.fn(() => new Promise(() => undefined)));
vi.mock("kokoro-js", () => ({ KokoroTTS: { from_pretrained: fetched } }));
vi.mock("@/lib/trpc", () => import("../../../../harness/trpc-stub"));
vi.mock("@/components/AIChatBox", () => ({ AIChatBox: () => null }));
vi.mock("@/components/DesignYourGuide", () => ({ DesignYourGuide: () => null }));

import { COMPANION_FORMS } from "@shared/companions";

/** Fresh copies each time: the voice engine keeps the model once it has asked for it. */
async function given(answers: Record<string, unknown>) {
  const { mockData } = (await import("@/lib/trpc")) as unknown as typeof import("../../../../harness/trpc-stub");
  for (const key of Object.keys(mockData)) delete mockData[key];
  Object.assign(mockData, answers);
}

beforeEach(() => {
  vi.resetModules();
  fetched.mockClear();
});
afterEach(cleanup);

async function silentUntil(press: () => void) {
  await new Promise((r) => setTimeout(r, 100));
  expect(fetched).not.toHaveBeenCalled();
  press();
  await waitFor(() => expect(fetched).toHaveBeenCalledTimes(1), { timeout: 10_000 });
}

it("a form's companion waits for somebody to accept her invitation", async () => {
  const { default: FormCompanion } = await import("./FormCompanion");
  await given({ "companion.flags": { companion: true } });
  render(<FormCompanion formId="custom-game-application" onField={() => undefined} />);
  await silentUntil(() => fireEvent.click(screen.getByRole("button", { name: COMPANION_FORMS["custom-game-application"].entryLabel })));
}, 60_000);

it("the Guide waits to be opened, for a member who turned her voice on", async () => {
  const { default: ReGenGuide } = await import("@/components/ReGenGuide");
  const { ReGenGuideProvider, useReGenGuide } = await import("@/contexts/ReGenGuideContext");
  await given({
    "auth.me": { id: 7, name: "Ana", role: "user", email: "ana@example.org" },
    "guide.mine": { guideName: "Fern", portraitKey: "grandmother", voiceEnabled: true },
  });
  const Opener = () => <button onClick={useReGenGuide().open}>Guide</button>;
  render(<ReGenGuideProvider><Opener /><ReGenGuide /></ReGenGuideProvider>);
  await silentUntil(() => fireEvent.click(screen.getByRole("button", { name: "Guide" })));
}, 60_000);
