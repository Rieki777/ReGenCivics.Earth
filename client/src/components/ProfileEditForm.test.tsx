/**
 * The profile form sends what changed and nothing else. It used to send every
 * filled field and skip the empty ones, so emptying a field said "Profile
 * updated" and kept the old words, and a save here wrote old interests over
 * the focus areas picked just below it (found by the member walk, 2026-12-23).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const { mutate, say } = vi.hoisted(() => ({ mutate: vi.fn(), say: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
const PROFILE = { displayName: "Mara", bio: "Grows beans.", location: "Coimbra", website: "https://beans.example", questInterests: "Food", path: "player" };
vi.mock("sonner", () => ({ toast: say }));
vi.mock("@/components/SmartImagePicker", () => ({ SmartImagePicker: () => null }));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ userProfiles: { getMe: { invalidate: vi.fn() } }, playerProfiles: { me: { invalidate: vi.fn() }, getFocusAreas: { invalidate: vi.fn() } } }),
    userProfiles: {
      getMe: { useQuery: () => ({ data: PROFILE, isLoading: false }) },
      updateProfile: { useMutation: () => ({ mutate, isPending: false }) },
    },
  },
}));

import { ProfileEditForm } from "./ProfileEditForm";

const save = () => fireEvent.click(screen.getByRole("button", { name: /Save Profile/ }));
const sent = () => Object.fromEntries(Object.entries(mutate.mock.calls[0][0]).filter(([, v]) => v !== undefined));

describe("ProfileEditForm", () => {
  beforeEach(() => { mutate.mockClear(); say.mockClear(); });

  it("sends the new name alone", () => {
    render(<ProfileEditForm />);
    fireEvent.change(screen.getByLabelText("Display Name"), { target: { value: "Mara L." } });
    save();
    expect(sent()).toEqual({ displayName: "Mara L." });
  });

  it("empties a field somebody emptied", () => {
    render(<ProfileEditForm />);
    fireEvent.change(document.querySelector("#website")!, { target: { value: "" } });
    save();
    expect(sent()).toEqual({ website: "" });
  });

  it("asks the server for nothing when nothing changed, and says so", () => {
    render(<ProfileEditForm />);
    save();
    expect(mutate).not.toHaveBeenCalled();
    expect(say).toHaveBeenCalledWith(expect.stringContaining("Nothing has changed"));
  });
});
