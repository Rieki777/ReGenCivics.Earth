/**
 * The profile form and the focus areas below it, together, with the app's real
 * way of reading and re-reading. They write to the same list of interests, and
 * the page reads the profile again on its own after a minute away. Each of
 * these used to lose somebody's words (the review of 2026-12-23).
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { focusSlugsIn, interestsAsWritten, interestsWithFocus } from "@shared/focusAreas";

/** The member's row, answered the way server/routes/auth.ts and players.ts do. */
const h = vi.hoisted(() => ({ row: {} as Record<string, string>, again: async () => {} }));
vi.mock("sonner", () => ({ toast: Object.assign(() => {}, { success: () => {}, error: () => {} }) }));
vi.mock("@/components/SmartImagePicker", () => ({ SmartImagePicker: () => null }));
vi.mock("@/lib/trpc", () => {
  const read = (key: string, answer: () => unknown) => ({ useQuery: () => useQuery({ queryKey: [key], staleTime: 60_000, queryFn: async () => answer() }) });
  const save = (write: (input: never) => void) => ({
    useMutation: (o: object) => useMutation({ mutationFn: async (input: never) => write(input), ...o }),
  });
  return { trpc: {
    useUtils: () => {
      const client = useQueryClient();
      const told = (key: string) => ({ invalidate: () => client.invalidateQueries({ queryKey: [key] }) });
      h.again = () => client.invalidateQueries();
      return { userProfiles: { getMe: told("me") }, playerProfiles: { me: told("player"), getFocusAreas: told("focus") } };
    },
    userProfiles: {
      // A fresh date each time, as the real row has: no two reads are ever equal.
      getMe: read("me", () => ({ ...h.row, updatedAt: new Date() })),
      updateProfile: save((input) => { for (const [field, value] of Object.entries(input)) if (value !== undefined) h.row[field] = field === "questInterests" ? interestsAsWritten(h.row.questInterests, value as string) : value as string; }),
    },
    playerProfiles: {
      getFocusAreas: read("focus", () => focusSlugsIn(h.row.questInterests)),
      updateFocusAreas: save(({ focusAreas }: { focusAreas: string[] }) => { h.row.questInterests = interestsWithFocus(h.row.questInterests, focusAreas); }),
    },
  } };
});

import { FocusAreaPicker } from "./FocusAreaPicker";
import { ProfileEditForm } from "./ProfileEditForm";

const field = (id: string) => document.getElementById(id) as HTMLTextAreaElement;
const type = (id: string, value: string) => fireEvent.change(field(id), { target: { value } });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const press = async (name: RegExp) => { fireEvent.click(screen.getByRole("button", { name })); await settle(); };

describe("the settings page", () => {
  beforeEach(async () => {
    h.row = { displayName: "Mara", bio: "", location: "Coimbra", questInterests: "Food", path: "player" };
    render(<QueryClientProvider client={new QueryClient()}><ProfileEditForm /><FocusAreaPicker /></QueryClientProvider>);
    await screen.findByLabelText("Display Name");
    await screen.findByRole("button", { name: /Water Systems/ });
  });

  it("keeps the picks when the interests above them are saved after", async () => {
    await press(/Water Systems/);
    await press(/Save focus areas/);
    expect(field("questInterests").value).toBe("Food");
    type("questInterests", "bees");
    await press(/Save Profile/);
    expect(h.row.questInterests).toBe("bees, Water Systems");
    expect(screen.getByRole("button", { name: /Water Systems/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps both when interests are being written while focus areas are saved", async () => {
    type("questInterests", "Food, bees");
    await press(/Water Systems/);
    await press(/Save focus areas/);
    expect(field("questInterests").value).toBe("Food, bees");
    await press(/Save Profile/);
    expect(h.row.questInterests).toBe("Food, bees, Water Systems");
  });

  it("keeps a long answer when the page reads the profile again, and takes what changed elsewhere", async () => {
    type("soul", "A long answer I have been writing");
    h.row.location = "Lisbon";
    await act(async () => { await h.again(); });
    await settle();
    expect(field("soul").value).toBe("A long answer I have been writing");
    expect(field("location").value).toBe("Lisbon");
  });

  it("has nothing left to save after saving", async () => {
    type("location", "Porto");
    await press(/Save Profile/);
    h.row.location = "Braga";
    await act(async () => { await h.again(); });
    await settle();
    expect(field("location").value).toBe("Braga");
  });
});
