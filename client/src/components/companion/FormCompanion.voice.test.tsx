/**
 * The companion's voices are a model of 90 MB or more on Hugging Face. They are
 * fetched when somebody starts talking with her, never with the form she sits on.
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const fetched = vi.hoisted(() => vi.fn(() => new Promise(() => undefined)));
vi.mock("kokoro-js", () => ({ KokoroTTS: { from_pretrained: fetched } }));
vi.mock("@/lib/trpc", () => import("../../../../harness/trpc-stub"));

import { mockData } from "../../../../harness/trpc-stub";
import { COMPANION_FORMS } from "@shared/companions";
import FormCompanion from "./FormCompanion";

beforeEach(() => { mockData["companion.flags"] = { companion: true }; });
afterEach(cleanup);

it("waits for somebody to accept her invitation", async () => {
  render(<FormCompanion formId="custom-game-application" onField={() => undefined} />);
  await new Promise((r) => setTimeout(r, 100));
  expect(fetched).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: COMPANION_FORMS["custom-game-application"].entryLabel }));
  await waitFor(() => expect(fetched).toHaveBeenCalledTimes(1), { timeout: 10_000 });
}, 30_000);
