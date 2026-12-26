/** The welcome a first visitor meets: it covers the page, so the keyboard belongs in it. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RegenIntroGate } from "./RegenIntroGate";

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const page = () => render(<><a href="#main">Skip to main content</a><RegenIntroGate /><a href="/fund">Fund</a></>);
const at = () => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent;
const tab = (shiftKey = false) => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Tab", shiftKey });

describe("the welcome window", () => {
  it("has the keyboard, with no ring on a button nobody asked for", () => {
    page();
    expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "Welcome to ReGen Civics" }));
  });

  it("keeps Tab inside, both ways round", () => {
    page();
    tab(true);
    expect(at()).toBe("What is Regeneration?");
    tab();
    expect(at()).toBe("Close intro");
    tab(true);
    expect(at()).toBe("What is Regeneration?");
  });

  it("gives the keyboard to the film, and takes it back from nowhere", () => {
    page();
    // Pressed with a mouse in Safari: the button doesn't take the focus there.
    fireEvent.click(screen.getByRole("button", { name: "What is Regeneration?" }));
    // It waits on the box around the film until the film is there (PlayerFrame.tsx).
    expect(document.activeElement).not.toBe(screen.getByRole("dialog"));
    expect(document.activeElement!.contains(screen.getByTitle("What is Regeneration?"))).toBe(true);
    (document.activeElement as HTMLElement).blur();
    tab();
    expect(at()).toBe("Close intro");
    tab(true);
    expect(at()).toBe("Enter the site");
  });

  it("closes on Escape, and stays away", () => {
    page();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    page();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });
});
