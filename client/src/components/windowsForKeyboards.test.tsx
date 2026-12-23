/**
 * The phone menu, "Your quests are ready" and the photo viewer, for someone who
 * hears the page or uses it without a mouse: each says it is a dialog and what
 * it is, takes focus, closes on Escape, and gives focus back to what opened it.
 */
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));
vi.mock("@/_core/hooks/useAuth", () => ({
  useAuth: () => ({ user: null, isAuthenticated: false, loading: false, logout: () => {} }),
}));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { isAnyDialogOpen } from "./CookieConsent";
import NavDrawer from "./NavDrawer";
import { QuestStartPopup } from "./QuestStartPopup";
import { CampaignPhotoGallery } from "./campaign-needs/CampaignPhotoGallery";

const press = (name: string | RegExp) => {
  const button = screen.getByRole("button", { name });
  button.focus();
  fireEvent.click(button);
  return button;
};
const escape = () => act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" }));

beforeEach(() => {
  window.matchMedia ??= vi.fn().mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} });
  localStorage.clear();
});

function Menu() {
  const [open, setOpen] = useState(false);
  return (
    <LanguageProvider>
      <button onClick={() => setOpen(true)}>Open menu</button>
      <NavDrawer
        open={open} onOpenChange={setOpen} onSignIn={() => {}}
        is4PathsActive={false} isPlayGameActive={false} isSeasonsActive={false} isSocialsBlogActive={false}
      />
    </LanguageProvider>
  );
}

const photos = [{ id: 1, url: "/a.jpg", caption: "The creek" }, { id: 2, url: "/b.jpg", caption: "The barn" }];

describe.each([
  ["the phone menu", () => <Menu />, "Open menu", "Mobile navigation"],
  ["the photo viewer", () => <CampaignPhotoGallery images={photos} />, "Open photo 2 of 2", "Photo 2 of 2"],
] as const)("%s", (_what, page, opener, name) => {
  it("is a named dialog that takes focus, closes on Escape and gives focus back", async () => {
    render(page());
    const button = press(opener);
    const dialog = await screen.findByRole("dialog", { name });
    const saysModal = dialog.getAttribute("aria-modal");
    expect(isAnyDialogOpen()).toBe(true);
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));

    await escape();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(button));
    expect(saysModal).toBe("true");
  });
});

describe("your quests are ready", () => {
  it("is a named dialog that takes focus, and Escape is an answer it remembers", async () => {
    const first = render(<QuestStartPopup onNavigateToQuests={() => {}} />);
    const dialog = await screen.findByRole("dialog", { name: "Your Quests Are Ready" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(isAnyDialogOpen()).toBe(true);
    expect(dialog).toContainElement(document.activeElement as HTMLElement);

    await escape();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    first.unmount();
    render(<QuestStartPopup onNavigateToQuests={() => {}} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays when Escape closes a window over it", async () => {
    function Both() {
      const [over, setOver] = useState(true);
      return (
        <>
          <QuestStartPopup onNavigateToQuests={() => {}} />
          <Dialog open={over} onOpenChange={setOver}>
            <DialogContent aria-describedby={undefined}><DialogTitle>Welcome</DialogTitle></DialogContent>
          </Dialog>
        </>
      );
    }
    render(<Both />);
    const names = () => screen.queryAllByRole("dialog", { hidden: true }).map((d) => d.getAttribute("aria-labelledby") && document.getElementById(d.getAttribute("aria-labelledby")!)?.textContent);
    await waitFor(() => expect(names()).toHaveLength(2));
    const top = names()[1];
    await escape();
    await waitFor(() => expect(names()).toHaveLength(1));
    expect(names()).not.toContain(top);
  });

  it("goes to the quests from its button", async () => {
    const go = vi.fn();
    render(<QuestStartPopup onNavigateToQuests={go} />);
    fireEvent.click(await screen.findByRole("button", { name: "Start Questing" }));
    expect(go).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
