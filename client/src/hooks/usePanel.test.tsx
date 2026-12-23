import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MobileTableOfContents } from "@/components/MobileTableOfContents";
import { SharePanel } from "@/components/SharePanel";
import { isModalOpen } from "./useModalOpen";
import { usePanel } from "./usePanel";

afterEach(cleanup);

function Panel({ onInnerKey, field = false }: { onInnerKey?: (e: React.KeyboardEvent) => void; field?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = usePanel(open, () => setOpen(false));
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      {open && <div ref={ref} role="dialog" aria-label="Panel"><button onKeyDown={onInnerKey}>First</button>{field && <input aria-label="Link" autoFocus />}</div>}
    </>
  );
}

const press = (name: string | RegExp) => { const b = screen.getByRole("button", { name }); b.focus(); fireEvent.click(b); return b; };

describe("usePanel", () => {
  it("moves focus in, closes on Escape and gives focus back", () => {
    render(<Panel />);
    const opener = press("Open");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "First" }));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
  it("lets a field that asks for focus have it, and still gives it back to the button", () => {
    render(<Panel field />);
    const opener = press("Open");
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Link" }));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(document.activeElement).toBe(opener);
  });
  it("stays open when something inside took the Escape", () => {
    render(<Panel onInnerKey={(e) => e.preventDefault()} />);
    press("Open");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});

describe("the panels that say Escape closes them", () => {
  it("the section menu on phones", () => {
    window.matchMedia ??= vi.fn().mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} });
    render(<MobileTableOfContents sections={[{ id: "a", title: "Where it stands" }]} fallbackTitle="Cooperative" />);
    press(/cooperative/i);
    // Over the tab bar and the scroll button, and the other floating buttons know to hide.
    expect(screen.getByRole("dialog", { name: "Jump to section" }).parentElement).toBe(document.body);
    expect(isModalOpen()).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(isModalOpen()).toBe(false);
  });
  it("the share panel", () => {
    render(<SharePanel questTitle="Fire" questTagline="Tend a fire." forumUrl="/community" />);
    press("Share this quest");
    // On <body>, so nothing around the icon can shrink the full-screen layer.
    expect(screen.getByRole("dialog", { name: "Share Fire" }).parentElement?.parentElement).toBe(document.body);
    expect(isModalOpen()).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
