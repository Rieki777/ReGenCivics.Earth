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
