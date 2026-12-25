// @vitest-environment jsdom
/**
 * The circle at the top of a profile was empty until a class was chosen
 * (design notes, 2026-12-23). It holds the member's picture, or their initials.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import CharacterSheet from "./CharacterSheet";

afterEach(cleanup);

const sheet = (more: Partial<Parameters<typeof CharacterSheet>[0]> = {}) => (
  <CharacterSheet
    displayName="Mara Lindqvist"
    person="Mara Lindqvist"
    primaryKey={null}
    partyKeys={[]}
    portraitPresentation={null}
    standing={{ brings: null, gifts: null, roles: null }}
    signedIn
    onChoose={vi.fn()}
    onFront={vi.fn()}
    onPortrait={vi.fn()}
    {...more}
  />
);
const circle = (box: HTMLElement) => box.querySelector(".sheet-portrait-face")!;

describe("the circle on a profile", () => {
  it("holds the initials when there is no class and no picture", () => {
    const { container } = render(sheet());
    expect(circle(container).textContent).toBe("ML");
  });

  it("holds whole letters, and only letters", () => {
    for (const [person, letters] of [["🌱 Aiko", "A"], ["(Mara) Lindqvist", "ML"], ["Élan 7 Vale", "ÉV"], ["李 小龍", "李小"], ["𝒜da", "𝒜"]] as const) {
      const { container, unmount } = render(sheet({ person }));
      expect(circle(container).textContent).toBe(letters);
      // The name stands beside it.
      expect(circle(container).querySelector("span")).toHaveAttribute("aria-hidden", "true");
      unmount();
    }
  });

  it("holds a figure when nobody is known, and no letters from the heading", () => {
    for (const person of [null, "🌱"]) {
      const { container, unmount } = render(sheet({ displayName: "Your sheet", person, signedIn: false }));
      expect(circle(container).textContent).toBe("");
      expect(circle(container).querySelector("svg")).not.toBeNull();
      unmount();
    }
  });

  it("holds the member's picture until a class is chosen", () => {
    const { container } = render(sheet({ memberPicture: "/mara.webp" }));
    expect(circle(container).querySelector("img")?.getAttribute("src")).toBe("/mara.webp");
  });

  it("falls back to the initials when the picture doesn't load, and still shows a class chosen after", () => {
    const { container, rerender } = render(sheet({ memberPicture: "/gone.webp" }));
    fireEvent.error(circle(container).querySelector("img")!);
    expect(circle(container).textContent).toBe("ML");
    rerender(sheet({ memberPicture: "/gone.webp", portraitUrl: "/class.webp" }));
    expect(circle(container).querySelector("img")?.getAttribute("src")).toBe("/class.webp");
  });
});
